import type { AppText } from '@roamenu/shared-utils/app-text';
import type { SharedLanguage } from '@roamenu/shared-utils/translations';
import * as ImageManipulator from 'expo-image-manipulator';
import type { ImagePickerAsset } from 'expo-image-picker';
import * as Linking from 'expo-linking';
import { useEffect, useEffectEvent, useState } from 'react';
import { Alert } from 'react-native';
import { apiErrorMessage } from '../api-errors';
import { api, AsyncStorage, storageKeys } from '../config';
import { getScanLanguage } from '../locale';
import {
  mergeScanPage,
  positionItemsForOverlay,
  type MenuItem,
  type MenuScanResult,
  type SharedMenu,
} from '../menu-domain';
import { createSavedScan, parseSavedScan, savedScanPageCount, toSavedItems, type SavedScan } from '../saved-scan';
import { keepScanImage, removeUnusedScanImages, resolveScanImageUri } from '../scan-images';
import { findOcrBounds, inspectMenuImage } from '../services/mobile-ocr';
import { extractSharedMenuId } from '../shared-menu-link';

export type ScanPage = { imageUri: string; imageAspectRatio: number; items: MenuItem[] };

// Currency detection keeps '__UNKNOWN__' until a scan finds one, so later pages can fill it in.
const unknownCurrency = '__UNKNOWN__';

type ScanState = {
  items: MenuItem[];
  sections: string[];
  currency: string;
  sourceLanguage: string;
  pages: ScanPage[];
  pageCount: number;
  shareId: string | null;
  // Changes whenever a new set of results is shown, so the results view starts fresh.
  resultKey: number;
};

const emptyScan: Omit<ScanState, 'resultKey'> = {
  items: [],
  sections: [],
  currency: unknownCurrency,
  sourceLanguage: 'en',
  pages: [],
  pageCount: 0,
  shareId: null,
};

const withoutMatches = (items: SavedScan['items']): MenuItem[] =>
  items.map((item) => ({ ...item, matchedPreferences: [] }));

async function prepareImage(asset: ImagePickerAsset) {
  const scale = Math.min(1, 2400 / Math.max(asset.width, asset.height));
  const context = ImageManipulator.ImageManipulator.manipulate(asset.uri);
  if (scale < 1) context.resize({ width: Math.round(asset.width * scale), height: Math.round(asset.height * scale) });
  const rendered = await context.renderAsync();
  return rendered.saveAsync({ compress: 0.82, format: ImageManipulator.SaveFormat.JPEG });
}

function confirmLargeMenu(text: AppText): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      text.largeMenuTitle,
      text.largeMenuMessage,
      [
        { text: text.cancel, style: 'cancel', onPress: () => resolve(false) },
        { text: text.scanAnyway, onPress: () => resolve(true) },
      ],
      { cancelable: false },
    );
  });
}

/** The menu being viewed, how it was scanned, and the saved copy of the most recent scan. */
export function useScanSession(language: SharedLanguage, text: AppText) {
  const [scan, setScan] = useState<ScanState>({ ...emptyScan, resultKey: 0 });
  const [recentScan, setRecentScan] = useState<SavedScan | null>(null);
  const [loading, setLoading] = useState(false);
  const [previewUri, setPreviewUri] = useState<string | null>(null);

  const showResults = (next: Omit<ScanState, 'resultKey'>) =>
    setScan((current) => ({ ...next, resultKey: current.resultKey + 1 }));

  // The saved scan is always the menu just shown, so its pages are the only images still needed.
  const remember = async (saved: SavedScan) => {
    setRecentScan(saved);
    await AsyncStorage.setItem(storageKeys.activeScan, JSON.stringify(saved));
    removeUnusedScanImages(saved.pages.map((page) => page.imageUri));
  };

  useEffect(() => {
    void AsyncStorage.getItem(storageKeys.activeScan)
      .then(async (raw) => {
        const saved = parseSavedScan(raw);
        if (saved) {
          const pages = saved.pages.map((page) => ({ ...page, imageUri: resolveScanImageUri(page.imageUri) }));
          setRecentScan({ ...saved, pages });
          removeUnusedScanImages(pages.map((page) => page.imageUri));
        } else if (raw) await AsyncStorage.removeItem(storageKeys.activeScan);
      })
      .catch(() => undefined);
  }, []);

  const openSharedMenu = useEffectEvent(async (url: string, isActive: () => boolean) => {
    const shareId = extractSharedMenuId(url);
    if (!shareId) return;
    setLoading(true);
    try {
      const result = await api.getMenuShare(shareId);
      if (!isActive()) return;
      if (!result.menu) {
        Alert.alert(text.sharedMenu, apiErrorMessage(language, result));
        return;
      }
      const menu: SharedMenu = result.menu;
      // Shared menus have no photo, so their dishes have no image positions.
      const items = menu.items.map((item) => ({ ...item, bounds: null }));
      showResults({
        ...emptyScan,
        items: withoutMatches(items),
        sections: menu.sections,
        currency: menu.currency ?? unknownCurrency,
        sourceLanguage: menu.sourceLanguage || 'en',
        pageCount: 1,
        shareId,
      });
      await remember(
        createSavedScan({
          sourceLanguage: menu.sourceLanguage,
          currency: menu.currency,
          sections: menu.sections,
          items,
          shareId,
          pages: [],
        }),
      );
    } finally {
      if (isActive()) setLoading(false);
    }
  });

  useEffect(() => {
    let active = true;
    const isActive = () => active;
    void Linking.getInitialURL().then((url) => (url ? openSharedMenu(url, isActive) : undefined));
    const subscription = Linking.addEventListener('url', (event) => void openSharedMenu(event.url, isActive));
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const addScanResult = async (result: MenuScanResult, preparedUri: string, imageAspectRatio: number) => {
    if (result.error) {
      Alert.alert(text.scanFailed, apiErrorMessage(language, result));
      return;
    }
    const imageUri = await keepScanImage(preparedUri);
    const isAdditionalPage = scan.items.length > 0;
    const pageCount = isAdditionalPage ? scan.pageCount + 1 : 1;
    const merged = mergeScanPage(
      isAdditionalPage ? { sections: scan.sections, items: scan.items } : { sections: [], items: [] },
      { sections: result.sections, items: positionItemsForOverlay(result.items) },
      pageCount,
    );
    const knownCurrency = scan.currency === unknownCurrency ? null : scan.currency;
    const currency = (isAdditionalPage ? knownCurrency : null) ?? result.currency;
    const sourceLanguage = isAdditionalPage ? scan.sourceLanguage : result.sourceLanguage || 'en';
    const page: ScanPage = { imageUri, imageAspectRatio, items: merged.pageItems };
    const pages = isAdditionalPage ? [...scan.pages, page] : [page];
    showResults({
      items: merged.items,
      sections: merged.sections,
      currency: currency ?? unknownCurrency,
      sourceLanguage,
      pages,
      pageCount,
      shareId: null,
    });
    if (merged.items.length === 0) return;
    await remember(
      createSavedScan({
        sourceLanguage,
        currency,
        sections: merged.sections,
        items: toSavedItems(merged.items),
        shareId: null,
        pages: pages.map((entry) => ({ ...entry, items: toSavedItems(entry.items) })),
      }),
    );
  };

  /** Scans a photo, adding it as another page when a menu is already open. */
  const scanImage = async (asset: ImagePickerAsset) => {
    setPreviewUri(asset.uri);
    setLoading(true);
    try {
      const image = await prepareImage(asset);
      const ocr = await inspectMenuImage(image.uri, image.width, image.height);
      if (ocr?.dense && !(await confirmLargeMenu(text))) return;
      const result = await api.scanMenu(image.uri, getScanLanguage(language));
      if (!result.error && ocr) {
        result.items = result.items.map((item) =>
          item.bounds ? item : { ...item, bounds: findOcrBounds(item.originalName, ocr.blocks) ?? null },
        );
      }
      await addScanResult(result, image.uri, image.width / image.height);
    } catch {
      Alert.alert(text.scanFailed, apiErrorMessage(language, {}));
    } finally {
      setLoading(false);
      setPreviewUri(null);
    }
  };

  const restoreRecentScan = () => {
    if (!recentScan) return;
    showResults({
      items: positionItemsForOverlay(withoutMatches(recentScan.items)),
      sections: recentScan.sections,
      currency: recentScan.currency ?? unknownCurrency,
      sourceLanguage: recentScan.sourceLanguage || 'en',
      pages: recentScan.pages.map((page) => ({ ...page, items: withoutMatches(page.items) })),
      pageCount: savedScanPageCount(recentScan),
      shareId: null,
    });
  };

  /** Leaves the results and returns to the scan screen, keeping the recent scan. */
  const closeResults = () => showResults(emptyScan);

  /** Forgets the open menu and the saved recent scan, for sign-out or a language change. */
  const clearAll = async () => {
    showResults(emptyScan);
    setRecentScan(null);
    await AsyncStorage.removeItem(storageKeys.activeScan);
    removeUnusedScanImages([]);
  };

  const setShareId = (shareId: string) => setScan((current) => ({ ...current, shareId }));

  return {
    ...scan,
    // Null when the menu's currency is unknown.
    knownCurrency: scan.currency === unknownCurrency ? null : scan.currency,
    recentScan,
    loading,
    previewUri,
    scanImage,
    restoreRecentScan,
    closeResults,
    clearAll,
    setShareId,
  };
}

export type ScanSession = ReturnType<typeof useScanSession>;
