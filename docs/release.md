# Release

The website and the app are released together. From Phase 2 onwards, Apple sign-in needs a nonce that older app builds don't send.

The order matters: deploy the website (which migrates its database), check it, then build and release the app.

## One-time: point Vercel at this repository

Until Phase 5, Vercel deployed the separate `roamenu-website` repository. The website now lives in `apps/website` here. In the Vercel project:

1. **Settings → Git:**
   - Disconnect `roamenu-website`.
   - Connect this repository (`rumi-spock/roamenu`).
   - Keep `main` as the production branch.
2. **Settings → Build and Deployment:**
   - Set **Root Directory** to `apps/website`.
   - Leave "Include files outside the root directory" on; the build needs `packages/`.
   - Keep the Next.js framework preset and the default install and build commands.
   - Vercel installs from the repository root, because of the workspaces.
3. The environment variables, domains and cron job stay with the project. The cron job comes from `apps/website/vercel.json`.
4. Deploy a preview first, and check that `/api/health` responds.
5. Archive the old `roamenu-website` repository once production deploys from here.

## Website

- [ ] **Production environment in Vercel** (see [environment.md](environment.md)):
  - `AUTH_SECRET` is a unique random value of at least 32 characters.
  - `DATABASE_URL` points at a database used only by Roamenu production. Preview shares one with local development (`roamenu_local`), so never point Production at it, and expect test data there.
  - `CRON_SECRET` is set.
  - `MENU_SHARE_TTL_HOURS` is removed if it was set for testing, so the 7-day default applies.
  - `MENU_SCAN_DAILY_GLOBAL_REQUESTS` suits the AI budget.
  - `CORS_ALLOWED_ORIGINS` is set only if a browser client needs the API.
- [ ] **Database migrations run on every deployment.** Vercel runs the website's `vercel-build` script, which runs `npm run db:migrate` against that environment's `DATABASE_URL` and then builds. If a migration fails, the build fails and the previous deployment stays live; the build log says why. A preview without `DATABASE_URL` skips migrations; production without it fails.
  - The Vercel project's **Build Command** must be left at its default (Settings → Build and Deployment), or `vercel-build` is not used. Node.js must be 22 or newer, since the migration script loads TypeScript directly.
  - Migrations run before the new code goes live, so the old deployment briefly runs against the new schema: keep migrations additive (new tables and columns), and remove old ones in a later release.
  - To migrate by hand (for example a database outside Vercel): `cd apps/website && DATABASE_URL='<url>' npm run db:migrate`. It is safe to run more than once.
- [ ] **Deploy** by merging to `main`.
- [ ] **Check health:** `GET /api/health` returns `{"ok":true,"problems":[]}`. Otherwise `problems` names what to fix: `auth_secret`, `database_url`, `database_unreachable` or `migrations_pending`.
- [ ] **Check the cron job:** Vercel → the project → Settings → Cron Jobs lists `/api/cron/cleanup` (daily at 03:00 UTC). After its first run, the logs show `cleanup_completed`.
- [ ] **Set up an alert** on the log event `menu_scan_daily_global_limit_reached`.

## App

- [ ] Every check passes (`npm run check`), and the app has been tested on a phone against the deployed website.
- [ ] Build with EAS from `apps/roamenu`:
  ```sh
  eas build --profile production --platform all
  eas submit --profile production --platform ios   # and android
  ```
  - `eas.json` holds each profile's `EXPO_PUBLIC_*` values.
  - The build version number increases automatically (`appVersionSource: remote`).
  - Raise `version` in `app.json` for each store release.
- [ ] Builds use the committed `ios/` and `android/` folders. A change in `app.json` needs the matching native change; there is no prebuild step.
- [ ] Testers must install the new build. Builds from before Phase 1 lack secure storage, and builds from before Phase 2 can't use Apple sign-in.

## Roamenu Biz app

- Not released yet.
- Run `eas init` in `apps/roamenu-biz` once. It creates the project in your Expo account and adds the project ID to `app.json`.
