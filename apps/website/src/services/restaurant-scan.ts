import { randomInt } from "node:crypto";
import {
  restaurantLimits,
  type AccountAccess,
  type AccountUsage,
  type MenuDraft,
  type MenuDraftItem,
  type MenuDraftSection,
  type MenuScanResult,
  type Restaurant,
  type RestaurantMenu,
} from "@roamenu/contracts";
import { logError } from "@/lib/observability";
import { orderAiScanProviders, type AiScanProviderConfig } from "@/services/ai-scan-provider";
import { recordAiCall, type AiCallMetrics } from "@/services/ai-usage";
import { getAccountUsage, reserveUsage } from "@/services/account-usage";
import { providerTimeoutMilliseconds, scanWithFallback } from "@/services/menu-scan-fallback";
import { getMenuScanConfig } from "@/services/menu-scan-config";
import { createGeminiMenuScanner, menuPromptVersion } from "@/services/menu-scanner";
import { createOpenAiMenuScanner } from "@/services/openai-menu-scanner";
import { createMenuGrouper, type MenuGroup, type MenuGrouper } from "@/services/menu-grouper";
import { readPdfPages, type PdfPage } from "@/services/pdf-menu";
import {
  createMenu,
  deleteMenu,
  getMenuDraft,
  getMenuUploadState,
  listMenus,
  MenuLimitError,
  saveScannedDraft,
  setRestaurantCurrencyIfMissing,
  type UploadSession,
} from "@/services/restaurant-store";

// Roamenu Biz scans: the menu as written, in the restaurant's own language, as a draft to correct.
// One upload covers a whole menu: the first page starts it, and up to 10 pages added within an hour
// belong to it. Scanning into the restaurant's own language means nothing is translated.

export class ScanAllowanceError extends Error {
  constructor(readonly limit: number) {
    super("No uploads left this month.");
  }
}
export class UploadExpiredError extends Error {}

const uploadWindowMilliseconds = 60 * 60 * 1000;
const idAlphabet = "abcdefghijkmnpqrstuvwxyz23456789";

function newEntryId(): string {
  return Array.from({ length: 8 }, () => idAlphabet[randomInt(idAlphabet.length)]).join("");
}

/** What a scan logs: the request it belongs to, and the totals of its AI calls (tokens, calls, models). */
export type ScanLogContext = { requestId?: string; metrics?: AiCallMetrics };

/** `textHint` is a PDF page's own text. */
export type ScanPage = (
  input: { mimeType: string; dataBase64: string; language: Restaurant["sourceLanguage"]; deadline: number; textHint?: string } & ScanLogContext,
) => Promise<MenuScanResult>;

function createScanner(provider: AiScanProviderConfig) {
  return provider.provider === "gemini" ? createGeminiMenuScanner(provider.apiKey, provider.model) : createOpenAiMenuScanner(provider.apiKey, provider.model);
}

const defaultScanPage: ScanPage = async ({ deadline, requestId, metrics, ...input }) => {
  const ordered = orderAiScanProviders();
  const providers = getMenuScanConfig().providerFallbackEnabled ? ordered : ordered.slice(0, 1);
  const outcome = await scanWithFallback(providers, input, {
    deadline,
    createScanner,
    onAttemptFailed: ({ provider, error, elapsedMs }) => logError("restaurant_scan_provider_failed", error, {
      requestId,
      provider: provider.provider,
      model: provider.model,
      promptVersion: menuPromptVersion,
      elapsedMs,
      timeoutMs: providerTimeoutMilliseconds(provider),
    }),
  });
  recordAiCall(metrics, outcome.provider, outcome.usage);
  return outcome.result;
};

/**
 * Adds a scanned page to a draft. Headings already on the menu (same name) are reused, so a heading
 * that continues on the next page doesn't appear twice. Returns the new entry IDs.
 */
export function addScannedPage(draft: MenuDraft, scan: MenuScanResult): { draft: MenuDraft; added: string[] } {
  const sections: MenuDraftSection[] = [...draft.sections];
  const added: string[] = [];
  const sectionIds = scan.sections.map((name) => {
    const existing = sections.find((section) => section.name.trim().toLocaleLowerCase() === name.trim().toLocaleLowerCase());
    if (existing) return existing.id;
    const section = { id: newEntryId(), name };
    sections.push(section);
    added.push(section.id);
    return section.id;
  });
  const items = scan.items.map((item): MenuDraftItem => {
    const id = newEntryId();
    added.push(id);
    return {
      id,
      sectionId: item.section === null ? null : sectionIds[item.section] ?? null,
      number: item.number,
      priceMinor: item.priceMinor,
      name: item.originalName,
      description: item.description,
      tags: item.tags ?? [],
      ...(item.isSetMenu ? { isSetMenu: true } : {}),
    };
  });
  return { draft: { sections: sections.filter((section) => section.name.trim()), items: [...draft.items, ...items] }, added };
}

type ScanOptions = {
  userId: string;
  access: AccountAccess;
  restaurant: Restaurant;
  menuId: string;
  image: { mimeType: string; dataBase64: string };
  /** Continue this upload with another page; without it, the page starts a new upload. */
  uploadId: string | null;
  /** A new upload replaces the menu, or adds to it. */
  mode: "replace" | "append";
  deadline: number;
  scanPage?: ScanPage;
} & ScanLogContext;

export type ScanOutcome = { menu: RestaurantMenu; draft: MenuDraft; draftVersion: number; uploadId: string; pagesLeft: number; addedItems: number; usage: AccountUsage };

/**
 * Scans one page into the menu's draft. Returns null when the menu isn't one of the restaurant's.
 * Throws ScanAllowanceError when a new upload is needed and none is left, and UploadExpiredError when
 * `uploadId` is not the upload in progress, is over an hour old, or already has 10 pages.
 */
export async function scanMenuPage(options: ScanOptions): Promise<ScanOutcome | null> {
  const { userId, access, restaurant, menuId } = options;
  const found = await getMenuDraft(restaurant.id, menuId);
  const state = await getMenuUploadState(restaurant.id, menuId);
  if (!found || !state) return null;

  let session: UploadSession;
  let release: () => Promise<void> = async () => undefined;
  if (options.uploadId) {
    const current = state.uploadSession;
    const fresh = current && current.id === options.uploadId && Date.now() - Date.parse(current.startedAt) < uploadWindowMilliseconds;
    if (!current || !fresh || current.pages >= restaurantLimits.pagesPerUpload) throw new UploadExpiredError("This upload has ended.");
    session = { ...current, pages: current.pages + 1 };
  } else {
    const reservation = await reserveUsage(userId, access, "uploads", 1);
    if (!reservation.allowed) throw new ScanAllowanceError(reservation.limit);
    release = reservation.release;
    session = { id: newEntryId(), pages: 1, startedAt: new Date().toISOString() };
  }

  let scan: MenuScanResult;
  try {
    scan = await (options.scanPage ?? defaultScanPage)({ ...options.image, language: restaurant.sourceLanguage, deadline: options.deadline, requestId: options.requestId, metrics: options.metrics });
  } catch (error: unknown) {
    await release();
    throw error;
  }

  const continuing = Boolean(options.uploadId) || options.mode === "append";
  const base: MenuDraft = continuing ? found.draft : { sections: [], items: [] };
  const { draft, added } = addScannedPage(base, scan);
  const uploadEntries = continuing ? [...state.uploadEntries, ...added] : added;
  let saved: Awaited<ReturnType<typeof saveScannedDraft>>;
  try {
    // Throws InvalidMenuError when the pages together have more dishes than a menu can hold.
    saved = await saveScannedDraft(restaurant.id, menuId, draft, uploadEntries, session);
  } catch (error: unknown) {
    await release();
    throw error;
  }
  if (!saved) {
    await release();
    return null;
  }
  if (scan.currency) await setRestaurantCurrencyIfMissing(restaurant.id, scan.currency);
  return {
    menu: saved.menu,
    draft: saved.draft,
    draftVersion: saved.draftVersion,
    uploadId: session.id,
    pagesLeft: restaurantLimits.pagesPerUpload - session.pages,
    addedItems: scan.items.length,
    usage: await getAccountUsage(userId, access),
  };
}

// PDF menus. A PDF is one upload, however many pages it has (up to pagesPerUpload): the pages are read
// on the server (pdf-menu.ts), scanned a few at a time, and merged in order like photographed pages.

const pdfPagesAtOnce = 4;

export type ReadPdf = (bytes: Uint8Array) => Promise<PdfPage[]>;
const defaultReadPdf: ReadPdf = (bytes) => readPdfPages(bytes, { maxPages: restaurantLimits.pagesPerUpload });

function defaultGrouper(): MenuGrouper {
  const [provider] = orderAiScanProviders();
  return createMenuGrouper(provider as AiScanProviderConfig);
}

/**
 * Scans every page. A page that fails is reported, not fatal, so one unreadable page doesn't cost the
 * whole PDF; when every page fails, the first page's error is thrown.
 */
async function scanPdf(pages: PdfPage[], language: Restaurant["sourceLanguage"], deadline: number, scanPage: ScanPage, log: ScanLogContext): Promise<{ scans: MenuScanResult[]; failedPages: number[] }> {
  const outcomes: Array<{ scan: MenuScanResult } | { error: unknown }> = new Array(pages.length);
  let next = 0;
  const worker = async () => {
    while (next < pages.length) {
      const index = next;
      next += 1;
      const page = pages[index] as PdfPage;
      try {
        outcomes[index] = { scan: await scanPage({ ...page.image, language, deadline, ...log, ...(page.text ? { textHint: page.text } : {}) }) };
      } catch (error: unknown) {
        outcomes[index] = { error };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(pdfPagesAtOnce, pages.length) }, worker));
  const scans = outcomes.flatMap((outcome) => ("scan" in outcome ? [outcome.scan] : []));
  if (scans.length === 0) throw (outcomes[0] as { error: unknown }).error;
  const failedPages = outcomes.flatMap((outcome, index) => ("error" in outcome ? [(pages[index] as PdfPage).number] : []));
  return { scans, failedPages };
}

function mergeScans(scans: MenuScanResult[], base: MenuDraft = { sections: [], items: [] }): { draft: MenuDraft; added: string[]; items: number; currency: string | null } {
  let draft = base;
  const added: string[] = [];
  for (const scan of scans) {
    const page = addScannedPage(draft, scan);
    draft = page.draft;
    added.push(...page.added);
  }
  return { draft, added, items: scans.reduce((total, scan) => total + scan.items.length, 0), currency: scans.find((scan) => scan.currency)?.currency ?? null };
}

/** A finished upload: a PDF is complete, so no photographed pages can be added to it. */
function closedUpload(): UploadSession {
  return { id: newEntryId(), pages: restaurantLimits.pagesPerUpload, startedAt: new Date().toISOString() };
}

type PdfScanOptions = Omit<ScanOptions, "image" | "uploadId"> & { pdf: Uint8Array; readPdf?: ReadPdf };
export type PdfScanOutcome = ScanOutcome & { failedPages: number[] };

/**
 * Scans a PDF into one menu, replacing it or adding to it. Returns null when the menu isn't one of the
 * restaurant's. Throws InvalidPdfError or PdfTooLongError before an upload is used.
 */
export async function scanPdfIntoMenu(options: PdfScanOptions): Promise<PdfScanOutcome | null> {
  const { userId, access, restaurant, menuId } = options;
  const found = await getMenuDraft(restaurant.id, menuId);
  const state = await getMenuUploadState(restaurant.id, menuId);
  if (!found || !state) return null;
  const pages = await (options.readPdf ?? defaultReadPdf)(options.pdf);

  const reservation = await reserveUsage(userId, access, "uploads", 1);
  if (!reservation.allowed) throw new ScanAllowanceError(reservation.limit);
  try {
    const { scans, failedPages } = await scanPdf(pages, restaurant.sourceLanguage, options.deadline, options.scanPage ?? defaultScanPage, { requestId: options.requestId, metrics: options.metrics });
    const appending = options.mode === "append";
    const { draft, added, items, currency } = mergeScans(scans, appending ? found.draft : undefined);
    const uploadEntries = appending ? [...state.uploadEntries, ...added] : added;
    const saved = await saveScannedDraft(restaurant.id, menuId, draft, uploadEntries, closedUpload());
    if (!saved) {
      await reservation.release();
      return null;
    }
    if (currency) await setRestaurantCurrencyIfMissing(restaurant.id, currency);
    return {
      menu: saved.menu,
      draft: saved.draft,
      draftVersion: saved.draftVersion,
      uploadId: "",
      pagesLeft: 0,
      addedItems: items,
      failedPages,
      usage: await getAccountUsage(userId, access),
    };
  } catch (error: unknown) {
    await reservation.release();
    throw error;
  }
}

/**
 * Splits a merged draft into one draft per group. Dishes follow their heading; a dish without one
 * stays with the menu of the dish before it (or the first menu).
 */
export function splitDraft(draft: MenuDraft, groups: MenuGroup[]): MenuDraft[] {
  const groupOfSection = new Map<string, number>();
  groups.forEach((group, groupIndex) => group.sections.forEach((index) => {
    const section = draft.sections[index];
    if (section) groupOfSection.set(section.id, groupIndex);
  }));
  const drafts: MenuDraft[] = groups.map((group) => ({
    sections: group.sections.flatMap((index) => (draft.sections[index] ? [draft.sections[index]] : [])),
    items: [],
  }));
  let current = 0;
  for (const item of draft.items) {
    if (item.sectionId !== null) current = groupOfSection.get(item.sectionId) ?? current;
    drafts[current]?.items.push(item);
  }
  return drafts;
}

type PdfImportOptions = {
  userId: string;
  access: AccountAccess;
  restaurant: Restaurant;
  pdf: Uint8Array;
  /** The menu's name when the PDF holds one menu and the AI didn't name it (the file name, for example). */
  fallbackName: string;
  deadline: number;
  scanPage?: ScanPage;
  readPdf?: ReadPdf;
  groupMenus?: MenuGrouper;
} & ScanLogContext;
export type PdfImportOutcome = { menus: RestaurantMenu[]; addedItems: number; failedPages: number[]; usage: AccountUsage };

/**
 * Imports a PDF as new menus: one per menu the PDF holds (food, drinks, a set menu…), as far as the
 * restaurant has room for them; otherwise everything goes into one menu. Uses one upload.
 */
export async function importPdfMenus(options: PdfImportOptions): Promise<PdfImportOutcome> {
  const { userId, access, restaurant } = options;
  const room = restaurantLimits.menusPerRestaurant - (await listMenus(restaurant.id)).length;
  if (room < 1) throw new MenuLimitError("Menu limit reached.");
  const pages = await (options.readPdf ?? defaultReadPdf)(options.pdf);

  const reservation = await reserveUsage(userId, access, "uploads", 1);
  if (!reservation.allowed) throw new ScanAllowanceError(reservation.limit);
  const created: RestaurantMenu[] = [];
  try {
    const { scans, failedPages } = await scanPdf(pages, restaurant.sourceLanguage, options.deadline, options.scanPage ?? defaultScanPage, { requestId: options.requestId, metrics: options.metrics });
    const merged = mergeScans(scans);
    let groups: MenuGroup[] = [];
    if (merged.draft.sections.length >= 2 && room >= 2) {
      try {
        groups = await (options.groupMenus ?? defaultGrouper())({
          language: restaurant.sourceLanguage,
          sections: merged.draft.sections.map((section) => ({
            name: section.name,
            dishes: merged.draft.items.filter((item) => item.sectionId === section.id).map((item) => item.name),
          })),
          timeoutMs: Math.max(5_000, Math.min(30_000, options.deadline - Date.now())),
          metrics: options.metrics,
        });
      } catch {
        groups = []; // Grouping is a nicety: on failure the PDF becomes one menu.
      }
    }
    const fallbackName = options.fallbackName.trim().slice(0, restaurantLimits.menuName) || "Menu";
    if (groups.length > room || groups.length === 0) {
      groups = [{ name: groups.length === 1 ? (groups[0] as MenuGroup).name : fallbackName, sections: merged.draft.sections.map((_, index) => index) }];
    }
    const drafts = groups.length === 1 ? [merged.draft] : splitDraft(merged.draft, groups);
    for (const [index, group] of groups.entries()) {
      const draft = drafts[index] as MenuDraft;
      const menu = await createMenu(restaurant.id, { name: group.name });
      created.push(menu);
      const entries = [...draft.sections.map((section) => section.id), ...draft.items.map((item) => item.id)];
      const saved = await saveScannedDraft(restaurant.id, menu.id, draft, entries, closedUpload());
      if (saved) created[created.length - 1] = saved.menu;
    }
    if (merged.currency) await setRestaurantCurrencyIfMissing(restaurant.id, merged.currency);
    return { menus: created, addedItems: merged.items, failedPages, usage: await getAccountUsage(userId, access) };
  } catch (error: unknown) {
    for (const menu of created) await deleteMenu(restaurant.id, menu.id);
    await reservation.release();
    throw error;
  }
}
