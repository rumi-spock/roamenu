# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

The project's agent instructions (layout, commands, conventions) live in AGENTS.md and apply in full:

@AGENTS.md

Before changing Next.js code, also read `apps/website/AGENTS.md` and the matching guide in `apps/website/node_modules/next/dist/docs/`: this Next.js version differs from older ones.

## Running a single test

Both apps use Vitest (`vitest run`); tests live in each app's `tests/` folder, not next to the source.

```sh
cd apps/roamenu && npx vitest run tests/menu-domain.test.ts        # one file
cd apps/website && npx vitest run tests/rate-limit.test.ts -t "name" # one test by name
```

`apps/website/tests/postgres.integration.test.ts` is skipped unless `ROAMENU_TEST_DATABASE_URL` is set; `docs/development.md` shows how to start a throwaway embedded Postgres for it. `npm run type-check` in the website runs `next typegen` first; after removing a route, delete `apps/website/.next/dev/types`.

## How the parts fit together

- **Shared packages have no build step.** `@roamenu/contracts` and `@roamenu/shared-utils` export their `src/*.ts` directly, and both the Expo app and Next.js compile them. A change there is live on both sides at once, so check both (`npm run check` from the root).
- **API changes start in `packages/contracts`**, then the website route/service, then `apps/roamenu/src/menu-api.ts`, which is the only app code that calls the API.
- **App wiring:** `MenuScanner.tsx` composes hooks (`useAuthSession`, `useScanSession`, `useShareLink`, `useSpeech`, `useUiText`) and passes state to presentational components. Keep logic in the pure, tested modules (`menu-domain.ts`, `saved-scan.ts`, …) rather than in hooks or components. `saved-scan.ts` is versioned: changing the stored shape needs a migration path for older saved scans.
- **Scan flow:** the app shrinks the photo, runs on-device OCR (ML Kit) to warn about huge menus and locate dishes, then `POST /api/menu-scan`. The route checks auth, reserves quota (`rate-limit.ts`, given back on failure), and calls Gemini or OpenAI (alternating when both keys exist) with a strict JSON schema; `menu-scanner.ts` / `openai-menu-scanner.ts` build the prompt and validate the output. Bump `menuPromptVersion` when changing the prompt. Provider fallback (`menu-scan-fallback.ts`) exists but is off by default (`MENU_SCAN_PROVIDER_FALLBACK_ENABLED`). Extra pages merge on the phone via `mergeScanPage`.
- **Stores fall back to memory** when `DATABASE_URL` is unset (local development and tests), so most work needs no database.
- **Auth:** the API issues its own signed 30-day bearer token (`mobile-auth-token.ts`) after email/password, Google or Apple sign-in; account deletion revokes all earlier tokens.
- **Sharing:** `POST /api/menu-shares` stores a photo-less menu for 7 days; `/menu/:id` renders it in the browser; a Vercel cron route cleans up expired shares.
- **Right-to-left:** new styles use start/end, not left/right. RTL languages are listed in `isRtlLanguage` (app) and `textDirection` (website).
- **Owner pages on the website** (`apps/website/src/app/owner`) do what Roamenu Biz does in a browser, through the same API routes, signed in with an HttpOnly session cookie instead of a bearer token. Cookie requests must carry `X-Roamenu-Client: web` (CSRF); every page has a nonce CSP (`src/proxy.ts`). Their text is the Biz text in `packages/shared-utils/src/biz-text`. See `docs/web-owner-pages.md`.
- `apps/roamenu-biz` is **Roamenu Biz**, the restaurant owners' app (plan and status in `docs/restaurants.md`). It has no committed native folders: `app.config.ts` makes the release app only when `APP_VARIANT=release` (EAS `preview` and `production`), and the `Roamenu Biz Dev` app otherwise. Its interface text is in `packages/shared-utils/src/biz-text/<code>.ts` (shared with the website's owner pages), one file per app language (English is the base; add new strings to every file). Pure logic is tested in its `tests/` folder.

## Adding a language

It touches many files (contracts language lists, `translations.ts`, `app-text.ts`, `api-errors.ts`, `locale.ts`, website legal titles, and the iOS/Android locale lists in native code and `app.json`). Follow the checklist under "Notes" in `docs/development.md`.

## Promo videos and adverts

Every advert or promo video is made in two versions: English and Spanish. The Spanish version uses screens captured with the app set to Español (Spanish interface and Spanish dish translations), not the English screens with translated captions.

When asked to make an advert or promo video, start from `docs/promo-videos.md`: pick from its ideas, follow its rules, and never reuse a menu listed there. After each video, update that file (videos made, menus used, idea status). If a new menu photo is needed, ask the owner, use one whose licence allows reuse in adverts, or create a menu for a made-up restaurant.

## Further docs

`docs/architecture.md`, `docs/api.md` (routes, error codes, limits), `docs/environment.md` (every setting), `docs/release.md`, `docs/roadmap.md`, `docs/bugs.md` (open bugs, with steps to reproduce).
