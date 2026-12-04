# Development

## Setup

1. Install Node 22 or newer, then install everything from the repository root:
   ```sh
   npm install
   ```
2. Copy the templates and fill them in (see [environment.md](environment.md)):
   ```sh
   cp apps/website/.env.example apps/website/.env.local
   cp apps/roamenu/.env.example apps/roamenu/.env.local
   ```
   Secrets such as `GEMINI_API_KEY` can go in `~/.config/roamenu/secrets.env` instead. Each app's `.envrc` loads that file through direnv; run `direnv allow` in each folder once. `npm run website` loads `apps/website/.envrc` itself, so it works from the repository root.
3. In `apps/roamenu/.env.local`, set `EXPO_PUBLIC_API_URL` to your computer's local network address and port 3001 (for example `http://192.168.1.10:3001`). A phone can't reach `localhost` on your computer.
4. If you use a database, migrate it once, and again whenever a migration is added:
   ```sh
   cd apps/website && npm run db:migrate
   ```
   Without `DATABASE_URL`, the website keeps data in memory, which is fine for most work.
5. Start the website and Metro in two terminals:
   ```sh
   npm run website
   npm run app
   ```

If the app says "Could not connect to development server", check that your computer's firewall allows incoming connections for Node (Metro uses port 8081, the website 3001).

## Phone builds (without using Expo's build quota)

Local builds compile on your Mac, with no Expo servers or Expo account involved, so they don't count toward your build quota.

**Requirements**
- **iPhone:**
  - Xcode, and the phone connected by cable with Developer Mode on.
  - A paid Apple Developer account for signing. With a free Apple ID, apps expire after 7 days and Xcode may refuse the Sign in with Apple capability.
- **Android:** Android Studio, and USB debugging turned on.

**Commands** (from `apps/roamenu`)
```sh
npx expo run:ios --device       # build and install on an iPhone
npx expo run:android --device   # build and install on an Android phone
npx expo start --clear          # daily development once the build is installed
```
- Rebuild only after adding a package with native code, changing `app.json`, or upgrading the Expo SDK.
- Without `expo-dev-client`, start the server with `npx expo start --dev-client` so it targets the development build instead of Expo Go.
- Installing `expo-dev-client` adds a launcher screen for choosing a server, and makes `npx expo start` target the build automatically. This project keeps its own `ios/` and `android/` folders, so it needs a couple of extra native steps.
- `eas build --local` runs Expo's own build process on your Mac. It also avoids the quota, and can produce signed builds for TestFlight and Google Play.
- `npx expo run:ios --configuration Release --device` installs a standalone copy that runs without your Mac.

**Expo Go or development build?** When `npx expo start` starts, the terminal says "Using Expo Go" or "Using development build". If a development build is missing a native module, it shows a red screen such as "cannot find native module 'ExpoSecureStore'": rebuild it.

**Does a local build replace the installed app?**
- Expo Go is a separate app and is never affected.
- Debug builds (`npx expo run:ios`, `npx expo run:android`, and EAS's `development` profile) are a separate app, **Roamenu Dev** (`com.roamenu.app.dev`). They install beside the released app and keep their own sign-in and data.
  - Set in the Debug configuration of `ios/Roamenu.xcodeproj` (`PRODUCT_BUNDLE_IDENTIFIER`, `ROAMENU_DISPLAY_NAME`) and by `applicationIdSuffix '.dev'` plus `src/debug*/res/values/strings.xml` on Android.
  - Google and Apple sign-in don't work in Roamenu Dev, because their tokens are tied to `com.roamenu.app`. Use email sign-in, or mock sign-in against a local server.
  - On iOS, Roamenu Dev is signed with `ios/Roamenu/RoamenuDev.entitlements`, which leaves out Sign in with Apple, so Xcode can sign it with the team's wildcard profile and no App ID needs registering. The app hides the Apple button in debug builds (`appleSignInEnabled` in `src/config.ts`).
  - Both apps register the `roamenu://` link scheme, so the phone may open shared links in either one.
- Release builds (`--configuration Release`, `--variant release`, EAS `preview` and `production`) are `com.roamenu.app` and replace the installed store or TestFlight app. On Android you must uninstall the existing copy first, because Expo's builds use a different signing key. That clears the app's data.

**Connecting to production or a preview deployment**
- The server comes from `EXPO_PUBLIC_API_URL`, read from `.env` files when the JavaScript is bundled. This works the same in Expo Go and development builds.
- In development, Expo reads `.env.development.local` before `.env.local`. To use production without editing `.env.local`, create `apps/roamenu/.env.development.local`:
  ```
  EXPO_PUBLIC_API_URL=https://roamenu.vercel.app
  EXPO_PUBLIC_PUBLIC_SITE_URL=https://roamenu.vercel.app
  ```
  Then run `npx expo start --clear`. Delete or rename the file to go back to the local server. Git ignores it.
- Release builds read `.env.production.local` instead.
- Mock sign-in is turned off on production and preview; sign in with email, Google or Apple.
- Vercel usually protects preview deployments with a login screen the app can't get past. Turn off Deployment Protection for previews, or test against production. Previews also need their own environment variables (`DATABASE_URL`, `AUTH_SECRET`, and so on).

**Documentation**
- Development builds: https://docs.expo.dev/develop/development-builds/introduction/
- Local debug builds (`npx expo run`): https://docs.expo.dev/guides/local-app-development/
- Expo builds on your own machine (`eas build --local`): https://docs.expo.dev/build-reference/local-builds/
- Environment variables: https://docs.expo.dev/guides/environment-variables/
- Several app variants on one device: https://docs.expo.dev/tutorial/eas/multiple-app-variants/
- iOS Developer Mode: https://docs.expo.dev/guides/ios-developer-mode/

**Android debug keystore.** Debug builds are signed with `apps/roamenu/android/app/debug.keystore`. Git no longer tracks it. On a fresh clone, create one:
```sh
keytool -genkeypair -v -keystore apps/roamenu/android/app/debug.keystore -storepass android -alias androiddebugkey \
  -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"
```

**After pulling changes to native code** (`ios/`, `android/`, `app.json` or a new native package): run `cd apps/roamenu/ios && pod install`, then rebuild with `npx expo run:ios --device`.

**Roamenu Biz (`apps/roamenu-biz`) development and release apps.** Like the consumer app, a development build installs beside the released one:
- `app.config.ts` picks the app from `APP_VARIANT`. Only `APP_VARIANT=release`, set by the `preview` and `production` profiles in `eas.json`, gives **Roamenu Biz** (`com.roamenu.biz`, link scheme `roamenu-biz://`).
- Everything else, including `npx expo run:ios`, `npx expo run:android` and the EAS `development` profile, gives **Roamenu Biz Dev** (`com.roamenu.biz.dev`, `roamenu-biz-dev://`).
- This app has no committed native folders: Expo generates them from the config. After switching variants locally, regenerate them with `npx expo prebuild --clean`.
- Google and Apple sign-in are tied to the release ID, so use email or mock sign-in in Roamenu Biz Dev. It is built without Sign in with Apple and hides the button (`appleSignInEnabled` in `src/config.ts`, set from `extra.appleSignIn` in `app.config.ts`).
- `ios/` and `android/` are ignored by git. If a build fails with "The sandbox is not in sync with the Podfile.lock", or `pod install` stopped part-way, regenerate them: `npx expo prebuild --clean --platform ios`.
- `react-native-purchases` (RevenueCat) is pinned to 11.1.1: from 12.0.0 it needs a `PurchasesHybridCommon` 21.x pod that isn't published on CocoaPods yet (checked 2026-12-03), so `pod install` fails. Before upgrading, check that the version in its `RNPurchases.podspec` is listed by `pod trunk info PurchasesHybridCommon`.

**Running Roamenu Biz locally with mock sign-in.**
1. Start the website with mock sign-in on: `ROAMENU_MOCK_AUTH=1 npm run website` (or set it in `apps/website/.env.local`).
2. Copy `apps/roamenu-biz/.env.example` to `.env.local`, which has `EXPO_PUBLIC_MOCK_AUTH=1`.
3. Run `npx expo run:ios` (or `run:android`) in `apps/roamenu-biz`. Roamenu Biz Dev shows "Sign in as a test user".
- Release builds never show the button, and the server refuses mock sign-in when `NODE_ENV` is `production`, whatever the settings say. A test checks this.
- Scanning and Sync call the AI providers configured for the website (`GEMINI_API_KEY`, `OPENAI_API_KEY`), so they cost money even locally.

## Checks

Run everything from the root with `npm run check`, or per project:

| Project | Commands |
|---|---|
| `apps/roamenu` | `npm run type-check`, `npm run lint`, `npm run format:check` (`npm run format` fixes formatting), `npm test` |
| `apps/roamenu-biz` | `npm run type-check`, `npm run lint`, `npm run format:check`, `npm test` |
| `apps/website` | `npm run type-check`, `npm run lint`, `npm test`, `npm run build` |

`.github/workflows/ci.yml` runs the same checks on pull requests into `main` only; pull requests into `preview` and pushes don't run it, so run `npm run check` yourself before merging into `preview`. In CI, the website's tests also run against a real Postgres database.

**Tests never touch real services.** `apps/website/vitest.config.ts` blanks `DATABASE_URL` and the AI keys, because direnv exports the real values into your shell.

**Postgres tests locally**, without Homebrew: the `embedded-postgres` npm package runs a throwaway server. Install it in a temporary folder, not in the project:
```sh
PGTMP=$(mktemp -d /tmp/roamenu-pg.XXXXXX) && cd "$PGTMP" && npm init -y >/dev/null && npm install embedded-postgres
cat > start.mjs <<'JS'
import EmbeddedPostgres from "embedded-postgres";
const pg = new EmbeddedPostgres({ databaseDir: "./data", user: "postgres", password: "postgres", port: 54329, persistent: false });
await pg.initialise(); await pg.start(); await pg.createDatabase("roamenu_test"); console.log("READY");
process.on("SIGINT", async () => { await pg.stop(); process.exit(0); });
JS
node start.mjs   # leave it running; Ctrl+C stops it and deletes the data
# In another terminal:
cd apps/website && ROAMENU_TEST_DATABASE_URL=postgres://postgres:postgres@localhost:54329/roamenu_test npx vitest run
```

## Notes

- **Fresh website checkout:** run `npx next typegen` before `tsc` (`npm run type-check` does this). After removing a route, delete `apps/website/.next/dev/types`.
- **Translations:** add app text to `packages/shared-utils/src/app-text.ts` in all 32 languages. A test checks every key and placeholder.
- **A new language:** add its code to `appLanguages` and its English name to `menuScanLanguageNames` (`packages/contracts/src/languages.ts`), then add it to:
  - `languageOptions` and `translations` (`packages/shared-utils/src/translations.ts`);
  - the translations and `scanProgressMessages` in `app-text.ts`;
  - `errorMessages` (`apps/roamenu/src/api-errors.ts`) and `speechLocales` (`apps/roamenu/src/locale.ts`);
  - the legal page titles (`apps/website/src/app/legal-content.ts`);
  - the phone's language lists, so the app starts in the phone's language: `CFBundleLocalizations` in `apps/roamenu/ios/Roamenu/Info.plist` and in `app.json`, and `android/app/src/main/res/xml/locales_config.xml`.

  The tests flag missing text; the type checker flags most of the rest.
  - A right-to-left language also goes in `isRtlLanguage` (`apps/roamenu/src/layout-direction.ts`) and `textDirection` (`apps/website/src/lib/shared-menu-view.ts`). Use start/end rather than left/right in new styles, and check the screens with the language selected.
- **API changes:** update `packages/contracts` first, then the website and the app.
