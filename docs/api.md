# API

The website serves the API under `/api`. Production is `https://roamenu.vercel.app`; locally it is `http://localhost:3001`. Request and response types live in `packages/contracts`.

## Conventions

- **Sign-in.** Routes marked 🔒 need `Authorization: Bearer <token>`. Tokens come from the sign-in routes, last 30 days, and stop working when the account is deleted.
- **Errors** are JSON `{ "code": "...", "error": "..." }`. `code` is stable and the app translates it; `error` is an English fallback for logs. Some errors add fields, such as `limit` on `scan_limit_reached`.
- **Browsers.** The native apps need no CORS. Browser origins must be listed in `CORS_ALLOWED_ORIGINS`. Every route answers `OPTIONS`.
- **Prices** are `priceMinor`: the smallest currency unit (cents, pence), or whole units for currencies without decimals (yen, won). When the currency is unknown, it is 100 units per whole unit. Requests may still use the old name `priceInPence`.

## Sign-in

All sign-in routes return `{ token, accessToken, profile }`. `accessToken` is the same value as `token`, kept for older builds.

| Route | Body | Notes |
|---|---|---|
| `POST /api/mobile-auth/password/register` | `{ email, password, displayName }` | Returns `201`. Password at least 12 characters; name 2–80 characters. Errors: `invalid_email`, `invalid_password`, `invalid_display_name`, `account_exists` |
| `POST /api/mobile-auth/password/login` | `{ email, password }` | `invalid_credentials` for a wrong email or password (never says which) |
| `POST /api/mobile-auth/google` | `{ accessToken }` | Google access token; its audience must be one of the configured Google client IDs |
| `POST /api/mobile-auth/apple` | `{ identityToken, nonce, displayName? }` | `nonce` is the raw value; the identity token must contain its SHA-256 |
| `POST /api/mobile-auth/mock` | `{ displayName }` | Development only (`ROAMENU_MOCK_AUTH=1`); otherwise `404` |

Rejected Google or Apple tokens return `provider_rejected`.

## Profile 🔒

| Route | Body | Response |
|---|---|---|
| `GET /api/profile` | | `{ profile }`: `{ userId, displayName, foodPreferences: [{ id, label }] }`, or `null` |
| `PUT /api/profile` | `{ displayName, foodPreferences }` | `{ profile }`. Invalid name: `invalid_display_name` |
| `DELETE /api/profile` | | `{ success: true }`. Deletes the profile, password login and share links, and revokes existing tokens |

## Menu scanning 🔒

`POST /api/menu-scan`
- **Headers:** `X-Client: mobile` is required, otherwise `mobile_app_required`.
- **Body:** `multipart/form-data` with these fields:
  - `menu`: the photo, as JPEG, PNG or WebP;
  - `language`: the language to translate into. Any language the app offers (`packages/contracts/src/languages.ts`) works; anything else scans into English.
- **Providers:** when Gemini and OpenAI are both configured, scans alternate between them. A failed scan is not retried with the other provider unless `MENU_SCAN_PROVIDER_FALLBACK_ENABLED=1`; then the other is tried with the time that is left (at least 20 seconds), so the request still finishes within 300 seconds.
- **Response:** `{ sourceLanguage, currency, currencyEvidence, sections, items }`.
  - Each item: `{ id, number, priceMinor, originalName, translatedName, pronunciation, description, allergens, tags, section, bounds, isSetMenu?, hasPhoto? }`.
  - `tags` lists what the dish contains, as codes from `dietaryTags` in `packages/contracts/src/dietary.ts`: the 14 EU allergens, plus `meat`, `pork`, `beef`, `poultry` and `alcohol`. The AI picks them; the apps match food preferences against them. Data from before December 2026 has no `tags`.
  - `allergens` are names for the tags in the scan language, written by the server, for older app builds and the shared-menu page. Apps that know `tags` show the tags in their own language instead.
  - `isSetMenu: true` marks a set menu (one price for several courses). It comes before its dishes, which have `priceMinor: null` unless the menu prints a supplement. The field is left out for ordinary dishes, and data from before December 2026 doesn't have it.
  - `bounds` is the dish's position on the photo, as fractions of its width and height, or `null`.
  - `currency` is only set when the menu visibly shows it; `currencyEvidence` is the symbol or code that proves it.

| Error | Status | When |
|---|---|---|
| `scanning_disabled` | 503 | `MENU_SCAN_ENABLED=0` |
| `invalid_image` | 400 | Missing, wrong type, or content doesn't match the type |
| `image_too_large` | 413 | Over the upload limit (4 MB by default) |
| `scan_limit_reached` | 429 | The user's daily successful-scan limit; includes `limit` |
| `rate_limited` | 429 | Too many attempts in a day (3 × the scan limit) |
| `daily_capacity_reached` | 503 | The daily limit across all users |
| `service_unavailable` | 503 | No AI provider configured |
| `menu_too_large` | 422 | The AI ran out of output space; scan fewer pages at once |
| `scan_failed` | 502 | The AI provider failed or returned something unusable |
| `scan_timed_out` | 504 | The AI provider did not finish in time; scan fewer dishes at once |

Failed scans don't count towards the user's limit.

## Shared menus

| Route | Notes |
|---|---|
| `POST /api/menu-shares` 🔒 | Body: `{ sourceLanguage, currency, sections, items }` (items without `bounds`). Returns `201 { shareId }`. At most 512 KB (`menu_too_large`). Over 500 items, or otherwise invalid: `invalid_menu`. 50 per user per day (`rate_limited`) |
| `GET /api/menu-shares/:shareId` | `{ menu }`, or `not_found` once expired (7 days) |
| `GET /menu/:shareId` | The web page for a shared link: the whole menu, grouped by heading, with prices in the viewer's locale and an "Open in Roamenu" button. Expired or unknown links show a friendly page with status `404`. Never indexed by search engines |

## Other routes

| Route | Notes |
|---|---|
| `GET /api/health` | `{ ok, problems }`. `problems` can include `auth_secret`, `database_url`, `database_unreachable` and `migrations_pending`. Returns `503` when any are present |
| `GET /api/mobile/translations/:language` | Text packs for older app builds (see `apps/website/src/services/mobile-page-translation-packs.ts`) |
| `GET /api/cron/cleanup` | Called daily by Vercel Cron with `Authorization: Bearer <CRON_SECRET>`; deletes expired shares, old rate-limit records and token revocations |

## Error codes

Defined in `packages/contracts/src/api.ts`. The app's translations live in `apps/roamenu/src/api-errors.ts`.

| Code | Meaning |
|---|---|
| `invalid_request` | The body is missing or malformed |
| `authentication_required` | No valid sign-in token |
| `invalid_credentials` | Wrong email or password |
| `provider_rejected` | Google or Apple rejected the token |
| `account_exists` | Email already registered |
| `invalid_email`, `invalid_password`, `invalid_display_name` | A form field failed validation |
| `rate_limited` | Too many requests; try later |
| `scan_limit_reached` | The user's daily scan limit |
| `daily_capacity_reached` | The service-wide daily scan limit |
| `scanning_disabled` | Scanning switched off |
| `mobile_app_required` | Scanning called without `X-Client: mobile` |
| `invalid_image`, `image_too_large` | Upload problems |
| `menu_too_large` | Too large to scan in one go, or to share |
| `invalid_menu` | A shared menu failed validation |
| `invalid_language` | A malformed language code |
| `not_found` | Unknown or expired share, or a disabled route |
| `service_unavailable` | Not configured (for example, no AI provider) |
| `scan_failed` | The AI provider failed |
| `scan_timed_out` | The AI provider did not finish in time, usually a very long menu |
| `server_error` | Anything unexpected; details are in the logs |

## Rate limits

| What | Limit |
|---|---|
| Successful scans | 15 per user per day (`MENU_SCAN_DAILY_USER_REQUESTS`); 2,000 per day across all users (`MENU_SCAN_DAILY_GLOBAL_REQUESTS`) |
| Scan attempts | 3 × the user's scan limit per day, including failures |
| Sign-ups | 30 per hour per network |
| Email sign-ins | 50 per 15 minutes per network, and 10 per 15 minutes per email address |
| Google and Apple sign-ins | 60 per 15 minutes per network |
| Share links | 50 per user per day |

Scans have no per-network limit, because diners on restaurant, hotel or mobile networks share public IP addresses. Network limits use the client IP address, which is hashed before it is stored.
