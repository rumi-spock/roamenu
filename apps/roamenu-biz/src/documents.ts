import * as DocumentPicker from 'expo-document-picker';

export type PickedPdf = { uri: string; name: string; size: number | null };

/** A PDF from Files (or iCloud Drive, Google Drive…), copied into the app's cache. Null when cancelled. */
export async function pickMenuPdf(): Promise<PickedPdf | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: 'application/pdf',
    copyToCacheDirectory: true,
    multiple: false,
  });
  const asset = picked.canceled ? null : picked.assets[0];
  if (!asset) return null;
  return { uri: asset.uri, name: asset.name, size: asset.size ?? null };
}
