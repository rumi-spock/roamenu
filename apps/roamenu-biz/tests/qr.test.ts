import { describe, expect, it } from 'vitest';
import { nameFontSize, printableQrHtml, qrMatrix, ringFlags, ringPositions } from '../src/qr';
import { errorMessage, format } from '../src/text';

describe('QR code', () => {
  it('encodes the guest page address', () => {
    const matrix = qrMatrix('https://roamenu.com/r/abcdefgh23');
    expect(matrix?.size).toBeGreaterThan(20);
    expect(matrix?.dark).toHaveLength((matrix?.size ?? 0) ** 2);
  });

  it('prints the restaurant name safely, with the flags round the code', async () => {
    const html = await printableQrHtml({
      restaurantName: 'Bar <Tapas> & "Co"',
      url: 'https://roamenu.com/r/abcdefgh23',
      captions: ['Escanea', 'Scan me'],
      flags: [
        { code: 'es', emoji: '🇪🇸' },
        { code: 'ca', emoji: '🏴' },
      ],
    });
    expect(html).toContain('Bar &#60;Tapas&#62; &#38; &#34;Co&#34;');
    expect(html).toContain('<p>Escanea</p><p>Scan me</p>');
    expect(html).toContain('roamenu.com/r/abcdefgh23');
    expect(html).toContain('ROAMENU');
    // Two languages repeat to the ring's 24 flags; the senyera is drawn, not an emoji.
    expect(html.match(/class="flag"/g)).toHaveLength(24);
    expect(html.match(/🇪🇸/g)).toHaveLength(12);
    expect(html).not.toContain('🏴');
    expect(html).toContain('#DA121A');
  });

  it('keeps the ring full and evenly spaced', () => {
    expect(ringFlags(['a', 'b', 'c'])).toHaveLength(24);
    expect(ringFlags(Array.from({ length: 32 }, (_, index) => index))).toHaveLength(32);
    expect(ringFlags([])).toEqual([]);
    const points = ringPositions(4, 100);
    expect(points).toEqual([
      { x: 0, y: -100 },
      { x: 100, y: 0 },
      { x: 0, y: 100 },
      { x: -100, y: 0 },
    ]);
  });

  it('shrinks long restaurant names', () => {
    expect(nameFontSize('Casa Verde')).toBe(44);
    expect(nameFontSize('Trattoria da Giovanni e Maria')).toBe(36);
    expect(nameFontSize('The Old Harbour Fish and Chip Restaurant')).toBe(30);
  });
});

describe('text', () => {
  it('fills in placeholders and error numbers', () => {
    expect(format('{a} of {b}', { a: 1, b: 10 })).toBe('1 of 10');
    expect(format('{missing}', {})).toBe('{missing}');
    expect(errorMessage({ code: 'language_limit_reached', limit: 10 })).toBe('Your plan allows 10 guest languages.');
    expect(errorMessage({ code: 'edit_allowance_used', needed: 4, remaining: 2 })).toContain(
      'needs 4 edits and 2 are left',
    );
    expect(errorMessage({ code: 'unknown_code' })).toBe('Something went wrong. Please try again.');
  });
});
