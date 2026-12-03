import type { ConfigContext, ExpoConfig } from 'expo/config';
import { withAndroidManifest, type ConfigPlugin } from 'expo/config-plugins';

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
// - release (EAS `preview` and `production`, which set APP_VARIANT=release): "Roamenu Biz", com.roamenu.restaurantowner;
// - development (everything else, including `npx expo run:ios` and `run:android`): "Roamenu Biz Dev", with `.dev`
//   added to the ID and its own link scheme.
// Google and Apple sign-in are tied to the release ID, so the dev app uses email sign-in.
const releaseId = 'com.roamenu.restaurantowner';

export default ({ config }: ConfigContext): ExpoConfig => {
  const isRelease = process.env.APP_VARIANT === 'release';
  const id = isRelease ? releaseId : `${releaseId}.dev`;
  return withSingleTopActivity({
    ...config,
    name: isRelease ? 'Roamenu Biz' : 'Roamenu Biz Dev',
    slug: config.slug ?? 'roamenu-restaurant-owner',
    scheme: isRelease ? 'roamenu-biz' : 'roamenu-biz-dev',
    ios: { ...config.ios, bundleIdentifier: id },
    android: { ...config.android, package: id },
  });
};
