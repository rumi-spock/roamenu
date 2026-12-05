# Environment settings

Where to set them:
- **Local development:** `.env.local` in each app folder. The templates are `.env.example`, and git ignores `.env*` files apart from the templates.
- **Secrets shared between projects:** `~/.config/roamenu/secrets.env`, loaded by direnv through each `.envrc`. Run `direnv allow` once per folder.
- **Website on Vercel:** the project's Environment Variables, set separately for Production and Preview.
- **App builds:** `apps/roamenu/eas.json` (per build profile). Variables starting with `EXPO_PUBLIC_` are built into the app, so they must never hold secrets.

## Website (`apps/website`)

✱ means required in production. The website refuses to start properly without these, and `/api/health` reports them.

| Variable | Local | Production | Purpose |
|---|---|---|---|
| `AUTH_SECRET` ✱ | any value | unique random, at least 32 characters (`openssl rand -base64 48`) | Signs sign-in tokens. Changing it signs everyone out |
| `DATABASE_URL` ✱ (or `POSTGRES_URL`) | optional: data is kept in memory without it | Roamenu's own Postgres database | Storage. Vercel deployments migrate it before each build (`vercel-build`); elsewhere run `npm run db:migrate` after setting it |
| `CRON_SECRET` | optional | random (`openssl rand -base64 32`) | Authorises the daily clean-up |
| `ROAMENU_ENVIRONMENT` | `development` | `production` (Vercel production also counts as production) | Turns on the production checks |
| `GEMINI_ENABLED`, `GEMINI_API_KEY`, `GEMINI_MODEL` | key needed for real scans | set | Main AI provider; model defaults to `gemini-3.5-flash-lite` |
| `OPENAI_ENABLED`, `OPENAI_API_KEY`, `OPENAI_MODEL` | optional | optional | Second AI provider; model defaults to `gpt-5.6-luna`. When both are on, requests alternate |
| `GEMINI_MENU_SCAN_TIMEOUT_MS`, `OPENAI_SCAN_TIMEOUT_MS`, `OPENAI_IMAGE_DETAIL` | optional | optional | Timeouts (defaults 120 s and 180 s) and OpenAI image detail (`low` or `high`). A fallback to the other provider gets only the time left |
| `MENU_SCAN_PROVIDER_FALLBACK_ENABLED` | `0` | `0` for now | `1` retries a failed scan with the other configured provider. Off until the backup provider and its prompt are decided |
| `MENU_SCAN_ENABLED` | `1` | `1` | Set to `0` to switch scanning off immediately |
| `MENU_SCAN_DAILY_USER_REQUESTS` | 15 | 15 | Successful scans per user per day |
| `MENU_SCAN_DAILY_GLOBAL_REQUESTS` | 2000 | to suit the budget | Successful scans per day across all users |
| `MENU_SCAN_MAX_UPLOAD_BYTES` | 4194304 | at most 4 MB | Vercel rejects bodies over 4.5 MB. Also limits Roamenu Biz PDF uploads; the app checks 4 MB before uploading (`apps/roamenu-biz/src/pdf.ts`) |
| `MENU_SCAN_MAX_OUTPUT_TOKENS` | 8192 | 8192 | AI output budget per scan |
| `MENU_SCAN_IMAGE_BOUNDS_ENABLED` | `1` | `1` | Ask the AI for dish positions (the app's "On image" view); `0` saves output tokens |
| `MENU_SHARE_TTL_HOURS` | 168 | 168 | How long share links last |
| `GOOGLE_WEB_CLIENT_ID`, `GOOGLE_IOS_CLIENT_ID`, `GOOGLE_ANDROID_CLIENT_ID` | as in the app | same | Google tokens must be issued to one of these |
| `APPLE_CLIENT_ID` | optional | optional | App IDs whose Apple tokens are accepted, separated by commas; defaults to `com.roamenu.app,com.roamenu.biz`. If set, it must list both apps |
| `GOOGLE_WEB_CLIENT_SECRET` | optional (Google sign-in on the owner pages is off without it) | the secret of the `GOOGLE_WEB_CLIENT_ID` client | Website sign-in with Google. The client must list `https://<site>/api/web-auth/google/callback` (and each preview address you use) as an authorised redirect URI |
| `APPLE_WEB_SERVICES_ID` | not usable on localhost (Apple needs HTTPS and a registered domain) | the Services ID for the website, e.g. `com.roamenu.web` | Website sign-in with Apple. Configure the Services ID with the site's domain and `https://<site>/api/web-auth/apple/callback` as return URL, in the same Apple team as the apps so accounts match |
| `NEXT_PUBLIC_ROAMENU_APP_SCHEME` | `roamenu` | `roamenu` | Deep-link scheme used by the "Open in app" button |
| `NEXT_PUBLIC_IOS_APP_STORE_URL`, `NEXT_PUBLIC_ANDROID_PLAY_STORE_URL` | empty | the store pages, once published | Install links on shared-menu pages |
| `CORS_ALLOWED_ORIGINS` | e.g. `http://localhost:8081` for Expo web | usually empty | Browser origins allowed to call the API |
| `ROAMENU_MOCK_AUTH` | `1` if wanted | never | Enables `/api/mobile-auth/mock`, the owner pages' mock sign-in (`/api/web-auth/mock`) and `/api/account/subscription/mock` (test plans for Roamenu Biz). All are refused when `NODE_ENV` is `production`, whatever this says |
| `REVENUECAT_SECRET_API_KEY` | optional | RevenueCat secret API key (Project settings > API keys) | Roamenu Biz: the server reads subscriptions from RevenueCat. Without it, the webhook answers `503` (RevenueCat retries) and purchases aren't recorded |
| `REVENUECAT_WEBHOOK_AUTH` | optional | random (`openssl rand -base64 32`), also entered in RevenueCat's webhook settings as the authorization header | Authorises `POST /api/webhooks/revenuecat` |
| `REVENUECAT_ALLOW_SANDBOX` | ignored (sandbox always counts) | `1` while a version is in App Review or tested through TestFlight against production, otherwise `0` | Whether sandbox purchases count in production |
| `RESEND_API_KEY` | optional: without it, emails are printed in the website's console | Resend API key (resend.com > API Keys, "Sending access") | Sends password reset and email confirmation emails. Without it (or `EMAIL_FROM`), production answers `email_unavailable` |
| `EMAIL_FROM` | optional | e.g. `Roamenu <no-reply@roamenu.com>`; the domain must be verified in Resend | Sender of the reset emails |
| `ROAMENU_SITE_URL` | not needed (uses the request's address) | optional | Address used in email links and in the Google and Apple callback addresses, and accepted as the owner pages' own origin. On Vercel it defaults to the production domain (`VERCEL_PROJECT_PRODUCTION_URL`) or the branch address on previews (`VERCEL_BRANCH_URL`); never the request's Host header |
| `ROAMENU_DEBUG` | `1` if wanted | ignored | Extra debug logging |

Vercel sets `VERCEL_ENV` itself.

## Consumer app (`apps/roamenu`)

| Variable | Local | Builds (`eas.json`) | Purpose |
|---|---|---|---|
| `EXPO_PUBLIC_API_URL` | `http://<your computer's address>:3001` | `https://roamenu.vercel.app` | The API. The app shows a setup screen when it is missing |
| `EXPO_PUBLIC_PUBLIC_SITE_URL` | same as the API, or production | `https://roamenu.vercel.app` | Base of share links |
| `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, `_ANDROID_CLIENT_ID`, `_WEB_CLIENT_ID` | as in `eas.json` | set | Google sign-in |
| `EXPO_PUBLIC_MOCK_AUTH`, `EXPO_PUBLIC_MOCK_USER_NAME` | `1` to show "Continue as local user" | `0` | Development sign-in (needs `ROAMENU_MOCK_AUTH=1` on the website) |

In development, Expo reads `.env.development.local` before `.env.local`. Release builds read `.env.production.local`.

## Roamenu Biz app (`apps/roamenu-biz`)

Roamenu Biz. Copy `.env.example` to `.env.local` for development; builds take their values from `eas.json`.

| Variable | Local | Builds (`eas.json`) | Purpose |
|---|---|---|---|
| `EXPO_PUBLIC_API_URL` | `http://<your computer's address>:3001` | `https://roamenu.vercel.app` | The API. The app shows a setup message when it is missing |
| `EXPO_PUBLIC_PUBLIC_SITE_URL` | same as the API, or production | `https://roamenu.com` (the default in `src/config.ts` when unset) | Where guests open menus; QR codes point here, and printed codes last, so keep it on the real domain |
| `EXPO_PUBLIC_MOCK_AUTH`, `EXPO_PUBLIC_MOCK_USER_NAME` | `1` to show "Sign in as a test user" and test plans | not set | Development builds only; needs `ROAMENU_MOCK_AUTH=1` on the website |
| `EXPO_PUBLIC_REVENUECAT_IOS_KEY`, `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` | optional (a RevenueCat Test Store key works in development builds) | the public app-specific SDK keys from RevenueCat | Store subscriptions. Without them the subscription screen says subscriptions aren't available. Never ship a Test Store key: release builds stop on purpose when they find one |
