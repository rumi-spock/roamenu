import type { MenuDraft } from '@roamenu/contracts';
import { normaliseMenuDraft } from '@roamenu/contracts';
import { describe, expect, it } from 'vitest';
import {
  addItem,
  addSection,
  emptyItem,
  groupDraft,
  moveItem,
  moveSection,
  newEntryId,
  removeItem,
  removeSection,
  renameSection,
  updateItem,
} from '@roamenu/shared-utils/draft-editing';

const draft: MenuDraft = {
  sections: [
    { id: 's1', name: 'Entrantes' },
    { id: 's2', name: 'Postres' },
  ],
  items: [
    { ...emptyItem(null, 'i0'), name: 'Pan' },
    { ...emptyItem('s1', 'i1'), name: 'Pulpo' },
    { ...emptyItem('s2', 'i2'), name: 'Flan' },
    { ...emptyItem('s1', 'i3'), name: 'Croquetas' },
  ],
};
const names = (value: MenuDraft) => value.items.map((item) => item.name);

describe('draft editing', () => {
  it('makes IDs the server accepts', () => {
    for (let index = 0; index < 50; index += 1)
      expect(() => normaliseMenuDraft({ sections: [{ id: newEntryId(), name: 'x' }], items: [] })).not.toThrow();
  });

  it('adds a dish after the last one under its heading', () => {
    expect(names(addItem(draft, { ...emptyItem('s1', 'n'), name: 'Tortilla' }))).toEqual([
      'Pan',
      'Pulpo',
      'Flan',
      'Croquetas',
      'Tortilla',
    ]);
    expect(names(addItem(draft, { ...emptyItem(null, 'n'), name: 'Aceite' }))).toEqual([
      'Pan',
      'Aceite',
      'Pulpo',
      'Flan',
      'Croquetas',
    ]);
    const withHeading = addSection(draft, ' Bebidas ', 's3');
    expect(withHeading.section).toEqual({ id: 's3', name: 'Bebidas' });
    expect(names(addItem(withHeading.draft, { ...emptyItem('s3', 'n'), name: 'Agua' })).at(-1)).toBe('Agua');
  });

  it('moves a dish among the dishes under the same heading only', () => {
    expect(names(moveItem(draft, 'i3', -1))).toEqual(['Pan', 'Croquetas', 'Flan', 'Pulpo']);
    expect(moveItem(draft, 'i1', -1)).toBe(draft);
    expect(moveItem(draft, 'i2', 1)).toBe(draft);
  });

  it('updates and removes dishes without touching the original draft', () => {
    const updated = updateItem(draft, { ...draft.items[1]!, name: 'Pulpo a la gallega' });
    expect(names(updated)[1]).toBe('Pulpo a la gallega');
    expect(names(draft)[1]).toBe('Pulpo');
    expect(names(removeItem(draft, 'i0'))).toEqual(['Pulpo', 'Flan', 'Croquetas']);
  });

  it('keeps the dishes of a deleted heading', () => {
    const result = removeSection(draft, 's1');
    expect(result.sections.map((section) => section.id)).toEqual(['s2']);
    expect(result.items.filter((item) => item.sectionId === null).map((item) => item.name)).toEqual([
      'Pan',
      'Pulpo',
      'Croquetas',
    ]);
  });

  it('renames and reorders headings', () => {
    expect(renameSection(draft, 's2', ' Dulces ').sections[1]?.name).toBe('Dulces');
    expect(moveSection(draft, 's2', -1).sections.map((section) => section.id)).toEqual(['s2', 's1']);
    expect(moveSection(draft, 's1', -1)).toBe(draft);
  });

  it('groups dishes under their headings, with dishes without one first and empty headings kept', () => {
    const groups = groupDraft(addSection(draft, 'Bebidas', 's3').draft);
    expect(groups.map((group) => [group.section?.name ?? null, group.items.map((item) => item.name)])).toEqual([
      [null, ['Pan']],
      ['Entrantes', ['Pulpo', 'Croquetas']],
      ['Postres', ['Flan']],
      ['Bebidas', []],
    ]);
  });
});
