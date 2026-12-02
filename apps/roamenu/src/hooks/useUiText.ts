import { getAppText, getScanProgressMessages } from '@roamenu/shared-utils/app-text';
import { languageOptions, type SharedLanguage } from '@roamenu/shared-utils/translations';
import { useEffect, useMemo, useState } from 'react';
import { apiUrl, AsyncStorage, storageKeys, translationFetchCache, translationPackRequestVersion } from '../config';

type TranslationPack = { language: string; translations: Record<string, unknown> };
type Downloaded = { language: string; overrides: Record<string, unknown> };

function readPack(value: unknown, language: string): Record<string, unknown> | null {
  const pack = value as TranslationPack | null;
  return pack?.language === language && pack.translations && typeof pack.translations === 'object'
    ? pack.translations
    : null;
}

/**
 * All interface text for a language. Languages marked for download also fetch a pack from
 * the website, which can correct the built-in text; it only replaces keys the app knows.
 */
export function useUiText(language: SharedLanguage) {
  const [downloaded, setDownloaded] = useState<Downloaded | null>(null);

  useEffect(() => {
    const option = languageOptions.find((candidate) => candidate.code === language);
    if (option?.translationSource !== 'download' || !apiUrl) return;
    const controller = new AbortController();
    const show = (overrides: Record<string, unknown> | null) => {
      if (overrides && !controller.signal.aborted) setDownloaded({ language, overrides });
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
        const overrides = readPack(parsed, language);
        if (!overrides) return;
        await AsyncStorage.setItem(storageKeys.translationPack(language), JSON.stringify(parsed));
        show(overrides);
      } catch {
        // Keep the built-in text when the pack is unavailable.
      }
    })();
    return () => controller.abort();
  }, [language]);

  const overrides = downloaded?.language === language ? downloaded.overrides : undefined;
  return useMemo(
    () => ({ text: getAppText(language, overrides), scanMessages: getScanProgressMessages(language) }),
    [language, overrides],
  );
}
