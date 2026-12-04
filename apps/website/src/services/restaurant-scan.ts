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
import { orderAiScanProviders, type AiScanProviderConfig } from "@/services/ai-scan-provider";
import { getAccountUsage, reserveUsage } from "@/services/account-usage";
import { scanWithFallback } from "@/services/menu-scan-fallback";
import { getMenuScanConfig } from "@/services/menu-scan-config";
import { createGeminiMenuScanner } from "@/services/menu-scanner";
import { createOpenAiMenuScanner } from "@/services/openai-menu-scanner";
import {
  getMenuDraft,
  getMenuUploadState,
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

export type ScanPage = (input: { mimeType: string; dataBase64: string; language: Restaurant["sourceLanguage"]; deadline: number }) => Promise<MenuScanResult>;

function createScanner(provider: AiScanProviderConfig) {
  return provider.provider === "gemini" ? createGeminiMenuScanner(provider.apiKey, provider.model) : createOpenAiMenuScanner(provider.apiKey, provider.model);
}

const defaultScanPage: ScanPage = async ({ deadline, ...input }) => {
  const ordered = orderAiScanProviders();
  const providers = getMenuScanConfig().providerFallbackEnabled ? ordered : ordered.slice(0, 1);
  return (await scanWithFallback(providers, input, { deadline, createScanner })).result;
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
};

export type ScanOutcome = { menu: RestaurantMenu; draft: MenuDraft; uploadId: string; pagesLeft: number; addedItems: number; usage: AccountUsage };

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
    scan = await (options.scanPage ?? defaultScanPage)({ ...options.image, language: restaurant.sourceLanguage, deadline: options.deadline });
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
    uploadId: session.id,
    pagesLeft: restaurantLimits.pagesPerUpload - session.pages,
    addedItems: scan.items.length,
    usage: await getAccountUsage(userId, access),
  };
}
