# Working on Roamenu

Instructions for AI coding agents (and a quick reference for people).

## Layout

- `apps/roamenu`: Expo app. Entry `index.ts` → `App.tsx` → `src/MenuScanner.tsx`, which wires hooks (`src/hooks/`) to components (`src/components/`). Pure logic lives in tested modules in `src/` (`menu-domain.ts`, `saved-scan.ts`, `locale.ts`, `auth-form.ts`, `api-errors.ts`).
- `apps/website`: Next.js App Router. API routes in `src/app/api/`, services in `src/services/`, database migrations in `src/db/migrations.ts`. Read `apps/website/AGENTS.md` before changing Next.js code: this Next.js version differs from older ones.
- `packages/contracts`: anything both the website and the apps rely on (API types, shared-menu validation, language lists, error codes). Change it, then update both sides.
- `packages/shared-utils`: app interface text (`src/app-text.ts`) and language options.

## Commands

Run from the repository root unless noted.

| Task | Command |
|---|---|
| Install | `npm install` |
| All checks | `npm run check` |
| App checks (in `apps/roamenu`) | `npm run type-check`, `npm run lint`, `npm run format:check`, `npm test` |
| Website checks (in `apps/website`) | `npx next typegen` (fresh checkout), `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build` |
| Database migrations | `cd apps/website && npm run db:migrate` (uses `DATABASE_URL`) |

## Conventions

- **Never touch real services from tests.** `apps/website/vitest.config.ts` blanks `DATABASE_URL` and the AI keys because direnv exports the real values. Postgres tests run only with `ROAMENU_TEST_DATABASE_URL` pointing at a throwaway database (see `docs/development.md`).
- **Do not run migrations or scripts against the configured database** without the owner's explicit approval; it may be shared.
- **API errors** are `{ code, error }` built with `apiError()`; add new codes to `packages/contracts/src/api.ts` and a translated message in `apps/roamenu/src/api-errors.ts`.
- **App text** goes in `packages/shared-utils/src/app-text.ts` in all 32 languages; a test fails if a language misses a key or a `{placeholder}`.
- **Database changes** are new numbered migrations; never edit an applied one.
- **Prices** are `priceMinor` (smallest currency unit). Read possibly-old data with `readPriceMinor()`.
- **Hosting region:** put the database and every other resource that has a region in London (DigitalOcean `LON1`, Vercel `lhr1`, `eu-west-2` elsewhere). See "London region for everything" in `docs/roadmap.md`.
- **Native folders** (`apps/roamenu/ios`, `android`) are committed and used by EAS builds: when changing `app.json`, make the matching native change too.
- Formatting: Prettier in the apps and packages (single quotes, width 120); the website keeps its own style (double quotes) and ESLint.
- Commit messages: a short summary line, then why.
- **Branches:** work on a feature branch (`feature/<topic>`), never directly on `main` or `preview`. Push the feature branch after committing so a pull request can be opened into `preview`; never push `main` or `preview`, or deploy, without being asked.
