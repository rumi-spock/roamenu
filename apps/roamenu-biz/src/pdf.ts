// PDF menus: pure helpers, kept apart from the picker so they can be tested.

/** The website's upload limit (MENU_SCAN_MAX_UPLOAD_BYTES, 4 MB unless changed), checked before uploading. */
export const maxPdfBytes = 4 * 1024 * 1024;
export const maxPdfMegabytes = maxPdfBytes / (1024 * 1024);

/** A menu name from a file name: "carta_verano-2026.pdf" becomes "carta verano-2026". */
export function menuNameFromFileName(fileName: string): string {
  return fileName
    .replace(/\.pdf$/i, '')
    .replace(/[_\s]+/g, ' ')
    .trim()
    .slice(0, 80);
}

/** True when the file is too big to upload; an unknown size is left for the website to check. */
export function isPdfTooLarge(size: number | null | undefined): boolean {
  return typeof size === 'number' && size > maxPdfBytes;
}
