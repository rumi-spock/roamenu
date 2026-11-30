import type { SharedLanguage } from '@roamenu/shared-utils/translations';
import { useCallback, useEffect, useState } from 'react';
import { AsyncStorage, storageKeys } from '../config';
import { getDeviceLanguage, isSupportedLanguage } from '../locale';

/** The app language: the saved choice, otherwise the closest match to the device language. */
export function useLanguage() {
  const [language, setLanguage] = useState<SharedLanguage>(getDeviceLanguage);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(storageKeys.language)
      .then((saved) => {
        if (active && isSupportedLanguage(saved)) setLanguage(saved);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const changeLanguage = useCallback(async (next: SharedLanguage) => {
    setLanguage(next);
    await AsyncStorage.setItem(storageKeys.language, next);
  }, []);

  return { language, ready, changeLanguage };
}
