import QRCode from 'qrcode';

export type QrMatrix = { size: number; dark: boolean[] };

/** The QR code's squares, for drawing on screen. Null when the text can't be encoded. */
export function qrMatrix(text: string): QrMatrix | null {
  try {
    const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
    return { size: qr.modules.size, dark: Array.from(qr.modules.data, Boolean) };
  } catch {
    return null;
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}

/** A page to print for the tables: the restaurant's name, the QR code and lines telling guests what it does. */
export async function printableQrHtml(restaurantName: string, url: string, captions: string[]): Promise<string> {
  const svg = await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 });
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body { font-family: Georgia, serif; text-align: center; padding: 48px 24px; color: #102A2E; }
    h1 { font-size: 36px; font-weight: 500; margin: 0 0 24px; }
    .qr { width: 320px; height: 320px; margin: 0 auto; }
    .qr svg { width: 100%; height: 100%; }
    p { font-family: -apple-system, Roboto, sans-serif; font-size: 18px; margin: 20px 0 6px; }
    small { font-family: -apple-system, Roboto, sans-serif; color: #5C6B6D; font-size: 13px; }
  </style></head><body>
    <h1>${escapeHtml(restaurantName)}</h1>
    <div class="qr">${svg}</div>
    ${captions.map((caption) => `<p>${escapeHtml(caption)}</p>`).join('')}
    <small>${escapeHtml(url.replace(/^https?:\/\//, ''))}</small>
  </body></html>`;
}
