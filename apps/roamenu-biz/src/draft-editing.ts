import type { MenuDraft, MenuDraftItem, MenuDraftSection } from '@roamenu/contracts';

// Changes the owner makes to a menu draft. Pure functions: each returns a new draft and never changes
// the one it was given. IDs stay the same across edits, because translations are stored by ID.

const idAlphabet = 'abcdefghijkmnpqrstuvwxyz23456789';

/** A new entry ID: starts with a letter or digit, as the server requires. */
export function newEntryId(random: () => number = Math.random): string {
  return Array.from({ length: 10 }, () => idAlphabet[Math.floor(random() * idAlphabet.length)]).join('');
}

export function emptyItem(sectionId: string | null, id = newEntryId()): MenuDraftItem {
  return { id, sectionId, number: null, priceMinor: null, name: '', description: '', tags: [] };
}

/** Adds a dish at the end of its heading's dishes (or at the end, without a heading). */
export function addItem(draft: MenuDraft, item: MenuDraftItem): MenuDraft {
  const lastInSection = draft.items.map((entry) => entry.sectionId).lastIndexOf(item.sectionId);
  const items = [...draft.items];
  items.splice(lastInSection >= 0 ? lastInSection + 1 : items.length, 0, item);
  return { ...draft, items };
}

export function updateItem(draft: MenuDraft, item: MenuDraftItem): MenuDraft {
  return { ...draft, items: draft.items.map((entry) => (entry.id === item.id ? item : entry)) };
}

export function removeItem(draft: MenuDraft, itemId: string): MenuDraft {
  return { ...draft, items: draft.items.filter((entry) => entry.id !== itemId) };
}

/** Moves a dish up or down among the dishes under the same heading. */
export function moveItem(draft: MenuDraft, itemId: string, direction: -1 | 1): MenuDraft {
  const index = draft.items.findIndex((entry) => entry.id === itemId);
  const item = draft.items[index];
  if (!item) return draft;
  let target = index + direction;
  while (target >= 0 && target < draft.items.length && draft.items[target]?.sectionId !== item.sectionId)
    target += direction;
  if (target < 0 || target >= draft.items.length) return draft;
  const items = [...draft.items];
  items[index] = items[target] as MenuDraftItem;
  items[target] = item;
  return { ...draft, items };
}

export function addSection(
  draft: MenuDraft,
  name: string,
  id = newEntryId(),
): { draft: MenuDraft; section: MenuDraftSection } {
  const section = { id, name: name.trim() };
  return { draft: { ...draft, sections: [...draft.sections, section] }, section };
}

export function renameSection(draft: MenuDraft, sectionId: string, name: string): MenuDraft {
  return {
    ...draft,
    sections: draft.sections.map((entry) => (entry.id === sectionId ? { ...entry, name: name.trim() } : entry)),
  };
}

/** Removes a heading. Its dishes stay, without a heading, so nothing is lost by accident. */
export function removeSection(draft: MenuDraft, sectionId: string): MenuDraft {
  return {
    sections: draft.sections.filter((entry) => entry.id !== sectionId),
    items: draft.items.map((entry) => (entry.sectionId === sectionId ? { ...entry, sectionId: null } : entry)),
  };
}

export function moveSection(draft: MenuDraft, sectionId: string, direction: -1 | 1): MenuDraft {
  const index = draft.sections.findIndex((entry) => entry.id === sectionId);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= draft.sections.length) return draft;
  const sections = [...draft.sections];
  [sections[index], sections[target]] = [sections[target] as MenuDraftSection, sections[index] as MenuDraftSection];
  return { ...draft, sections };
}

export type DraftGroup = { section: MenuDraftSection | null; items: MenuDraftItem[] };

/** Dishes under their headings, in order: dishes without a heading first, then each heading (even empty ones). */
export function groupDraft(draft: MenuDraft): DraftGroup[] {
  const groups: DraftGroup[] = [];
  const headless = draft.items.filter(
    (item) => item.sectionId === null || !draft.sections.some((section) => section.id === item.sectionId),
  );
  if (headless.length > 0) groups.push({ section: null, items: headless });
  for (const section of draft.sections)
    groups.push({ section, items: draft.items.filter((item) => item.sectionId === section.id) });
  return groups;
}
