# Roamenu improvement roadmap

Covers all three projects: the consumer app (`apps/roamenu`), the restaurant-owner app (`apps/restaurant-owner`) and the website/API (`../roamenu-website`). Last updated 2026-11-30.

## Status

| Phase | Status |
|---|---|
| 0. Automated checks (CI) | Done (app CI added in Phase 4; first run happens when the branch is pushed) |
| 1. Critical security, cost and correctness fixes | Done; website part not yet deployed |
| 2. Hardening and consistent API responses | Done (item 6, shorter tokens, skipped); not yet deployed |
| 3. Database foundation | Done except item 1 (needs you); not yet deployed |
| 4. Consumer app quality | Done; needs testing on a phone, and a live Japanese/Chinese scan check |
| 5. Repositories, shared definitions, documentation | To do |
| 6. Product improvements | To do |

### Release plan

Work happens on branches and ships together once tested end to end:
- Website: `feature/opus_redesign` in `roamenu-website` (Phases 1 onwards). Production still runs `main`.
- App: `feature/opus_redesign` in this repository (Phase 2 onwards). Phase 1 app changes are already on `main`.
- All phases go on these two branches; no branch per phase.
- When everything is ready: merge both, complete "Before deploying or releasing" below, deploy the website, then build and release the app.
- Release the app at the same time as the website: from Phase 2, Apple sign-in requires a nonce that older builds don't send.

### What Phases 0 and 1 delivered

- **CI.** `.github/workflows/ci.yml` in the website repository: lint, type check, tests (including Postgres integration tests against a CI database) and build. The app repository has no workflow yet; it should run type check and tests for both apps.
- **Sign-in and accounts:**
  - Login tokens carry an issue time and can be revoked.
  - Account deletion removes the profile, password login and share links in one transaction, and revokes existing tokens.
  - Production refuses to run with a missing or placeholder `AUTH_SECRET`, or without `DATABASE_URL`.
- **Scan endpoint:**
  - Checks sign-in and the image before charging quota, and refunds quota when a scan fails.
  - Runs for up to 300 seconds, with a 4 MB upload limit.
- **Share links:**
  - Require sign-in, are rate-limited and size-capped, store their owner and last 7 days.
  - The app creates a link only when the user taps Copy, WhatsApp or QR.
- **App:**
  - Login token kept in `expo-secure-store` (the device's encrypted storage).
  - Multi-page category bug fixed.
  - Editing preferences no longer replaces the current menu.
  - Allergy warning in all 14 languages.
- **Removed:** the hard-coded localhost and home-network CORS origins, the local-only Google callback route, and the app's web Google redirect setting.

### Current limits

| Limit | Value | Setting |
|---|---|---|
| Successful scans per user | 15 per day; failed scans are refunded | `MENU_SCAN_DAILY_USER_REQUESTS` |
| Scan attempts per user | 3 × the user limit (45 per day); not refunded | (derived) |
| Successful scans across all users | 2,000 per day. Reaching it returns `daily_capacity_reached` and logs `menu_scan_daily_global_limit_reached` | `MENU_SCAN_DAILY_GLOBAL_REQUESTS` |
| Scanning on/off | On; set to `0` to switch off immediately | `MENU_SCAN_ENABLED` |
| Upload size | 4 MB (Vercel rejects bodies over 4.5 MB) | `MENU_SCAN_MAX_UPLOAD_BYTES` |
| Sign-ups per network | 30 per hour | `src/services/rate-limit.ts` |
| Email sign-ins | 50 per 15 min per network; 10 per 15 min per email address | `src/services/rate-limit.ts` |
| Google/Apple sign-ins per network | 60 per 15 min | `src/services/rate-limit.ts` |
| Share links | 50 per user per day; 512 KB maximum; valid 7 days | `MENU_SHARE_TTL_HOURS` (default 168) |

Scans have no per-network limit, because diners on shared restaurant, hotel or mobile networks share one public IP address.

## Before deploying or releasing

- [ ] **Vercel production environment:**
  - `AUTH_SECRET` is a unique random value of at least 32 characters (for example `openssl rand -base64 48`).
  - `DATABASE_URL` is set, and points at a database used only by Roamenu production (see Phase 3 item 1).
  - `CRON_SECRET` is set (`openssl rand -base64 32`). Vercel sends it to the daily clean-up; without it, expired shares and rate-limit records are never deleted.
  - Remove `MENU_SHARE_TTL_HOURS=2` if present, so the 7-day default applies.
  - Set `MENU_SCAN_DAILY_GLOBAL_REQUESTS` if 2,000 a day doesn't suit your budget.
  - Set `CORS_ALLOWED_ORIGINS` only if a browser client needs the API.
- [ ] **Before deploying**, run the database migrations against production (the app no longer creates tables itself):
  ```sh
  cd roamenu-website
  DATABASE_URL='<production URL from Vercel>' npm run db:migrate
  ```
  It is safe to run more than once, and on a database the old code already set up. Run it again whenever a deployment adds a migration (`src/db/migrations.ts`).
- [ ] After deploying, `GET /api/health` returns `{"ok":true,"problems":[]}`. Otherwise `problems` names what to fix: `auth_secret`, `database_url`, `database_unreachable` or `migrations_pending`.
- [ ] In Vercel → the project → Settings → Cron Jobs, check that `/api/cron/cleanup` is listed (daily at 03:00 UTC). After its first run, the logs show `cleanup_completed` with counts.
- [ ] Set up an alert on the log event `menu_scan_daily_global_limit_reached`.
- [ ] Any development or preview build installed before Phase 1 must be rebuilt, because `expo-secure-store` is native code. Expo Go already includes it.
- [ ] Release the new app build together with the website: Phase 2 Apple sign-in fails on older builds because they send no nonce.
## Development builds (testing on your phone without using Expo's build quota)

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
- A local build uses the same app ID (`com.roamenu.app`) as Expo cloud builds, so it replaces them.
- On Android you must uninstall the existing copy first, because Expo's builds use a different signing key. That clears the app's data.
- To keep both side by side, give development builds their own app ID (for example `com.roamenu.app.dev`), as in the app-variants guide below.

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

## Phase 2 — Hardening and consistent API responses (done 2026-11-30)

1. **Error format.** `apiError()` in `src/lib/api-error.ts` (website) lists every code. All routes return `{ code, error }`, and 500 errors never include exception text. The daily quota error is now `scan_limit_reached` with the original wording plus a `limit` field.
2. **App errors and tokens.**
   - `src/api-errors.ts` (app) turns codes into messages in all 14 languages; unknown codes get a generic message, never server text.
   - Every sign-in route returns both `token` and `accessToken`, and the app accepts either. **Follow-up:** once no tester uses a pre-Phase 2 build, drop `accessToken` from the server.
3. **Passwords.** scrypt with p=5. Older hashes are upgraded on the next successful sign-in, and unknown emails run a dummy hash.
4. **Small fixes:**
   - Apple sign-in nonce: the app hashes a random nonce with `expo-crypto`, and the server requires the raw value and checks it.
   - The Gemini key is sent in the `x-goog-api-key` header.
   - `ROAMENU_DEBUG` is ignored in production.
5. **Security headers** on every page: nosniff, referrer policy, `X-Frame-Options: DENY`, permissions policy, and a report-only CSP. **Follow-up:** after a few days without CSP warnings in the browser console, rename the header to `Content-Security-Policy` to enforce it.
6. **Skipped:** shorter login tokens with silent refresh.
7. **Privacy policy** names the processors (Google Gemini, OpenAI, Vercel, Aiven, Google and Apple sign-in), how long each kind of data is kept, and what account deletion removes. **Check before launch:** confirm production also uses Aiven, and have the text reviewed. The terms were not changed.

## Phase 3 — Database foundation (after Phase 1; can run alongside Phase 4)

1. **Separate databases.** Confirm preview and production use separate databases. The code labels only rate-limit records by environment, which suggests they share one. The local `DATABASE_URL` points at an Aiven server named `…-splitmesa`, so Roamenu may also share a server with the Split Mesa project; give Roamenu its own database.
2. **Migrations (done).** `src/db/migrations.ts` holds numbered migrations, applied by `npm run db:migrate` and recorded in `schema_migrations`.
   - The runner uses its own connection, an advisory lock, and one transaction per migration.
   - `0001` is the baseline of the five existing tables, written with `IF NOT EXISTS` so it is safe on existing databases.
   - The lazy `ensure*Schema` functions are gone. A database must be migrated before the website uses it; `/api/health` reports `migrations_pending` until it is.
   - `npm run db:migrate` reads `DATABASE_URL` from the shell only (direnv provides it locally), not from `.env.local`.
3. **JSON storage fix (done).** All JSON writes go through `toJsonParameter()` (`sql.json`), and migration `0002` converts existing quoted-string rows. The readers still accept both formats; that can be removed once `0002` has run everywhere.
4. **Indexes (done):** migration `0003`.
5. **Scheduled clean-up (done).** `/api/cron/cleanup`, run daily by Vercel Cron (`vercel.json`) and protected by `CRON_SECRET`. It deletes expired shares, rate-limit records untouched for over 25 hours, and token revocations older than the 30-day token lifetime. Share creation no longer does clean-up.

## Phase 4 — Consumer app quality (done 2026-11-30)

1. **Testable logic.** Tested modules in `src/`:
   - `saved-scan.ts`: versioned saved-scan format; version 1 scans are upgraded when loaded.
   - `locale.ts`: device, speech and scan languages.
   - `auth-form.ts`: sign-in form checks.
   - `menu-domain.ts`: preference parsing, image label layout and progress messages.
2. **Main screen split.** Formatting was applied in its own commit.
   - `MenuScanner.tsx` went from about 3,500 formatted lines to about 260.
   - Hooks in `src/hooks/`, components in `src/components/`.
   - A few small bugs were fixed along the way (see the commit message).
3. **Translations.**
   - `packages/shared-utils/src/app-text.ts` holds every interface string in all 14 languages; a test checks each language covers every key.
   - Downloaded packs only replace keys the app knows. The website's packs use older key names, so they now only matter for existing test builds and can be removed once those are retired.
   - The website packs and README no longer contain Split Mesa or trip/expense text.
4. **Interface fixes.**
   - The app asks before changing language.
   - Menus can be scanned into Japanese and Simplified Chinese.
   - Long menus use a virtualised list.
   - Page images are kept in the documents folder.
   - No microphone permission; light appearance only.
   - A setup screen appears when `EXPO_PUBLIC_API_URL` is missing.
   - The unused icon gallery is deleted.
   - Native files (`ios/`, `android/`) were updated as well as `app.json`, because EAS builds use the committed folders.
5. **Tooling.**
   - ESLint (Expo config) and Prettier in both apps.
   - `.github/workflows/apps-ci.yml` runs the type check, lint, format check and tests.

**Still to check:**
- Test on a phone:
  - sign-in with all methods;
  - scan, add a page and restore;
  - share, QR code and speech;
  - change language (both choices);
  - delete account.
- Run a live scan with the app set to Japanese and to Chinese, against the website from this branch.

## Phase 5 — Repositories, shared definitions, documentation

1. **Git clean-up.**
   - Stop tracking `apps/roamenu/500` (a stray curl cookie file) and `apps/roamenu/android/app/debug.keystore`. Both are confirmed tracked.
   - Fix the root `.gitignore` keystore rule, which only matches `android/app/debug.keystore` at the repository root.
   - Add `*.tsbuildinfo` and `coverage/` to `.gitignore`.
2. **Monorepo (needs your approval).**
   - Move `roamenu-website` into this repository as `apps/website`, keeping its history.
   - Add npm workspaces with one lockfile, and update the Vercel root directory.
   - Add `packages/contracts` (types, validation schemas, language lists, error codes) for the website and both apps.
   - Optionally rename `priceInPence` to `priceMinor`, with a saved-data migration.
3. **Owner app.** Fix the icon path (`../../assets/icon.png` doesn't exist) and add `eas.json` with an EAS project ID. CI already type-checks it.
4. **Documentation:**
   - a root README;
   - `docs/architecture.md` (diagram);
   - `docs/api.md` (all routes, authentication, error codes, limits);
   - `docs/environment.md` (every variable per environment);
   - `docs/release.md` (EAS, Vercel, migrations);
   - a root `AGENTS.md` with commands and conventions for AI agents;
   - complete `.env.example` files.
   This roadmap can move to the root `docs/` folder then.

## Phase 6 — Product improvements (after Phases 1–2)

1. **Shared menus in the browser** at `/menu/[shareId]`, so recipients don't need the app.
   - Show categories, prices, allergens, an "Open in Roamenu" button and store links.
   - Hide the page from search engines and show a friendly page for expired links.
2. **Structured allergens.**
   - The AI returns the 14 EU allergen codes.
   - Preferences come from a picker (the 14 allergens, common diets, plus free text).
   - Match on codes first, with text matching as a fallback. Keep the text matching broad: whole-word matching would miss "walnuts" and compound words.
3. **AI reliability.**
   - Fall back to the other provider within the time limit.
   - Log the prompt version.
   - Keep a manual test script with sample menus: Japanese, Korean, multi-column layouts, and KRW/JPY prices.
4. **Subscriptions (planned before public launch).**
   - 3 free scans per user, then scan packs of 100, 200 or 500, sold through Apple In-App Purchase and Google Play Billing as consumable purchases.
   - Keep the credit balance on the server and verify receipts there; RevenueCat can simplify this.
   - Reuse the existing reserve-and-refund flow, so failed scans don't use free scans or credits.
   - Apply the global daily ceiling to free scans only, never to paid scans.
   - Keep a minimal hashed "free scans used" record that survives account deletion, so deleting and re-signing in doesn't grant new free scans. Mention it in the privacy policy.
   - Keep a generous daily safety cap (about 100) for paying users.
5. **Owner app features.** These need a separate plan. Earlier decisions:
   - It is a separate Expo app.
   - The owner's own language is the authoritative source.
   - Published menus are durable and live at stable public URLs on the website.
   - The website stays the public surface.

## Further considerations

- **Account linking.** One person using Google, Apple and email currently gets three accounts and three quotas. Add `users` and `user_identities` tables, and link accounts by verified email before public launch.
- **Stronger abuse protection than IP addresses:** email verification for password accounts, and Apple App Attest / Google Play Integrity.
- **Generated native folders.** Try `npx expo prebuild --clean` on a branch, and stop committing `ios/` and `android/` if the result shows no hand-made edits.
- **Error reporting.** Add Sentry (or similar) to both apps and the website before launch.

## Decisions so far

- Roamenu is pre-launch or in internal testing, so API and saved-data changes may break older builds. Small compatibility steps are kept for testers.
- Shared links open in the browser with an "Open in app" button, and last 7 days.
- Only successful scans count toward quotas.
- The targets are iOS and Android. Expo web is a development convenience only.
- The restaurant-owner app gets configuration fixes only, until its own plan.
- Moving the website into the monorepo needs explicit approval.

## Testing

- **Website** (`roamenu-website`):
  - `npm run lint`, `npx tsc --noEmit`, `npm test` and `npm run build`.
  - On a fresh checkout, run `npx next typegen` before `tsc`.
  - After removing a route, delete `.next/dev/types`; the dev server recreates it.
- **Apps** (`apps/roamenu`, `apps/restaurant-owner`): `npm run type-check`, `npm run lint`, `npm run format:check` (or `npm run format` to fix), and `npm test` for the consumer app.
- **Tests must never touch the real database or AI providers.** `vitest.config.ts` blanks `DATABASE_URL`, `GEMINI_API_KEY` and `OPENAI_API_KEY`, because direnv exports the real values into your shell.
- **Postgres integration tests** run in the website's CI. Locally (no Homebrew needed), the `embedded-postgres` npm package runs a throwaway server. Install it in a temporary folder, not in the project:
  ```sh
  PGTMP=$(mktemp -d /tmp/roamenu-pg.XXXXXX) && cd "$PGTMP" && npm init -y >/dev/null && npm install embedded-postgres
  cat > start.mjs <<'JS'
  import EmbeddedPostgres from "embedded-postgres";
  const pg = new EmbeddedPostgres({ databaseDir: "./data", user: "postgres", password: "postgres", port: 54329, persistent: false });
  await pg.initialise(); await pg.start(); await pg.createDatabase("roamenu_test"); console.log("READY");
  process.on("SIGINT", async () => { await pg.stop(); process.exit(0); });
  JS
  node start.mjs   # leave running; Ctrl+C stops it and deletes the data
  # In another terminal, from roamenu-website:
  ROAMENU_TEST_DATABASE_URL=postgres://postgres:postgres@localhost:54329/roamenu_test npx vitest run
  ```
