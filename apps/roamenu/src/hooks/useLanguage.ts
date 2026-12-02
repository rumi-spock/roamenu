import type { SharedLanguage } from '@roamenu/shared-utils/translations';
import { getAppText } from '@roamenu/shared-utils/app-text';
import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { AsyncStorage, storageKeys } from '../config';
import { applyLayoutDirection } from '../layout-direction';
import { getDeviceLanguage, isSupportedLanguage } from '../locale';

/** The app language: the saved choice, otherwise the closest match to the device language. */
export function useLanguage() {
  const [language, setLanguage] = useState<SharedLanguage>(getDeviceLanguage);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(storageKeys.language)
      .then((saved) => {
        const startLanguage = isSupportedLanguage(saved) ? saved : getDeviceLanguage();
        if (active) setLanguage(startLanguage);
        // Keep the stored layout direction in step with the language for the next launch.
        applyLayoutDirection(startLanguage);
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
    // Switching between Arabic and a left-to-right language needs the app reopened.
    if (applyLayoutDirection(next)) {
      const text = getAppText(next);
      Alert.alert(text.restartTitle, text.restartMessage);
    }
  }, []);

  return { language, ready, changeLanguage };
}
