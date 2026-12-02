import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

// Page images are kept in the documents folder: the cache folder they are prepared in can be
// cleared by the system at any time, which would leave the saved scan without its pictures.
const folderName = 'scan-pages';

const pagesDirectory = () => new Directory(Paths.document, folderName);
const fileName = (uri: string) => decodeURIComponent(uri.split('?')[0].split('/').pop() ?? '');
const isStoredPage = (uri: string) => uri.includes(`/${folderName}/`);

/** Moves a prepared page image into the documents folder. Keeps the original if that fails. */
export async function keepScanImage(uri: string): Promise<string> {
  if (Platform.OS === 'web' || isStoredPage(uri)) return uri;
  try {
    const directory = pagesDirectory();
    directory.create({ intermediates: true, idempotent: true });
    const destination = new File(directory, `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`);
    await new File(uri).move(destination);
    return destination.uri;
  } catch {
    return uri;
  }
}

/**
 * iOS can move the app's folders when the app is updated, so a stored path is rebuilt from
 * the file name. Images from older builds (still in the cache folder) are returned unchanged.
 */
export function resolveScanImageUri(uri: string): string {
  if (Platform.OS === 'web' || !isStoredPage(uri)) return uri;
  try {
    return new File(pagesDirectory(), fileName(uri)).uri;
  } catch {
    return uri;
  }
}

/** Deletes stored page images that neither the open menu nor the saved scan uses. */
export function removeUnusedScanImages(inUse: Iterable<string>): void {
  if (Platform.OS === 'web') return;
  try {
    const directory = pagesDirectory();
    if (!directory.exists) return;
    const keep = new Set(Array.from(inUse, fileName));
    for (const entry of directory.list()) {
      if (entry instanceof File && !keep.has(entry.name)) entry.delete();
    }
  } catch {
    // Leftover images are harmless; the next clean-up tries again.
  }
}
