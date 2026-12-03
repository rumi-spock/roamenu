import { describe, expect, it } from 'vitest';
import { printableQrHtml, qrMatrix } from '../src/qr';
import { errorMessage, format } from '../src/text';

describe('QR code', () => {
  it('encodes the guest page address', () => {
    const matrix = qrMatrix('https://roamenu.vercel.app/r/abcdefgh23');
    expect(matrix?.size).toBeGreaterThan(20);
    expect(matrix?.dark).toHaveLength((matrix?.size ?? 0) ** 2);
  });

  it('prints the restaurant name safely', async () => {
    const html = await printableQrHtml('Bar <Tapas> & "Co"', 'https://roamenu.vercel.app/r/abcdefgh23', [
      'Escanea',
      'Scan me',
    ]);
    expect(html).toContain('Bar &#60;Tapas&#62; &#38; &#34;Co&#34;');
    expect(html).toContain('<svg');
    expect(html).toContain('<p>Escanea</p><p>Scan me</p>');
    expect(html).toContain('roamenu.vercel.app/r/abcdefgh23');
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
