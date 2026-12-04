import { extractText, getDocumentProxy, renderPageAsImage } from "unpdf";

// Reads a PDF menu on the server, without AI: each page's own text (when the PDF has a text layer)
// and a picture of the page. The AI scanner then reads the picture, with the text as a hint for exact
// spelling and prices, so designed menus (columns, dotted leaders, prices on the right) still group
// correctly, and scanned PDFs without text still work.

export class InvalidPdfError extends Error {}
export class PdfTooLongError extends Error {
  constructor(readonly limit: number, readonly pages: number) {
    super(`The PDF has ${pages} pages; up to ${limit} can be read.`);
  }
}

export type PdfPage = { number: number; text: string; image: { mimeType: "image/jpeg"; dataBase64: string } };

/** The longest side of a rendered page, in pixels: enough for small print, small enough to upload quickly. */
const renderedPagePixels = 2000;
/** More text than this is not a menu page worth hinting with; the picture alone is used. */
const maximumHintCharacters = 12_000;

export function hasPdfSignature(bytes: Uint8Array): boolean {
  // "%PDF-" within the first bytes (some generators put a few bytes before it).
  const head = Buffer.from(bytes.subarray(0, 1024)).toString("latin1");
  return head.includes("%PDF-");
}

/**
 * The pages of a PDF, each as text plus a JPEG. Throws InvalidPdfError when the file can't be read
 * (damaged, encrypted, or no pages), and PdfTooLongError when it has more than `maxPages` pages.
 */
export async function readPdfPages(bytes: Uint8Array, options: { maxPages: number }): Promise<PdfPage[]> {
  if (!hasPdfSignature(bytes)) throw new InvalidPdfError("Not a PDF.");
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    // pdf.js takes ownership of the buffer, so it gets a copy.
    pdf = await getDocumentProxy(new Uint8Array(bytes), { verbosity: 0 });
  } catch (error: unknown) {
    throw new InvalidPdfError(error instanceof Error ? error.message : "The PDF could not be read.");
  }
  try {
    if (pdf.numPages < 1) throw new InvalidPdfError("The PDF has no pages.");
    if (pdf.numPages > options.maxPages) throw new PdfTooLongError(options.maxPages, pdf.numPages);
    const { text } = await extractText(pdf, { mergePages: false });
    const pages: PdfPage[] = [];
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const page = await pdf.getPage(number);
      const viewport = page.getViewport({ scale: 1 });
      const scale = Math.min(4, renderedPagePixels / Math.max(viewport.width, viewport.height));
      const image = await renderPageAsImage(pdf, number, {
        canvasImport: () => import("@napi-rs/canvas"),
        scale,
        format: "jpeg",
        quality: 0.85,
      });
      const pageText = (text[number - 1] ?? "").trim();
      pages.push({
        number,
        text: pageText.length <= maximumHintCharacters ? pageText : "",
        image: { mimeType: "image/jpeg", dataBase64: Buffer.from(image).toString("base64") },
      });
    }
    return pages;
  } catch (error: unknown) {
    if (error instanceof InvalidPdfError || error instanceof PdfTooLongError) throw error;
    throw new InvalidPdfError(error instanceof Error ? error.message : "The PDF could not be read.");
  } finally {
    await pdf.loadingTask.destroy();
  }
}
