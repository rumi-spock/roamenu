import { languageOptions, type SharedLanguage } from '@roamenu/shared-utils/translations';
import { useEffect, useMemo, useState } from 'react';
import { apiUrl, AsyncStorage, storageKeys, translationFetchCache, translationPackRequestVersion } from '../config';
import { buildUiText, mapRemoteText, type RemoteTranslationPack, type UiText } from '../ui-text';

type DownloadedText = { language: string; text: Partial<UiText> };

function readPack(value: unknown, language: string): Partial<UiText> | null {
  const pack = value as RemoteTranslationPack | null;
  return pack?.language === language && pack.translations ? mapRemoteText(pack) : null;
}

/** All interface text for a language. Some languages add a pack downloaded from the website. */
export function useUiText(language: SharedLanguage) {
  const [downloaded, setDownloaded] = useState<DownloadedText | null>(null);

  useEffect(() => {
    const option = languageOptions.find((candidate) => candidate.code === language);
    if (option?.translationSource !== 'download') return;
    const controller = new AbortController();
    const show = (text: Partial<UiText> | null) => {
      if (text && !controller.signal.aborted) setDownloaded({ language, text });
    };
    void (async () => {
      try {
        const cached = await AsyncStorage.getItem(storageKeys.translationPack(language));
        if (cached) show(readPack(JSON.parse(cached), language));
        const response = await fetch(
          `${apiUrl}/api/mobile/translations/${encodeURIComponent(language)}?v=${translationPackRequestVersion}`,
          { cache: translationFetchCache, signal: controller.signal },
        );
        if (!response.ok) return;
        const parsed = (await response.json()) as unknown;
        const text = readPack(parsed, language);
        if (!text) return;
        await AsyncStorage.setItem(storageKeys.translationPack(language), JSON.stringify(parsed));
        show(text);
      } catch {
        // Keep the embedded fallback when the on-demand pack is unavailable.
      }
    })();
    return () => controller.abort();
  }, [language]);

  const downloadedText = downloaded?.language === language ? downloaded.text : null;
  return useMemo(() => buildUiText(language, downloadedText ?? {}), [language, downloadedText]);
}
