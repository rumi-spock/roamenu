# Roamenu improvement roadmap

Covers the whole repository: the consumer app (`apps/roamenu`), the website and API (`apps/website`), the Roamenu Biz app for restaurant owners (`apps/roamenu-biz`) and the shared packages. Last updated 2026-12-01.

How-to guides live next to this file: [architecture](architecture.md), [API](api.md), [environment](environment.md), [development](development.md) and [release](release.md).

## Status

| Phase | Status |
|---|---|
| 0. Automated checks (CI) | Done (app CI added in Phase 4; first run happens when the branch is pushed) |
| 1. Critical security, cost and correctness fixes | Done; website part not yet deployed |
| 2. Hardening and consistent API responses | Done (item 6, shorter tokens, skipped); not yet deployed |
| 3. Database foundation | Done; not yet deployed |
| 4. Consumer app quality | Done; needs testing on a phone, and a live Japanese/Chinese scan check |
| 5. Repositories, shared definitions, documentation | Done; Vercel must be pointed at this repository before the next deploy ([release.md](release.md)) |
| 6. Product improvements | In progress: shared menus in the browser are done; the AI fallback is built but switched off; allergens, scan packs and the owner app are next |

### Release plan

- All work is on `feature/opus_redesign` in this repository, with no branch per phase. Since Phase 5 the website is part of it (`apps/website`).
- Production still runs the `main` branch of the old `roamenu-website` repository until Vercel is switched over.
- When everything is tested end to end: merge to `main`, switch Vercel to this repository, then follow [release.md](release.md): migrate, deploy the website, then build and release the app.
- Release the app at the same time as the website: from Phase 2, Apple sign-in requires a nonce that older builds don't send.

### What Phases 0 and 1 delivered

- **CI.** Lint, type check, tests (including Postgres integration tests against a CI database) and build. Since Phase 5, one workflow (`.github/workflows/ci.yml`) covers the website and both apps.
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

See the rate limits in [api.md](api.md#rate-limits) and the settings in [environment.md](environment.md).

## Before deploying or releasing

Follow the checklists in [release.md](release.md).

## Development builds

Moved to [development.md](development.md#phone-builds-without-using-expos-build-quota).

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
7. **Privacy policy** names the processors (Google Gemini, OpenAI, Vercel, Aiven, Google and Apple sign-in), how long each kind of data is kept, and what account deletion removes. **Check before launch:** production is moving to DigitalOcean ([Database provider](#database-provider-decided-2026-12-05)); name it in the policy instead of Aiven, and have the text reviewed. The terms were not changed.

## Phase 3 — Database foundation (done 2026-12-01)

1. **Separate databases (done).** Production has its own database instance. Local development and preview deployments share one database, `roamenu_local`, on the same Aiven server as Split Mesa. So test data from either shows up in both, and a preview build's migrations (`vercel-build`) also migrate the local database. Production is moving to DigitalOcean (see [Database provider](#database-provider-decided-2026-12-05)).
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

## Phase 5 — Repositories, shared definitions, documentation (done 2026-11-30)

1. **Git clean-up.**
   - The stray `500` file and the Android debug keystore are no longer tracked; [development.md](development.md) explains how to create a keystore.
   - `.gitignore` rules now work at any folder depth, and also cover `*.tsbuildinfo` and `coverage/`.
2. **Monorepo.**
   - `roamenu-website` moved into `apps/website` with its full history.
   - npm workspaces install everything with one root lockfile; React is pinned to 19.3.0 everywhere.
   - The apps start from `index.ts`; iOS pods and `REACT_NATIVE_PATH` use the root `node_modules`.
   - One CI workflow covers the website and both apps.
   - `packages/contracts` holds the API types, shared-menu validation, language lists and error codes, used by the website, the app and `shared-utils`.
   - `priceInPence` is renamed `priceMinor` everywhere:
     - website migration `0004` renames it in stored shared menus;
     - saved scans move to version 3;
     - `readPriceMinor()` still accepts the old name.
3. **Owner app.**
   - Icon fixed (`apps/roamenu-biz/assets/icon.png`).
   - `eas.json` added; light appearance.
   - Still needs `eas init` to get its EAS project ID (it creates the project in your Expo account).
4. **Documentation.**
   - A root `README.md` and `AGENTS.md`.
   - `docs/architecture.md`, `api.md`, `environment.md`, `development.md` and `release.md`.
   - Complete `.env.example` files.
   - This roadmap moved to `docs/`.

**Needs you:**
- Point Vercel at this repository, with root directory `apps/website` ([release.md](release.md)).
- ~~Run `npm run db:migrate` on your development database~~: done 2026-12-01 on `roamenu_local`, after dropping a stale `schema_migrations` table from an earlier, uncommitted migration attempt.
- Run `eas init` for the owner app, when you want to build it.

## Phase 6 — Product improvements (started 2026-12-01)

1. **Shared menus in the browser (done).** `/menu/[shareId]` shows the whole menu, so recipients don't need the app.
   - Dishes grouped by heading, with the original name, pronunciation, description, allergens and price. Prices use the viewer's browser locale, through `formatMenuPrice()`, which moved to `packages/contracts` so the app and the page format them the same way.
   - An "Open in Roamenu" button, plus store links once `NEXT_PUBLIC_IOS_APP_STORE_URL` and `NEXT_PUBLIC_ANDROID_PLAY_STORE_URL` are set.
   - Never indexed (`noindex, nofollow`). Expired and unknown links get a friendly page with status 404.
   - The page text is English. See [Later](#later) for showing it in the reader's language.
2. **Structured allergens.** Done (prompt version `2026-12-02.2`).
   - The AI returns the 14 EU allergen codes plus meat, pork, beef, poultry and alcohol, as `tags`.
   - Preferences come from a picker (`preferenceCategories`, such as seafood = fish, crustaceans and molluscs), plus free text. Typed text that names a category in any app language counts as that category, so preferences saved before the picker still work.
   - Match on codes first, with text matching as a fallback for typed preferences and scans from before tags. Keep the text matching broad: whole-word matching would miss "walnuts" and compound words.
3. **AI reliability.**
   - **Built, switched off:** a failed scan can fall back to the other configured provider with the time that is left (`src/services/menu-scan-fallback.ts`; a menu too large for the output budget is not retried; a scan that falls back is paid for twice). It stays off (`MENU_SCAN_PROVIDER_FALLBACK_ENABLED`, default `0`) until it becomes its own feature: choose the backup provider, and give it a prompt tuned for it rather than the Gemini prompt. Then switch the setting on, or rework the module.
   - **Done:** logs include `promptVersion` (`menuPromptVersion` in `menu-scanner.ts`) and whether a fallback happened (`fallback: true` on `menu_scan_completed`; each failed attempt logs `menu_scan_provider_failed`).
   - **To do:** a manual test script that scans a folder of sample menus (Japanese, Korean, multi-column layouts, KRW/JPY prices) with each provider and prints item counts, currency and prices. It needs sample photos from you.
4. **Subscriptions (planned before public launch).**
   - 3 free scans per user, then scan packs of 100, 200 or 500, sold through Apple In-App Purchase and Google Play Billing as consumable purchases.
   - Keep the credit balance on the server and verify receipts there; RevenueCat can simplify this.
   - Reuse the existing reserve-and-refund flow, so failed scans don't use free scans or credits.
   - Apply the global daily ceiling to free scans only, never to paid scans.
   - Keep a minimal hashed "free scans used" record that survives account deletion, so deleting and re-signing in doesn't grant new free scans. Mention it in the privacy policy.
   - Keep a generous daily safety cap (about 100) for paying users.
5. **Owner app features (Roamenu Biz).** Planned in [restaurants.md](restaurants.md) (2026-12-02); phases A to F built 2026-12-03. Open work is in its [To do](restaurants.md#to-do) list. Earlier decisions:
   - It is a separate Expo app.
   - The owner's own language is the authoritative source.
   - Published menus are durable and live at stable public URLs on the website.
   - The website stays the public surface.
6. **App redesign (done 2026-12-01).** The editorial design: white surfaces with hairline dividers, serif headlines (as on the website), one primary "Scan a menu" button with "Choose from library" beside it, dishes as a list with prices aligned right, and the menu's actions in a dark floating bar. One "Share" button opens the system share sheet, replacing "Copy menu link" and "Share on WhatsApp". Colours and fonts live in `colors` in `apps/roamenu/src/styles.ts`.
7. **Languages (done 2026-12-01; Arabic 2026-12-02).** 32 languages: Turkish, Slovak, Hungarian, German, French, Italian, Polish, Russian, Czech, Greek, Bulgarian, Croatian, Serbian (Latin script), Slovenian, Latvian, Estonian, Catalan and Arabic were added.
   - Arabic is laid out right to left. Switching between Arabic and a left-to-right language takes effect when the app is reopened (a React Native limit), and the app says so. Prices always use Western digits; the menu photo and its labels never mirror.
   - Pronunciation is written in the reader's own script (Cyrillic for Russian, Arabic script for Arabic, katakana for Japanese, and so on).
   - The app starts in the phone's language: iOS and Android now declare the supported languages, which also enables the per-app language setting.
   - The language list has a search box.
   - The shared-menu web page and the expired-link page follow the visitor's browser language (the dishes stay in the language they were shared in).
   - **Before launch:** have native speakers review the new translations, at least for Spain's languages and the largest markets. Valencian, Basque and Galician were left out because phones don't offer them as system languages.
8. **Dish photos (done 2026-12-01).** Each dish has a photo button in the app and a "Photos" link on the shared page. They open a Google Images search for the dish's name as printed on the menu (`dishImageSearchUrl` in `packages/contracts`). The link is built on the device, so it adds no AI tokens or cost. Set menus have none, and neither do dishes the menu already pictures (the AI marks them with `hasPhoto`, about 5 output tokens per dish). The first time, the app explains that the photos are only examples; the shared page says so in its footer. Showing real thumbnails would need a paid image search service and permission to display the images. Since 2026-12-04 the scan also returns a `photoQuery` per dish (the name plus the kind of dish and main ingredients, about 8 output tokens per dish), because names such as Diavola or Regina found people, cars and places; older data searches for the name plus its section heading. Since 2026-12-06 (`menuPromptVersion` `2026-12-06.1`), options printed under a dish, such as "Sirniky: con crema agria 9, mermelada y crema agria 10", become one dish per option named with the dish ("Sirniky con crema agria"), never a heading of their own, and their photo phrase always includes the dish's name; options that share one price are listed in the dish's description.

## Later

- **Account linking.** One person using Google, Apple and email currently gets three accounts and three quotas. Add `users` and `user_identities` tables, and link accounts by verified email before public launch.
- **Stronger abuse protection than IP addresses:** email verification for password accounts, and Apple App Attest / Google Play Integrity.
- **Generated native folders.** Try `npx expo prebuild --clean` on a branch, and stop committing `ios/` and `android/` if the result shows no hand-made edits.
- **Build and release without EAS.** For now the app is built and submitted with EAS. Later, build locally (Xcode archive for iOS, `./gradlew bundleRelease` for Android) and upload to App Store Connect and Play Console directly. Keep the Expo libraries; only EAS goes. What EAS does today that must move:
  - **Build settings:** the `EXPO_PUBLIC_*` values live only in `apps/roamenu/eas.json`. Move them to `apps/roamenu/.env.production`, or a local release build opens on the missing-API-URL screen.
  - **Android signing:** `android/app/build.gradle` signs release builds with the debug keystore. Create an upload keystore, keep it outside the repository, and read its path and passwords from `~/.gradle/gradle.properties`. Use Play App Signing.
  - **Build numbers:** EAS increments them (`appVersionSource: remote`, `autoIncrement`). Add a script that bumps Android `versionCode` and the iOS build number before each upload.
  - **iOS certificates:** use Xcode automatic signing with the Apple Developer account instead of EAS-managed credentials.
  - **Google sign-in on Android:** the Android OAuth client is tied to the signing certificate's SHA-1. Add the Play App Signing SHA-1 (and the upload key's) in Google Cloud, or sign-in fails in store builds.
  - Write the steps in `docs/release.md`.
- **Error reporting.** Add Sentry (or similar) to both apps and the website before launch.
- **Database provider:** decided, see [below](#database-provider-decided-2026-12-05).
- **Migration table name.** Rename `schema_migrations` to `roamenu_schema_migrations`, so a database used by another tool can't confuse the runner. A stale table from an earlier, uncommitted attempt blocked the first migration of `roamenu_local`.
- **Links that open the app directly.** Shared links are `https://` links; set up iOS universal links and Android app links so they open Roamenu when it's installed, instead of going through the web page.
- **Price display.** Prices from menus whose `sourceLanguage` isn't a language code (for example "Japanese") are now formatted in English, not shown raw. Consider asking the AI for a language code.

## Database provider (decided 2026-12-05)

**Production moves to DigitalOcean Managed PostgreSQL**: the smallest single-node plan, about $15 a month (1 GiB RAM, 1 vCPU, 10 GiB storage), in **London (LON1)**, following the [London region rule](#decisions-so-far). Local development and preview stay on the Aiven free plan.

Why:
- **Size isn't the issue.** On 2026-12-05 the shared local/preview database was 9 MB, of which an empty Postgres is about 7–8 MB. Estimated production use is 0.5–2 MB per restaurant (most of it translations: one row per dish per guest language), plus little for the guest app (shared menus last 7 days).
- **The Aiven free plan doesn't fit production:** 1 GB storage, 20 connections (about 14 usable) and no connection pooler, which serverless functions on Vercel can run out of; it may be powered off when idle; no SLA; one node. The free and $5 Developer plans also can't choose their region, so they can't guarantee EU or UK storage.
- **DigitalOcean** gives a fixed price, a chosen region, daily backups and PgBouncer connection pools. Alternatives considered: Neon (usage-based, Frankfurt and London, pauses when idle so the first query after a quiet spell is slower), Supabase Pro ($25, Frankfurt and London), Aiven Startup (from about $75).
- A single node isn't highly available: a node failure means some downtime while DigitalOcean replaces it. Add a standby node (more cost) if that becomes a problem.

Moving production, in order:
1. Create the cluster in LON1 (London). Restrict "Trusted sources" as far as Vercel allows; Vercel functions don't have fixed IP addresses on standard plans, so the connection relies on TLS and the strong generated password.
2. Create a database `roamenu` and a PgBouncer **connection pool** in **transaction** mode for it. The website connects through the pool (port 25061).
3. In `apps/website/src/services/database-client.ts`, set `prepare: false` for pooled connections: PgBouncer in transaction mode doesn't support postgres.js's prepared statements. Keep `sslmode=require`. Migrations (`npm run db:migrate`) need a direct connection (port 25060), not the pool, because they hold an advisory lock across statements.
4. Set the Vercel **function region** to `lhr1` (London), in `vercel.json` (`"regions"`) or Project Settings → Functions. Without it, functions run in Washington, D.C. (`iad1`), so every query would cross the Atlantic and personal data would be processed in the US.
5. Copy the data: put the site in a quiet moment (or turn off scanning with `MENU_SCAN_ENABLED=0`), `pg_dump` the Aiven production database, `pg_restore` it into DigitalOcean, run `npm run db:migrate` against it, then switch Production's `DATABASE_URL` in Vercel and redeploy. Check `/api/health`.
6. Update the privacy policy (`apps/website/src/app/legal-content.ts`, which names Aiven) and `docs/architecture.md`.
7. Keep the Aiven production database for a week as a fallback, then delete it.

## Decisions so far

- **London region for everything.** The database and every other resource we host or choose a region for run in London: DigitalOcean `LON1`, Vercel functions `lhr1`, and London (`eu-west-2` or the provider's London name) for anything added later, such as file storage, queues or caches. Data stays in the UK, which the EU recognises as giving adequate protection, so EU restaurants and guests are covered too. Services that don't offer a London region (the AI providers, Google and Apple sign-in, Resend, RevenueCat) are named in the privacy policy as processors; prefer their UK or EU data options where they exist.
- Roamenu is pre-launch or in internal testing, so API and saved-data changes may break older builds. Small compatibility steps are kept for testers.
- Shared links open in the browser with an "Open in app" button, and last 7 days.
- Only successful scans count toward quotas.
- The targets are iOS and Android. Expo web is a development convenience only.
- The Roamenu Biz app (then `apps/roamenu-biz`) gets configuration fixes only, until its own plan.
- The website moved into this repository (approved and done in Phase 5).

## Testing

See [development.md](development.md#checks).
