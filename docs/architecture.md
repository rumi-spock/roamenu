# Architecture

```mermaid
flowchart LR
  subgraph Phone
    App["Roamenu app<br/>(Expo / React Native)"]
    OCR["On-device text recognition<br/>(ML Kit)"]
    Store[("Secure storage: sign-in token<br/>App storage: language, recent scan<br/>Documents folder: page photos")]
  end
  subgraph Vercel
    API["Website and API<br/>(Next.js, apps/website)"]
    Cron["Daily clean-up<br/>(Vercel Cron)"]
  end
  DB[("Postgres<br/>(Aiven)")]
  Gemini["Google Gemini"]
  OpenAI["OpenAI<br/>(optional)"]
  Google["Google sign-in"]
  Apple["Sign in with Apple"]
  Browser["Browser<br/>(shared-menu links)"]

  App -- "HTTPS + bearer token" --> API
  App --> OCR
  App --> Store
  App -- "sign-in" --> Google & Apple
  API -- "check tokens" --> Google & Apple
  API -- "menu photo" --> Gemini & OpenAI
  API --> DB
  Cron --> API
  Browser -- "/menu/:id" --> API
```

## The pieces

**Consumer app (`apps/roamenu`).**
- `src/MenuScanner.tsx` connects the hooks to the screens:
  - `useAuthSession`: sign-in;
  - `useScanSession`: the open menu, the recent scan, and shared links opened from outside the app;
  - `useShareLink`, `useSpeech` and `useUiText`.
- `menu-api.ts` is the only code that calls the API.
- Text recognition on the phone does two jobs before upload:
  - it warns about very large menus;
  - it finds where dishes are on the photo when the AI didn't say.
- The most recent scan is saved on the phone (`saved-scan.ts`, versioned) with its page photos.
- Interface text comes from `packages/shared-utils`; a downloaded pack can override known keys.

**Website and API (`apps/website`).**
- One Next.js project serves the API under `/api/*`, shared-menu pages (`/menu/:id`, with an "Open in app" button), restaurants' public menus (`/r/:id`, Roamenu Biz), and the privacy and terms pages.
- Services in `src/services/`:
  - `menu-scanner.ts` and `openai-menu-scanner.ts`: build the AI prompt and check the AI's response;
  - `rate-limit.ts`: quotas and rate limits;
  - `mobile-auth-token.ts`: signed sign-in tokens that can be revoked;
  - stores for profiles, password accounts and shared menus;
  - Roamenu Biz: `restaurant-store.ts` (restaurants, menus, drafts and published copies), `account-subscription.ts` (trial and access) and `guest-restaurant-cache.ts` (the public page's cache). The routes share their checks in `src/lib/restaurant-request.ts`. See [restaurants.md](restaurants.md).
- Without `DATABASE_URL` (local development only), the stores keep data in memory.

**Shared packages.**
- `packages/contracts`: the API's types and rules. Both sides import them, so they can't drift apart.
- `packages/shared-utils`: app-only text and language options.

## Main flows

**Sign-in.**
1. The app signs in with email and password, Google (access token) or Apple (identity token plus a nonce the server checks).
2. The API returns a signed token valid for 30 days. The app keeps it in the phone's secure storage and sends it as `Authorization: Bearer …`.
3. Deleting the account revokes every token issued before that moment.

**Scanning.**
1. The app shrinks the photo to at most 2,400 px and uploads it to `POST /api/menu-scan` with the target language.
2. The API checks the sign-in and the image, then reserves a scan from the user's daily quota and the global one.
3. It sends the image to Gemini or OpenAI (alternating when both are set up) with a strict JSON schema, then checks and cleans the result. A fallback to the other provider exists (`menu-scan-fallback.ts`) but is switched off for now (`MENU_SCAN_PROVIDER_FALLBACK_ENABLED`). Logs record the provider, whether a fallback happened, and the prompt version (`menuPromptVersion`).
4. A failed scan gives the quota back.
5. Each extra page is merged into the open menu on the phone, which removes duplicate dishes (`mergeScanPage`).

**Sharing.**
1. The first tap on Copy, WhatsApp or QR uploads the menu (without photos) to `POST /api/menu-shares`.
2. The link `https://<site>/menu/<id>` shows the menu in the browser, so recipients don't need the app, with an "Open in Roamenu" button for those who have it.
3. Shares last 7 days; the daily clean-up deletes expired ones.

**Database.**
- The tables are created and changed only by numbered migrations (`src/db/migrations.ts`, `npm run db:migrate`).
- `GET /api/health` reports pending migrations.

## Data kept

| Where | What | How long |
|---|---|---|
| Postgres | Profiles (name, food preferences), password accounts (scrypt hashes), shared menus, rate-limit counters, revoked-token markers | Until account deletion; shares 7 days; counters about 1 day |
| Phone | Sign-in token, language, the most recent scan and its page photos, downloaded text packs | Until sign-out, a language change that clears the menu, or uninstall |
| AI providers | The menu photo, for the scan only | Per the provider's API terms |

Menu photos are never stored on the server.
