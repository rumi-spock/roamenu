import { createHash } from "node:crypto";
import {
  menuNameEntryId,
  normaliseEntryTranslation,
  type AccountAccess,
  type EntryTranslation,
  type MenuDraft,
  type MenuScanLanguage,
  type MenuTranslationStatus,
  type PublishedMenu,
  type Restaurant,
  type StoredTranslation,
  type TranslationSyncResult,
} from "@roamenu/contracts";
import { logError, logEvent } from "@/lib/observability";
import { newAiCallMetrics } from "@/services/ai-usage";
import { orderAiScanProviders } from "@/services/ai-scan-provider";
import { getAccountUsage, reserveUsage } from "@/services/account-usage";
import { createMenuTranslator, translationPromptVersion, type MenuTranslator, type TranslationEntry } from "@/services/menu-translator";
import {
  clearUploadEntries,
  deleteTranslationRow,
  deleteTranslationRowsExcept,
  getMenuDraft,
  getMenuUploadState,
  listMenus,
  listTranslationRows,
  saveTranslationRows,
  type TranslationRow,
} from "@/services/restaurant-store";

// Roamenu Biz translations (docs/restaurants.md): one row per entry and guest language, made from the
// owner's text. Editing an entry makes only its translations out of date; Sync redoes just those.

export class EditAllowanceError extends Error {
  constructor(readonly needed: number, readonly remaining: number) {
    super("Not enough edits left.");
  }
}
export class TranslationFailedError extends Error {}

/** Entries per AI call: small enough to finish well within the time limit, large enough to keep calls few. */
const entriesPerCall = 50;
const parallelCalls = 6;

/**
 * Everything on a menu that guests read: its headings and dishes, and its name when guests choose
 * between menus (`menuName` is null for a restaurant's only menu, whose name guests never see).
 */
export function menuEntries(menuName: string | null, draft: MenuDraft): TranslationEntry[] {
  return [
    ...(menuName === null ? [] : [{ id: menuNameEntryId, kind: "menu" as const, name: menuName, description: "" }]),
    ...draft.sections.map((section): TranslationEntry => ({ id: section.id, kind: "heading", name: section.name, description: "" })),
    ...draft.items.map((item): TranslationEntry => ({ id: item.id, kind: "dish", name: item.name, description: item.description })),
  ];
}

/** Identifies the text a translation was made from. Prices and tags aren't part of it, so changing them costs nothing. */
export function sourceHash(entry: TranslationEntry): string {
  return createHash("sha256").update(JSON.stringify([entry.kind, entry.name, entry.description])).digest("hex").slice(0, 32);
}

type SyncPlan = {
  /** By language: the entries Sync would translate. */
  work: Map<MenuScanLanguage, TranslationEntry[]>;
  /** Entries that count as edits: changed or new, with no current translation in any language. */
  chargeable: string[];
  needsReview: number;
  toTranslate: number;
};

/**
 * What Sync would do. An entry needs translating into a language when it has no translation there, or
 * an AI translation of older text. The owner's own translations are never replaced; older ones count
 * as needing review. Adding a language, or retrying one that failed, costs nothing: the entries already
 * have a current AI translation elsewhere. So do entries a scan added (the upload paid for them).
 */
export function planSync(entries: TranslationEntry[], rows: TranslationRow[], languages: MenuScanLanguage[], uploadEntries: string[]): SyncPlan {
  const byKey = new Map(rows.map((row) => [`${row.entryId}|${row.language}`, row]));
  const hashes = new Map(entries.map((entry) => [entry.id, sourceHash(entry)]));
  // Only AI translations count: otherwise writing one translation by hand would make a big change free everywhere else.
  const currentSomewhere = new Set(rows.filter((row) => row.origin === "ai" && hashes.get(row.entryId) === row.sourceHash).map((row) => row.entryId));
  const free = new Set(uploadEntries);
  const work = new Map<MenuScanLanguage, TranslationEntry[]>();
  const chargeable = new Set<string>();
  let needsReview = 0;
  let toTranslate = 0;

  for (const language of languages) {
    const pending: TranslationEntry[] = [];
    for (const entry of entries) {
      const row = byKey.get(`${entry.id}|${language}`);
      const current = row?.sourceHash === hashes.get(entry.id);
      if (row && current) continue;
      if (row?.origin === "owner") {
        needsReview += 1;
        continue;
      }
      pending.push(entry);
      if (!currentSomewhere.has(entry.id) && !free.has(entry.id)) chargeable.add(entry.id);
    }
    if (pending.length > 0) work.set(language, pending);
    toTranslate += pending.length;
  }
  return { work, chargeable: [...chargeable], needsReview, toTranslate };
}

type LoadedMenu = { entries: TranslationEntry[]; rows: TranslationRow[]; uploadEntries: string[] };

async function loadMenu(restaurant: Restaurant, menuId: string): Promise<LoadedMenu | null> {
  const found = await getMenuDraft(restaurant.id, menuId);
  const upload = await getMenuUploadState(restaurant.id, menuId);
  if (!found || !upload) return null;
  // A restaurant has one menu now; only older restaurants with several show guests the menus' names.
  const named = (await listMenus(restaurant.id)).length > 1;
  return { entries: menuEntries(named ? found.menu.name : null, found.draft), rows: await listTranslationRows(menuId), uploadEntries: upload.uploadEntries };
}

function stateOf(row: TranslationRow, hash: string | undefined): StoredTranslation["state"] {
  if (row.sourceHash === hash) return "current";
  return row.origin === "owner" ? "needs_review" : "outdated";
}

export async function getTranslationStatus(restaurant: Restaurant, menuId: string): Promise<MenuTranslationStatus | null> {
  const loaded = await loadMenu(restaurant, menuId);
  if (!loaded) return null;
  const hashes = new Map(loaded.entries.map((entry) => [entry.id, sourceHash(entry)]));
  const languages = restaurant.guestLanguages;
  const entries: MenuTranslationStatus["entries"] = {};
  for (const row of loaded.rows) {
    if (!hashes.has(row.entryId) || !languages.includes(row.language)) continue;
    entries[row.entryId] ??= {};
    (entries[row.entryId] as Partial<Record<MenuScanLanguage, StoredTranslation>>)[row.language] = {
      name: row.name,
      description: row.description,
      pronunciation: row.pronunciation,
      origin: row.origin,
      state: stateOf(row, hashes.get(row.entryId)),
    };
  }
  const plan = planSync(loaded.entries, loaded.rows, languages, loaded.uploadEntries);
  return { languages, entries, toTranslate: plan.toTranslate, editsNeeded: plan.chargeable.length, needsReview: plan.needsReview };
}

/**
 * The owner writes, corrects or confirms a translation. It is marked as made from the current text,
 * so Sync leaves it alone until the entry changes again. Costs nothing: no AI is involved.
 * Returns null when the entry or language isn't on the menu.
 */
export async function setOwnerTranslation(
  restaurant: Restaurant,
  menuId: string,
  entryId: string,
  language: string,
  input: unknown,
): Promise<StoredTranslation | null> {
  const loaded = await loadMenu(restaurant, menuId);
  const entry = loaded?.entries.find((candidate) => candidate.id === entryId);
  const guestLanguage = restaurant.guestLanguages.find((candidate) => candidate === language);
  if (!entry || !guestLanguage) return null;
  const translation = normaliseEntryTranslation(input);
  await saveTranslationRows(menuId, [{ entryId, language: guestLanguage, ...translation, sourceHash: sourceHash(entry), origin: "owner" }]);
  return { ...translation, origin: "owner", state: "current" };
}

/** Drops a translation so the next Sync makes a fresh AI one (free, as the entry is translated elsewhere). */
export async function resetTranslation(menuId: string, entryId: string, language: string): Promise<void> {
  await deleteTranslationRow(menuId, entryId, language);
}

/** The current translations into the guest languages, for publishing. Anything out of date is left out, so guests see the original. */
export async function publishedTranslations(restaurant: Restaurant, menuId: string): Promise<PublishedMenu["translations"]> {
  const loaded = await loadMenu(restaurant, menuId);
  if (!loaded) return {};
  const hashes = new Map(loaded.entries.map((entry) => [entry.id, sourceHash(entry)]));
  const result: PublishedMenu["translations"] = {};
  for (const row of loaded.rows) {
    if (!restaurant.guestLanguages.includes(row.language) || hashes.get(row.entryId) !== row.sourceHash) continue;
    const language = (result[row.language] ??= { menuName: null, entries: {} });
    if (row.entryId === menuNameEntryId) language.menuName = row.name;
    else language.entries[row.entryId] = { name: row.name, description: row.description, pronunciation: row.pronunciation };
  }
  return result;
}

async function inParallel<T>(tasks: Array<() => Promise<T>>, limit: number): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, async () => {
    while (next < tasks.length) {
      const index = next++;
      results[index] = await (tasks[index] as () => Promise<T>)();
    }
  }));
  return results;
}

function defaultTranslator(): MenuTranslator {
  const [provider] = orderAiScanProviders();
  return createMenuTranslator(provider as NonNullable<typeof provider>);
}

/** `requestId` ties the completion log to the request. */
type SyncOptions = { userId: string; access: AccountAccess; restaurant: Restaurant; menuId: string; translator?: MenuTranslator; requestId?: string };

/**
 * Translates everything out of date, one language per AI call (split into chunks for long menus),
 * several at once. Pays with edits (one per changed entry), or with one upload when the change is
 * bigger than the edits left; throws EditAllowanceError when neither is left. Languages that fail are
 * reported and can be retried for free. Returns null when the menu isn't one of the restaurant's.
 */
export async function syncTranslations({ userId, access, restaurant, menuId, translator, requestId }: SyncOptions): Promise<TranslationSyncResult | null> {
  const loaded = await loadMenu(restaurant, menuId);
  if (!loaded) return null;
  await deleteTranslationRowsExcept(menuId, loaded.entries.map((entry) => entry.id));
  const plan = planSync(loaded.entries, loaded.rows, restaurant.guestLanguages, loaded.uploadEntries);
  if (plan.work.size === 0) {
    return { translatedLanguages: [], failedLanguages: [], charged: null, edits: 0, usage: await getAccountUsage(userId, access) };
  }

  let charged: TranslationSyncResult["charged"] = null;
  let release: () => Promise<void> = async () => undefined;
  if (plan.chargeable.length > 0) {
    const edits = await reserveUsage(userId, access, "edits", plan.chargeable.length);
    if (edits.allowed) {
      charged = "edits";
      release = edits.release;
    } else {
      const upload = await reserveUsage(userId, access, "uploads", 1);
      if (!upload.allowed) throw new EditAllowanceError(plan.chargeable.length, edits.remaining);
      charged = "upload";
      release = upload.release;
    }
  }

  const translate = translator ?? defaultTranslator();
  const startedAt = Date.now();
  const metrics = newAiCallMetrics();
  const languages = [...plan.work.keys()];
  const tasks = languages.flatMap((language) => {
    const entries = plan.work.get(language) ?? [];
    const chunks = Array.from({ length: Math.ceil(entries.length / entriesPerCall) }, (_, index) => entries.slice(index * entriesPerCall, (index + 1) * entriesPerCall));
    return chunks.map((chunk) => async () => {
      try {
        return { language, chunk, result: await translate({ sourceLanguage: restaurant.sourceLanguage, targetLanguage: language, entries: chunk, metrics }) };
      } catch (error: unknown) {
        logError("menu_translation_failed", error, { requestId, menuId, language, entries: chunk.length, promptVersion: translationPromptVersion });
        return { language, chunk, result: null };
      }
    });
  });
  const outcomes = await inParallel(tasks, parallelCalls);

  const failed = new Set<MenuScanLanguage>();
  const rows: TranslationRow[] = [];
  for (const { language, chunk, result } of outcomes) {
    if (!result) {
      failed.add(language);
      continue;
    }
    for (const entry of chunk) {
      const translation: EntryTranslation | undefined = result[entry.id];
      if (!translation) {
        failed.add(language);
        continue;
      }
      rows.push({ entryId: entry.id, language, ...translation, sourceHash: sourceHash(entry), origin: "ai" });
    }
  }
  await saveTranslationRows(menuId, rows);

  if (rows.length === 0) {
    await release();
    logEvent("menu_translation_failed_all", { requestId, menuId, languages: languages.length, elapsedMs: Date.now() - startedAt, promptVersion: translationPromptVersion, ...metrics });
    throw new TranslationFailedError("No translation succeeded.");
  }
  if (failed.size === 0) await clearUploadEntries(menuId);
  logEvent("menu_translation_completed", {
    requestId,
    menuId,
    languages: languages.length,
    failedLanguages: failed.size,
    entries: rows.length,
    charged,
    elapsedMs: Date.now() - startedAt,
    promptVersion: translationPromptVersion,
    // AI calls made, provider:model, and tokens used (input, output, total).
    ...metrics,
  });
  return {
    translatedLanguages: languages.filter((language) => !failed.has(language)),
    failedLanguages: [...failed],
    charged,
    edits: charged === "edits" ? plan.chargeable.length : 0,
    usage: await getAccountUsage(userId, access),
  };
}
