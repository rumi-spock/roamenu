import type { AppText } from '@roamenu/shared-utils/app-text';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef } from 'react';
import { Alert, Platform } from 'react-native';
import { getSpeechLocale } from '../locale';

/** Reads dish names aloud in the menu's language. A new request cancels the one before it. */
export function useSpeech(sourceLanguage: string, text: AppText) {
  const requestId = useRef(0);
  const operation = useRef(Promise.resolve());

  useEffect(
    () => () => {
      requestId.current += 1;
      void Speech.stop();
    },
    [],
  );

  return useCallback(
    (name: string) => {
      if (!name.trim()) return;
      const id = ++requestId.current;
      const isCurrent = () => id === requestId.current;
      const speechLanguage = getSpeechLocale(sourceLanguage);
      const unavailable = () => {
        if (isCurrent()) Alert.alert(text.speechUnavailable, text.speechUnavailableMessage);
      };
      operation.current = operation.current
        .catch(() => undefined)
        .then(async () => {
          try {
            await Speech.stop();
            if (!isCurrent()) return;
            // Android drops speech that starts immediately after stop().
            if (Platform.OS === 'android') await new Promise<void>((resolve) => setTimeout(resolve, 350));
            if (!isCurrent()) return;
            if (Platform.OS === 'web' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
              window.speechSynthesis.cancel();
              const utterance = new SpeechSynthesisUtterance(name);
              utterance.lang = speechLanguage;
              utterance.onerror = unavailable;
              window.speechSynthesis.speak(utterance);
              return;
            }
            Speech.speak(name, {
              language: speechLanguage,
              useApplicationAudioSession: true,
              volume: 1,
              onError: unavailable,
            });
          } catch {
            unavailable();
          }
        });
    },
    [sourceLanguage, text],
  );
}
