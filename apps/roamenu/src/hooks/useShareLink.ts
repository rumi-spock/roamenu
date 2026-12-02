import type { AppText } from '@roamenu/shared-utils/app-text';
import type { SharedLanguage } from '@roamenu/shared-utils/translations';
import { useState } from 'react';
import { Alert, Platform, Share } from 'react-native';
import { apiErrorMessage } from '../api-errors';
import { api, publicSiteUrl } from '../config';
import { toSavedItems } from '../saved-scan';
import type { ScanSession } from './useScanSession';

const menuLink = (shareId: string) => `${publicSiteUrl}/menu/${shareId}`;

/** Creates a share link for the open menu on first use, then shares it or shows it as a QR code. */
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

  // The system share sheet covers WhatsApp, Messages, Mail and copying the link.
  const shareLink = async () => {
    const url = await ensureMenuUrl();
    if (!url) return;
    await Share.share(
      Platform.OS === 'ios' ? { message: text.viewThisMenu, url } : { message: `${text.viewThisMenu} ${url}` },
    );
  };

  const showQr = async () => {
    if (await ensureMenuUrl()) setQrVisible(true);
  };

  return { menuUrl, busy, shareLink, showQr, qrVisible, hideQr: () => setQrVisible(false) };
}

export type ShareLink = ReturnType<typeof useShareLink>;
