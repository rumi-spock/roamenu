import type { AppText } from '@roamenu/shared-utils/app-text';
import type { SharedLanguage } from '@roamenu/shared-utils/translations';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Alert } from 'react-native';
import { apiErrorMessage } from '../api-errors';
import { api, publicSiteUrl } from '../config';
import { toSavedItems } from '../saved-scan';
import type { ScanSession } from './useScanSession';

const menuLink = (shareId: string) => `${publicSiteUrl}/menu/${shareId}`;

/** Creates a share link for the open menu on first use, then copies, sends, or shows it as a QR code. */
export function useShareLink(scan: ScanSession, language: SharedLanguage, text: AppText) {
  const [busy, setBusy] = useState(false);
  const [qrVisible, setQrVisible] = useState(false);
  const menuUrl = scan.shareId ? menuLink(scan.shareId) : null;

  const ensureMenuUrl = async (): Promise<string | null> => {
    if (menuUrl) return menuUrl;
    if (scan.items.length === 0 || busy) return null;
    setBusy(true);
    try {
      const share = await api.createMenuShare({
        sourceLanguage: scan.sourceLanguage,
        currency: scan.knownCurrency,
        sections: scan.sections,
        items: toSavedItems(scan.items),
      });
      if (!share.shareId) {
        Alert.alert(text.shareMenu, apiErrorMessage(language, share, 'share'));
        return null;
      }
      scan.setShareId(share.shareId);
      return menuLink(share.shareId);
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    const url = await ensureMenuUrl();
    if (!url) return;
    await Clipboard.setStringAsync(url);
    Alert.alert(text.copied, text.copiedMessage);
  };

  const shareOnWhatsApp = async () => {
    const url = await ensureMenuUrl();
    if (url) await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(`${text.viewThisMenu} ${url}`)}`);
  };

  const showQr = async () => {
    if (await ensureMenuUrl()) setQrVisible(true);
  };

  return { menuUrl, busy, copyLink, shareOnWhatsApp, showQr, qrVisible, hideQr: () => setQrVisible(false) };
}

export type ShareLink = ReturnType<typeof useShareLink>;
