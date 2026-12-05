# API

The website serves the API under `/api`. Production is `https://roamenu.vercel.app`; locally it is `http://localhost:3001`. Request and response types live in `packages/contracts`.

## Conventions

- **Sign-in.** Routes marked 🔒 need `Authorization: Bearer <token>`. Tokens come from the sign-in routes, last 30 days, and stop working when the account is deleted.
- **Website owner pages.** The restaurant routes and `/api/account/email-verification` also accept the website's sign-in cookie instead of a bearer token, but only on requests from the website's own pages: they must send `X-Roamenu-Client: web`, and `Origin` and `Sec-Fetch-Site` (when the browser sends them) must name this site. Otherwise the answer is `403 forbidden`. A request with an `Authorization` header is judged by that header alone. See [web-owner-pages.md](web-owner-pages.md).
- **Caching.** API answers are sent with `Cache-Control: no-store` unless a route says otherwise.
- **Errors** are JSON `{ "code": "...", "error": "..." }`. `code` is stable and the app translates it; `error` is an English fallback for logs. Some errors add fields, such as `limit` on `scan_limit_reached`.
- **Browsers.** The native apps need no CORS. Browser origins must be listed in `CORS_ALLOWED_ORIGINS`. Every route answers `OPTIONS`.
- **Prices** are `priceMinor`: the smallest currency unit (cents, pence), or whole units for currencies without decimals (yen, won). When the currency is unknown, it is 100 units per whole unit. Requests may still use the old name `priceInPence`.

## Sign-in

All sign-in routes return `{ token, accessToken, profile }`. `accessToken` is the same value as `token`, kept for older builds.

| Route | Body | Notes |
|---|---|---|
| `POST /api/mobile-auth/password/register` | `{ email, password, displayName }` | Returns `201`. Password at least 12 characters; name 2–80 characters. Errors: `invalid_email`, `invalid_password`, `invalid_display_name`, `account_exists` |
| `POST /api/mobile-auth/password/login` | `{ email, password }` | `invalid_credentials` for a wrong email or password (never says which) |
| `POST /api/mobile-auth/password/reset-request` | `{ email, language? }` | Emails a reset link in `language` (an app language; default English). Returns `{ ok: true }` whether or not the email has an account, and sends nothing if it hasn't. 3 per address and 20 per network an hour (`rate_limited`). `email_unavailable` when email isn't configured in production |
| `POST /api/mobile-auth/password/reset` | `{ token, password }` | Used by the `/reset-password` page that the email links to (`/reset-password?lang=xx#token=…`). Sets the new password and signs the account out everywhere. Links work once, for 1 hour, and only the newest one works. Errors: `invalid_reset_link`, `invalid_password` |
| `POST /api/mobile-auth/google` | `{ accessToken }` | Google access token; its audience must be one of the configured Google client IDs |
| `POST /api/mobile-auth/apple` | `{ identityToken, nonce, displayName? }` | `nonce` is the raw value; the identity token must contain its SHA-256 |
| `POST /api/mobile-auth/mock` | `{ displayName }` | Development only (`ROAMENU_MOCK_AUTH=1`); otherwise `404` |

Rejected Google or Apple tokens return `provider_rejected`.

## Website sign-in (owner pages)

Used only by the website's owner pages ([web-owner-pages.md](web-owner-pages.md)). They sign in to the same accounts as the apps and answer with the session cookie instead of a token. The JSON routes need the web request headers described under Conventions (`403 forbidden` otherwise), and the password routes are checked by Vercel BotID (`403 bot_detected`).

| Route | Body | Notes |
|---|---|---|
| `POST /api/web-auth/password/login` | `{ email, password }` | `{ profile }` and the cookie. Shares its attempt limits with the apps' sign-in. `invalid_credentials` for a wrong email or password |
| `POST /api/web-auth/password/register` | `{ email, password, displayName }` | `201 { profile }` and the cookie. Errors as for the apps' sign-up |
| `POST /api/web-auth/password/reset-request` | `{ email, language? }` | As `POST /api/mobile-auth/password/reset-request` |
| `GET /api/web-auth/google/start` | | Redirects to Google with a new state, nonce and PKCE challenge (kept in a 10-minute HttpOnly cookie) |
| `GET /api/web-auth/google/callback` | `?code&state` | Signs in `google-<sub>`, the same account as the apps, and redirects to `/owner`; problems redirect to `/owner/sign-in?error=…` (`provider_rejected`, `provider_unavailable`, `cancelled`, `rate_limited`) |
| `GET /api/web-auth/apple/start` | | Redirects to Apple (`form_post`), with the SHA-256 of a new nonce |
| `POST /api/web-auth/apple/callback` | Apple's form: `state`, `id_token`, `user?` | Signs in `apple-<sub>` and redirects as for Google |
| `POST /api/web-auth/mock` | `{ displayName }` | Development only (`ROAMENU_MOCK_AUTH=1`); otherwise `404`. The same `mock-…` users as the apps |
| `POST /api/web-auth/sign-out` | | Ends this browser's session |
| `POST /api/web-auth/sign-out-everywhere` | | Ends every sign-in of the account: all browsers and the apps' tokens |

## Email confirmation

Password accounts confirm their email before they can add a restaurant. Google, Apple and mock accounts don't need to.

| Route | Body | Notes |
|---|---|---|
| `GET /api/account/email-verification` 🔒 | | `{ verified }` |
| `POST /api/account/email-verification` 🔒 | `{ language? }` | Emails a confirmation link in `language`: `{ verified: false, sent: true }`, or `{ verified: true }` when there is nothing to confirm. 5 per account an hour (`rate_limited`); `email_unavailable` when email isn't configured in production |
| `POST /api/account/email-verification/confirm` | `{ token }` | Used by the `/verify-email` page that the email links to (`/verify-email?lang=xx#token=…`). Links work once, for 24 hours, and only the newest one works. A password reset also confirms the email. Error: `invalid_verification_link` |

## Profile 🔒

| Route | Body | Response |
|---|---|---|
| `GET /api/profile` | | `{ profile }`: `{ userId, displayName, foodPreferences: [{ id, label }] }`, or `null` |
| `PUT /api/profile` | `{ displayName, foodPreferences }` | `{ profile }`. Invalid name: `invalid_display_name` |
| `DELETE /api/profile` | | `{ success: true }`. Deletes the profile, password login, share links and Roamenu Biz subscription record, and revokes existing tokens. While the account owns a restaurant: `409 owns_restaurants` with `restaurants` (the count); delete the restaurants first |

## Menu scanning 🔒

`POST /api/menu-scan`
- **Headers:** `X-Client: mobile` is required, otherwise `mobile_app_required`.
- **Body:** `multipart/form-data` with these fields:
  - `menu`: the photo, as JPEG, PNG or WebP;
  - `language`: the language to translate into. Any language the app offers (`packages/contracts/src/languages.ts`) works; anything else scans into English.
- **Providers:** when Gemini and OpenAI are both configured, scans alternate between them. A failed scan is not retried with the other provider unless `MENU_SCAN_PROVIDER_FALLBACK_ENABLED=1`; then the other is tried with the time that is left (at least 20 seconds), so the request still finishes within 300 seconds.
- **Response:** `{ sourceLanguage, currency, currencyEvidence, sections, items }`.
  - Each item: `{ id, number, priceMinor, originalName, translatedName, pronunciation, description, allergens, tags, section, bounds, isSetMenu?, hasPhoto?, photoQuery? }`.
  - `tags` lists what the dish contains, as codes from `dietaryTags` in `packages/contracts/src/dietary.ts`: the 14 EU allergens, plus `meat`, `pork`, `beef`, `poultry` and `alcohol`. The AI picks them; the apps match food preferences against them. Data from before December 2026 has no `tags`.
  - `allergens` are names for the tags in the scan language, written by the server, for older app builds and the shared-menu page. Apps that know `tags` show the tags in their own language instead.
  - `isSetMenu: true` marks a set menu (one price for several courses). It comes before its dishes, which have `priceMinor: null` unless the menu prints a supplement. The field is left out for ordinary dishes, and data from before December 2026 doesn't have it.
  - `sections` are the menu's headings in the scan language. When the AI leaves headings in a script the scan language doesn't use (for example 热菜篇 on an English scan), the server translates just those in one small text request to the same provider; if that fails, the headings stay as scanned (`menu-heading-repair.ts`).
  - `photoQuery` is a short image-search phrase for the dish (for example `pizza diavola salame`), used by the photo button and link instead of the bare name. Without it (data from before December 2026), they search for the name plus its section heading (`dishPhotoQuery` in `packages/contracts`).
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
| `GET /r/:restaurantId` | A restaurant's public menu (Roamenu Biz), opened from its QR code; `/r/:restaurantId/:slug` is the readable form. `?lang=` and `?menu=` pick the language and menu. Unknown restaurants, and those whose subscription ended over 30 days ago, show "Menu not available" with status `404`. Indexed by search engines. See [restaurants.md](restaurants.md#guest-page) |

## Restaurants (Roamenu Biz) 🔒

Used by the Roamenu Biz owner app; see [restaurants.md](restaurants.md). Types are in `packages/contracts/src/restaurant.ts`. A restaurant of another account answers `404 not_found`, as if it didn't exist.

Routes marked ✎ change something, so they need a trial or subscription (`402 subscription_required`, with the account's `access`) and count toward the change limit. Each change is recorded in the restaurant's change log (who, from the app or the website, the method and path, and when), kept for 180 days. Reading and deleting a restaurant work without a subscription.

| Route | Body | Response |
|---|---|---|
| `GET /api/restaurants` | | `{ restaurants, access, emailVerified }`. `emailVerified` is false for a password account that hasn't confirmed its email |
| `POST /api/restaurants` ✎ | `{ name, sourceLanguage, currency?, guestLanguages?, interfaceLanguage? }` | `201 { restaurant, access }`. The account's first restaurant starts its one-month trial; an account gets one trial, ever. Without `guestLanguages`, every language the plan allows. One restaurant per account (`409 restaurant_limit_reached`). A password account must confirm its email first: `403 email_not_verified`, with `emailSent: true` when a confirmation link was just emailed (in `interfaceLanguage`) |
| `GET /api/restaurants/:id` | | `{ restaurant, menus, access, usage }`. `usage`: `{ periodEndsAt, uploadsUsed, uploadsLimit, editsUsed, editsLimit, languageChangesUsed, languageChangesLimit }` for the trial or billing month (from the store's last renewal) |
| `PATCH /api/restaurants/:id` ✎ | any of `{ name, currency, guestLanguages }` | `{ restaurant }`. `sourceLanguage` can't change. More guest languages than the plan allows: `language_limit_reached` with `limit`. Each language added counts as a language change (2 a month; removing is free): `429 language_change_limit_reached` with `limit` and `remaining`. After a downgrade, guests, Sync and publishing use only the first languages the plan allows, until the owner chooses |
| `DELETE /api/restaurants/:id` | | `{ success: true }`. Deletes its menus and drafts too |
| `GET /api/restaurants/:id/menus` | | `{ menus }`, in order |
| `POST /api/restaurants/:id/menus` ✎ | `{ name }` | `201 { menu }`, empty, after the others. At most 20 (`409 menu_limit_reached`) |
| `PUT /api/restaurants/:id/menus` ✎ | `{ menuIds }` | `{ menus }`. Sets the order; must list every menu once |
| `PATCH /api/restaurants/:id/menus/:menuId` ✎ | `{ name }` | `{ menu }` |
| `DELETE /api/restaurants/:id/menus/:menuId` ✎ | | `{ success: true }` |
| `GET /api/restaurants/:id/menus/:menuId/draft` | | `{ menu, draft, draftVersion }`. `draftVersion` counts every change to the draft |
| `PUT /api/restaurants/:id/menus/:menuId/draft` ✎ | `{ sections: [{ id, name }], items: [{ id, sectionId, number, priceMinor, name, description, tags, isSetMenu? }], baseVersion? }` | `{ menu, draft, draftVersion }`. `baseVersion` is the `draftVersion` the edit started from: if the draft changed since (another device saved, or a scan), the save is refused with `409 draft_changed` instead of overwriting it. Without `baseVersion` (older app builds) the save always wins. The whole draft, in the restaurant's language and in display order. IDs (letters, digits, `-`, `_`; up to 64; not starting with `_`, which is reserved) must be unique across sections and items and stay the same across saves, because translations are stored by ID. Invalid: `invalid_menu`. At most 512 KB |
| `POST /api/restaurants/:id/menus/:menuId/scan` ✎ | Multipart: `menu` (one page: JPEG, PNG or WebP; or a PDF), `uploadId?`, `mode?` (`replace` or `append`) | `{ menu, draft, draftVersion, uploadId, pagesLeft, addedItems, usage }`. Reads the page in the restaurant's own language into the draft: a new upload replaces the menu (or adds to it with `append`) and uses one upload (`429 scan_allowance_used`, with `limit`, when none are left). Send `uploadId` to add up to 10 pages to the same upload within an hour, for free (`409 upload_expired` after that). Failed scans give the upload back. A PDF (up to 10 pages and 4 MB) is a whole upload by itself: every page is scanned at once, `uploadId` is ignored, `pagesLeft` is 0, and the answer adds `failedPages` (page numbers that couldn't be read; when none could, the scan error is returned). Scan errors as in [Menu scanning](#menu-scanning-) |
| `POST /api/restaurants/:id/import` ✎ | Multipart: `menu` (a PDF, up to 10 pages and 4 MB), `name?` (the menu's name if the PDF holds one menu; the app sends the file name) | `{ menus, addedItems, failedPages, usage }`. Creates new menus from the PDF, one per menu it holds (food, drinks, a set menu…), as drafts to check. Uses one upload. When the restaurant has no room for them all, or the AI can't tell them apart, everything goes into one menu; `409 menu_limit_reached` when it has no room at all. Takes up to a few minutes |
| `GET /api/restaurants/:id/menus/:menuId/translations` | | `{ languages, entries, toTranslate, editsNeeded, needsReview }`: every translation by entry ID (`_menu` for the menu name) and language, with `origin` (`ai` or `owner`) and `state` (`current`, `outdated`, or `needs_review` for the owner's own translation of older text) |
| `PUT /api/restaurants/:id/menus/:menuId/translations/:entryId/:language` ✎ | `{ name, description?, pronunciation? }` | `{ translation }`. The owner's translation, which Sync never replaces. Saving it unchanged confirms one that needs review. Uses nothing |
| `DELETE /api/restaurants/:id/menus/:menuId/translations/:entryId/:language` ✎ | | `{ success: true }`. Back to AI: the next Sync translates it again, for free |
| `POST /api/restaurants/:id/menus/:menuId/sync` ✎ | | `{ translatedLanguages, failedLanguages, charged, edits, usage }`. Translates whatever is out of date into the guest languages. Each changed dish, heading or menu name is one edit; a change bigger than the edits left uses one upload instead (`429 edit_allowance_used`, with `needed` and `remaining`, when neither is enough). Dishes a scan added, new guest languages and retries of failed languages are free. All languages failed: `502 translation_failed`, and nothing is used. Takes up to a few minutes for a long menu |
| `POST /api/restaurants/:id/menus/:menuId/publish` ✎ | | `{ menu, publishedAt }`. Guests see the draft as it is now, until the next publish. A draft without dishes: `invalid_menu` | Includes the current translations; anything out of date shows guests the original

`access` is `{ status, plan, guestLanguageLimit, endsAt, periodStartsAt }`. `status` is `none` (no trial yet), `trial`, `active`, `grace` (ended under 30 days ago: guest pages stay online, nothing can change) or `offline` (guest pages offline; the restaurant is deleted 60 days after the end).

## Roamenu Biz subscriptions

Bought in the app through the App Store or Google Play with RevenueCat; our user ID is RevenueCat's app user ID. The server never takes the app's word for a purchase: it reads the subscriber from RevenueCat's API (`GET /v1/subscribers/:id`) and records the product paid furthest ahead (refunds end it at once). Products: `roamenu_biz_10_monthly`, `roamenu_biz_20_monthly`, `roamenu_biz_all_monthly` (`subscriptionProducts` in `packages/contracts`).

| Route | Notes |
|---|---|
| `POST /api/webhooks/revenuecat` | Called by RevenueCat with `Authorization: <REVENUECAT_WEBHOOK_AUTH>` (`401` otherwise). Reads back every account the event names (including both sides of a transfer). `503` until `REVENUECAT_SECRET_API_KEY` is set, `500` on failure, so RevenueCat retries |
| `POST /api/account/subscription/refresh` 🔒 | `{ access, usage }`. The app calls it after a purchase or restore, so the plan works before the webhook arrives. `503 service_unavailable` until the store is set up |
| `POST /api/account/subscription/mock` 🔒 | Development only (`ROAMENU_MOCK_AUTH=1`, never in production): `{ plan }` gives a month of that plan, `{ plan: null }` ends it. Otherwise `404` |

## Other routes

| Route | Notes |
|---|---|
| `GET /api/health` | `{ ok, problems }`. `problems` can include `auth_secret`, `database_url`, `database_unreachable` and `migrations_pending`. Returns `503` when any are present |
| `GET /api/mobile/translations/:language` | Text packs for older app builds (see `apps/website/src/services/mobile-page-translation-packs.ts`) |
| `GET /api/cron/cleanup` | Called daily by Vercel Cron with `Authorization: Bearer <CRON_SECRET>`; deletes expired shares, old rate-limit records, token revocations, and Roamenu Biz restaurants whose trial or subscription ended 60 days ago |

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
| `invalid_reset_link` | The password reset link is unknown, already used, replaced by a newer one, or expired |
| `email_unavailable` | The website can't send email (Resend isn't configured) |
| `rate_limited` | Too many requests; try later |
| `scan_limit_reached` | The user's daily scan limit |
| `daily_capacity_reached` | The service-wide daily scan limit |
| `scanning_disabled` | Scanning switched off |
| `mobile_app_required` | Scanning called without `X-Client: mobile` |
| `invalid_image`, `image_too_large` | Upload problems |
| `menu_too_large` | Too large to scan in one go, or to share |
| `invalid_menu` | A shared menu or a Roamenu Biz draft failed validation |
| `invalid_language` | A malformed language code |
| `not_found` | Unknown or expired share, or a disabled route |
| `service_unavailable` | Not configured (for example, no AI provider) |
| `scan_failed` | The AI provider failed |
| `scan_timed_out` | The AI provider did not finish in time, usually a very long menu |
| `server_error` | Anything unexpected; details are in the logs |
| `invalid_restaurant` | A restaurant or menu name, language, currency or order failed validation |
| `subscription_required` | Roamenu Biz: the trial or subscription has ended, or the account had its trial already |
| `restaurant_limit_reached` | Roamenu Biz: one restaurant per account |
| `menu_limit_reached` | Roamenu Biz: 20 menus per restaurant |
| `language_limit_reached` | Roamenu Biz: more guest languages than the plan allows; includes `limit` |
| `owns_restaurants` | Account deletion while the account owns a restaurant |
| `scan_allowance_used` | Roamenu Biz: no menu uploads left this month; includes `limit` |
| `edit_allowance_used` | Roamenu Biz: not enough edits or uploads left to translate the changes; includes `needed` and `remaining` |
| `upload_expired` | Roamenu Biz: adding a page to an upload that ended (over an hour old, 10 pages, or another scan started) |
| `translation_failed` | Roamenu Biz: every language failed to translate; nothing was used |
| `language_change_limit_reached` | Roamenu Biz: this month's language changes are used; includes `limit` and `remaining` |
| `invalid_pdf` | Roamenu Biz: not a PDF, or a damaged or password-protected one |
| `pdf_too_long` | Roamenu Biz: more pages than one upload allows; includes `limit` and `pages` |
| `pdf_too_large` | Roamenu Biz: the PDF is over the upload size limit; includes `limit` (in MB) |
| `forbidden` | A request carried the website's sign-in cookie but didn't come from the website's own pages (see Conventions) |
| `email_not_verified` | A password account tried to add a restaurant before confirming its email; includes `emailSent` |
| `draft_changed` | A draft save was based on an older `draftVersion`; load the draft again |
| `invalid_verification_link` | The email confirmation link is unknown, already used, replaced by a newer one, or expired |
| `bot_detected` | Website sign-in: Vercel BotID judged the request to come from a bot |

## Rate limits

| What | Limit |
|---|---|
| Successful scans | 15 per user per day (`MENU_SCAN_DAILY_USER_REQUESTS`); 2,000 per day across all users (`MENU_SCAN_DAILY_GLOBAL_REQUESTS`) |
| Scan attempts | 3 × the user's scan limit per day, including failures |
| Sign-ups | 30 per hour per network |
| Email sign-ins | 50 per 15 minutes per network, and 10 per 15 minutes per email address |
| Google and Apple sign-ins | 60 per 15 minutes per network (the website's sign-in starts count separately, also 60) |
| Email confirmation | 5 emails per account per hour; 30 link checks per 15 minutes per network |
| Share links | 50 per user per day |
| Roamenu Biz changes | 2,000 per user per day, including draft saves |

Scans have no per-network limit, because diners on restaurant, hotel or mobile networks share public IP addresses. Network limits use the client IP address, which is hashed before it is stored.
