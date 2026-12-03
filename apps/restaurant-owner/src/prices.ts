// Prices are stored in the currency's smallest unit (priceMinor), as everywhere in Roamenu.

/** Decimal places of a currency: 2 for EUR, 0 for JPY. Unknown or missing currencies use 2. */
export function currencyDigits(currency: string | null): number {
  if (!currency) return 2;
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/** What the owner types ("12,50", "12.5", "1 200") as priceMinor; null for an empty field, undefined when it isn't a price. */
export function parsePriceInput(text: string, currency: string | null): number | null | undefined {
  const cleaned = text.replace(/[\s ']/g, '');
  if (!cleaned) return null;
  const digits = currencyDigits(currency);
  // A comma or dot followed by 1–2 digits at the end is the decimal mark; others separate thousands.
  const match = /^(\d+(?:[.,]\d{3})*|\d+)(?:[.,](\d{1,2}))?$/.exec(cleaned);
  if (!match) return undefined;
  const whole = Number((match[1] ?? '').replace(/[.,]/g, ''));
  const fraction = match[2] ?? '';
  if (digits === 0 && fraction) return undefined;
  const minor = whole * 10 ** digits + Number(fraction.padEnd(digits, '0') || '0');
  return Number.isSafeInteger(minor) ? minor : undefined;
}

/** priceMinor as the owner would type it, with a dot: 1250 → "12.50". */
export function priceInputText(priceMinor: number | null, currency: string | null): string {
  if (priceMinor === null) return '';
  const digits = currencyDigits(currency);
  if (digits === 0) return String(priceMinor);
  const whole = Math.floor(priceMinor / 10 ** digits);
  return `${whole}.${String(priceMinor % 10 ** digits).padStart(digits, '0')}`;
}
