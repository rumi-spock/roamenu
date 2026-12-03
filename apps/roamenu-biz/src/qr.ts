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

// The printed table card ("flag ring"): an A4 page, laid out in CSS pixels (794 × 1123 is A4 at 96 px
// per inch, which WebKit prints at 0.75 pt per pixel). The QR code sits on a white disc ringed by the
// restaurant's flags, with the Roamenu logo in the corner: guests use Roamenu, not Roamenu Biz.

const page = { width: 794, height: 1123 };
const ring = { centreY: 560, radius: 292, minimumFlags: 24, flagSize: 34 };

/**
 * The flags round the ring, in order. Few languages repeat until there are at least 24, so the ring
 * always looks full; 24 or more appear once each.
 */
export function ringFlags<T>(languages: readonly T[]): T[] {
  if (languages.length === 0) return [];
  return Array.from({ length: Math.ceil(ring.minimumFlags / languages.length) }, () => languages).flat();
}

/** Points evenly round the ring, starting at the top and going clockwise, relative to its centre. */
export function ringPositions(count: number, radius = ring.radius): Array<{ x: number; y: number }> {
  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
    return { x: Math.round(radius * Math.cos(angle) * 10) / 10, y: Math.round(radius * Math.sin(angle) * 10) / 10 };
  });
}

/** Long names get smaller type, so they stay on one or two lines above the ring. */
export function nameFontSize(name: string): number {
  const length = [...name].length;
  return length <= 22 ? 44 : length <= 34 ? 36 : 30;
}

/** Phones have no emoji for the Catalan senyera, so it is drawn (as in LanguageFlag). */
function flagHtml(flag: PrintedFlag): string {
  const size = ring.flagSize;
  if (flag.code === 'ca') {
    const stripes = [1, 3, 5, 7].map(
      (index) => `<rect y="${(index * 6) / 9}" width="9" height="${6 / 9}" fill="#DA121A"/>`,
    );
    return `<svg width="${Math.round(size * 0.88)}" height="${Math.round(size * 0.62)}" viewBox="0 0 9 6"><rect width="9" height="6" fill="#FCDD09"/>${stripes.join('')}</svg>`;
  }
  return `<span style="font-size:${size}px">${escapeHtml(flag.emoji)}</span>`;
}

/** Roamenu's icon (apps/roamenu/assets/icon.svg) with rounded corners. */
const roamenuMark = `<svg width="34" height="34" viewBox="0 0 1024 1024"><rect width="1024" height="1024" rx="230" fill="#FFF4D6"/><g fill="none" stroke="#F2B84B" stroke-width="44" stroke-linecap="round" stroke-linejoin="round"><path d="M188 330V248a60 60 0 0 1 60-60h82"/><path d="M694 188h82a60 60 0 0 1 60 60v82"/><path d="M836 694v82a60 60 0 0 1-60 60h-82"/><path d="M330 836h-82a60 60 0 0 1-60-60v-82"/></g><g transform="rotate(32 512 560)" fill="#004F54"><path d="M459 222h40l-11 600a9 9 0 0 1-18 0z"/><path d="M525 222h40l-20 600a9 9 0 0 1-18 0z"/></g><g transform="rotate(-32 512 560)" fill="#007C83" stroke="#FFF4D6" stroke-width="18" paint-order="stroke" stroke-linejoin="round"><rect x="447" y="232" width="34" height="170" rx="17"/><rect x="495" y="232" width="34" height="170" rx="17"/><rect x="543" y="232" width="34" height="170" rx="17"/><path d="M447 380h130v14c0 58-28 96-65 96s-65-38-65-96z"/><path d="M494 470h36l8 330a26 26 0 0 1-52 0z"/></g></svg>`;

export type PrintedFlag = { code: string; emoji: string };
export type QrCard = {
  restaurantName: string;
  url: string;
  /** Lines telling guests what the code does: the menu's language, then English. */
  captions: string[];
  /** The menu's language first, then the guest languages. */
  flags: PrintedFlag[];
};

/** The page to print for the tables, as HTML for expo-print (A4: 595 × 842 points). */
export async function printableQrHtml(card: QrCard): Promise<string> {
  const qr = await QRCode.toString(card.url, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 0,
    color: { dark: '#102A2E', light: '#0000' },
  });
  const centreX = page.width / 2;
  const flags = ringFlags(card.flags);
  const flagsHtml = ringPositions(flags.length)
    .map(
      ({ x, y }, index) =>
        `<div class="flag" style="left:${centreX + x}px;top:${ring.centreY + y}px">${flagHtml(flags[index] as PrintedFlag)}</div>`,
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; }
    body { width: ${page.width}px; height: ${page.height}px; position: relative; overflow: hidden; background: #FFF8E6;
      color: #102A2E; font-family: -apple-system, "Helvetica Neue", Roboto, sans-serif;
      -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .logo { position: absolute; left: 48px; top: 44px; display: flex; align-items: center; gap: 10px; }
    .logo span { color: #004F54; font-weight: 700; font-size: 15px; letter-spacing: 4px; }
    h1 { position: absolute; top: 120px; left: 60px; right: 60px; height: 120px; margin: 0; display: flex; align-items: center;
      justify-content: center; text-align: center; font-family: Georgia, serif; font-weight: 400; line-height: 1.15;
      font-size: ${nameFontSize(card.restaurantName)}px; }
    .disc { position: absolute; left: ${centreX - 250}px; top: ${ring.centreY - 250}px; width: 500px; height: 500px;
      border-radius: 50%; background: #FFFFFF; box-shadow: 0 0 0 1px #F0E2BC; }
    .qr { position: absolute; left: ${centreX - 150}px; top: ${ring.centreY - 150}px; width: 300px; height: 300px; }
    .qr svg { display: block; width: 100%; height: 100%; }
    .flag { position: absolute; transform: translate(-50%, -50%); line-height: 1;
      font-family: "Apple Color Emoji", "Noto Color Emoji", "Segoe UI Emoji", sans-serif; }
    .flag svg { display: block; border-radius: 3px; }
    .captions { position: absolute; top: 915px; left: 40px; right: 40px; text-align: center; }
    .captions p { margin: 0 0 8px; font-size: 21px; }
    .captions p + p { font-size: 17px; color: #33494C; }
    .url { position: absolute; bottom: 40px; width: 100%; text-align: center; font-size: 12px; color: #5A6E71; letter-spacing: .5px; }
  </style></head><body>
    <div class="logo">${roamenuMark}<span>ROAMENU</span></div>
    <h1>${escapeHtml(card.restaurantName)}</h1>
    <div class="disc"></div>
    ${flagsHtml}
    <div class="qr">${qr}</div>
    <div class="captions">${card.captions.map((caption) => `<p>${escapeHtml(caption)}</p>`).join('')}</div>
    <div class="url">${escapeHtml(card.url.replace(/^https?:\/\//, ''))}</div>
  </body></html>`;
}
