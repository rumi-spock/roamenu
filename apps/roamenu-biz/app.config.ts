import type { ConfigContext, ExpoConfig } from 'expo/config';
import fs from 'node:fs';
import path from 'node:path';
import { withAndroidManifest, withDangerousMod, type ConfigPlugin } from 'expo/config-plugins';

// The app's interface languages, declared to the phone so its per-app language setting offers them
// (iOS Settings > Roamenu Biz > Language; Android 13+ App languages). Expo's config loader can't import the
// shared packages, so the list is repeated here; tests/i18n.test.ts checks it matches `appLanguages`.
export const interfaceLanguages = [
  'en',
  'es',
  'pt',
  'nl',
  'uk',
  'ro',
  'lt',
  'sv',
  'fi',
  'nb',
  'da',
  'tr',
  'sk',
  'hu',
  'de',
  'fr',
  'it',
  'pl',
  'ru',
  'cs',
  'el',
  'bg',
  'hr',
  'sr',
  'sl',
  'lv',
  'et',
  'ca',
  'ar',
  'zh-CN',
  'ja',
  'ko',
];
const iosLocales = interfaceLanguages.flatMap((code) =>
  code === 'zh-CN' ? ['zh-Hans'] : code === 'sr' ? ['sr', 'sr-Latn'] : code === 'pt' ? ['pt', 'pt-PT'] : [code],
);
const androidLocales = interfaceLanguages.map((code) => (code === 'sr' ? 'sr-Latn' : code));

const withAndroidLocales: ConfigPlugin = (config) => {
  const withFile = withDangerousMod(config, [
    'android',
    (modConfig) => {
      const directory = path.join(modConfig.modRequest.platformProjectRoot, 'app/src/main/res/xml');
      fs.mkdirSync(directory, { recursive: true });
      const locales = androidLocales.map((code) => `  <locale android:name="${code}"/>`).join('\n');
      fs.writeFileSync(
        path.join(directory, 'locales_config.xml'),
        `<?xml version="1.0" encoding="utf-8"?>\n<locale-config xmlns:android="http://schemas.android.com/apk/res/android">\n${locales}\n</locale-config>\n`,
      );
      return modConfig;
    },
  ]);
  return withAndroidManifest(withFile, (manifest) => {
    const application = manifest.modResults.manifest.application?.[0];
    if (application) {
      application.$['android:localeConfig'] = '@xml/locales_config';
      application.$['android:supportsRtl'] = 'true';
    }
    return manifest;
  });
};

// RevenueCat: the Android purchase screen needs the main activity to be `singleTop` (Expo uses
// `singleTask`), or a purchase can be cancelled when the owner switches apps to confirm a payment.
const withSingleTopActivity: ConfigPlugin = (config) =>
  withAndroidManifest(config, (manifest) => {
    for (const activity of manifest.modResults.manifest.application?.[0]?.activity ?? []) {
      if (activity.$['android:name'] === '.MainActivity') activity.$['android:launchMode'] = 'singleTop';
    }
    return manifest;
  });

// Two apps from one project, so a development build installs beside the released one on the same phone:
// - release (EAS `preview` and `production`, which set APP_VARIANT=release): "Roamenu Biz", com.roamenu.biz;
// - development (everything else, including `npx expo run:ios` and `run:android`): "Roamenu Biz Dev", with `.dev`
//   added to the ID and its own link scheme.
// Google and Apple sign-in are tied to the release ID, so the dev app uses email and mock sign-in. The dev app is
// built without the Sign in with Apple capability, and `extra.appleSignIn` tells the app not to offer the button.
const releaseId = 'com.roamenu.biz';

export default ({ config }: ConfigContext): ExpoConfig => {
  const isRelease = process.env.APP_VARIANT === 'release';
  const id = isRelease ? releaseId : `${releaseId}.dev`;
  return withAndroidLocales(
    withSingleTopActivity({
      ...config,
      name: isRelease ? 'Roamenu Biz' : 'Roamenu Biz Dev',
      slug: config.slug ?? 'roamenu-biz',
      scheme: isRelease ? 'roamenu-biz' : 'roamenu-biz-dev',
      ios: {
        ...config.ios,
        bundleIdentifier: id,
        usesAppleSignIn: isRelease,
        infoPlist: { ...config.ios?.infoPlist, CFBundleLocalizations: iosLocales },
      },
      android: { ...config.android, package: id },
      extra: { ...config.extra, appleSignIn: isRelease },
    }),
  );
};
