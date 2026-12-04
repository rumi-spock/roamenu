import { describe, expect, it } from 'vitest';
import { isPdfTooLarge, maxPdfBytes, menuNameFromFileName } from '../src/pdf';

describe('PDF menus', () => {
  it('name a menu after its file', () => {
    expect(menuNameFromFileName('carta_verano  2026.PDF')).toBe('carta verano 2026');
    expect(menuNameFromFileName('Drinks.pdf')).toBe('Drinks');
    expect(menuNameFromFileName(`${'a'.repeat(100)}.pdf`)).toHaveLength(80);
  });

  it('stop files over the upload limit before uploading', () => {
    expect(isPdfTooLarge(maxPdfBytes)).toBe(false);
    expect(isPdfTooLarge(maxPdfBytes + 1)).toBe(true);
    expect(isPdfTooLarge(null)).toBe(false);
  });
});
