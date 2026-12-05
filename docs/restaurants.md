# Roamenu Biz: plan

Restaurant owners scan their menu once in their own language, correct it, and publish it. Guests scan a QR code on the table and read the menu on the Roamenu website in their phone's language, with a switcher for the other 31. Guests never trigger an AI call: every translation is stored.

Status: phases A to F built on 2026-12-03, not deployed (what's left is under [To do](#to-do)); migrations `0005` to `0008` applied to `roamenu_local` only. Store subscriptions need the setup under [Setting up the stores](#setting-up-the-stores) before they work. Last updated 2026-12-03. The Roamenu Biz app (`apps/roamenu-biz`) works end to end but hasn't been run on a phone yet. The routes are listed in [api.md](api.md#restaurants-roamenu-biz-).

## Decisions

| Topic | Decision |
|---|---|
| App | A separate Expo app named **Roamenu Biz** in the stores and on the home screen. The store subtitle carries the search words, for example "Multilingual menus for restaurants". Development builds are a separate app, "Roamenu Biz Dev" (`com.roamenu.biz.dev`), so both run on one phone ([development.md](development.md#phone-builds-without-using-expos-build-quota)). |
| Icon | Roamenu’s icon turned around: the same fork, chopsticks and gold scan corners, on dark teal (`#004F54`), so the two apps look related but are easy to tell apart. Sources: `apps/roamenu-biz/assets/icon.svg` and `adaptive-icon.svg` (Android, background colour in `app.json`). |
| Store listing | Subtitle "Multilingual menus for restaurants", so the app shows up for searches like "restaurant menu translation" and "QR menu", which nobody types as "Biz". |
| Public surface | The Roamenu website. No separate site: guest pages promote the Roamenu app. |
| Source of truth | The owner's language. Everything else is derived from it. |
| AI use | One vision scan when the owner scans a menu (extract only, no translation). Text-only translation afterwards, only for what changed. |
| Overrides | The owner can edit any source field and any translation. |
| Re-translation | Editing a dish marks only that dish out of date. A **Sync translations** button translates only out-of-date dishes. |
| Menus | Several menus per restaurant (for example Lunch, Dinner, Drinks). |
| Accounts | Same database, same accounts and login tokens, same API as the consumer app. |
| Account deletion | Blocked while the user owns restaurants: the app asks them to delete their restaurants (and all their data) first. |
| Business model | Monthly subscription per account, from $5, with a one-month free trial (see [Plans](#plans)). |
| After a subscription ends | Guest pages stay online for 30 days, then go offline. |

## Data flow

1. **Scan.** The owner photographs a menu. The app shrinks it and runs on-device OCR as the consumer app does, then calls a new owner scan route. The prompt extracts sections, dishes, descriptions, prices and allergen `tags` **in the source language only**. It is a separate prompt with its own version, based on `menu-scanner.ts`.
2. **Edit.** The scan becomes the menu's draft. The owner fixes anything, adds or removes dishes and sections, and reorders them. A rescan can add a page (as `mergeScanPage` does) or replace the menu.
3. **Sync translations.** For each out-of-date entry (dish, section heading or menu name), one text-only AI call per language produces the name, description and pronunciation in the reader's script, keeping the original dish name. Calls run in parallel batches with retries. Status is tracked per language, so one failure never blocks the others.
4. **Publish.** It copies the draft and its translations into a published version, and the guest page refreshes. If entries are still out of date, Publish offers to sync first. Publishing anyway shows those entries in the source language until they are synced.
5. **Guest view.** `/r/<id>` reads the published version from the database (cached; no AI).

Prices (`priceMinor` plus currency) and allergen codes are never translated by AI: prices are formatted with `formatMenuPrice()`, and allergen labels come from `app-text`.

## Translations and overrides

Every entry has a stable ID that survives edits and reordering. Each stored translation records:

- `source_hash`: a hash of the source fields it was made from. A different hash on the entry means the translation is out of date.
- `origin`: `ai` or `owner`.

Rules:

- **Sync** re-translates only out-of-date entries whose origin is `ai`, plus entries with no translation yet.
- **An owner's translation is never overwritten silently.** When its source changes, it is marked **needs review**. The owner can keep it (which records the new hash), edit it, or reset it to AI.
- **Editing a translation** sets `origin = owner`. "Reset to AI translation" clears it, and the next sync fills it again.
- The Sync button shows what it will do ("Translate 3 dishes into 31 languages") and is disabled when nothing is out of date.
- Changing a price or allergen does not change the hash, so it causes no translation.

What Sync costs (built in phase D, `planSync` in `apps/website/src/services/restaurant-translations.ts`):

- **One edit per entry** (dish, heading or menu name) that changed or is new, and has no current AI translation in any language.
- **Free:** entries a scan added (the upload paid for them, until their first sync succeeds everywhere), adding a guest language, and retrying languages that failed. Each of these already has a current AI translation somewhere, or belongs to the upload.
- **A change bigger than the edits left uses one upload instead**: retyping a whole menu by hand is a new upload.
- Edits and uploads are reserved before the AI calls and given back if every language fails.
- An owner's own translation doesn't make other languages free. Otherwise writing one translation by hand would make a big change free everywhere else.

## Data model

New numbered migrations in `apps/website/src/db/migrations.ts`, with memory stores for local work and tests. Built in phase A (migration `0005`):

```
restaurants             restaurant_id (10 characters, permanent, used in the QR), name, slug, source_language,
                        currency, guest_languages, created_at, updated_at
restaurant_members      restaurant_id, user_id, role ('owner' now, 'staff' later)
restaurant_menus        menu_id, restaurant_id, name, position, draft (source language, stable entry IDs),
                        created_at, updated_at
account_subscriptions   user_id, plan ('languages_10' | 'languages_20' | 'languages_all'), trial_ends_at,
                        active_until, store, store_reference, updated_at
trial_claims            claim_key (a hash of the account), claimed_at: kept after account deletion
```

Phase B (migration `0006`) added `published` and `published_at` to `restaurant_menus`: the copy guests see, `{ publishedAt, sections, items, translations }`. It changes only when the owner publishes, so editing the draft never shows half-finished work.

Deleting a restaurant deletes its members, menus and translations (`ON DELETE CASCADE`).

Phase D (migration `0007`) added `menu_translations` (one row per entry and guest language, with `source_hash` and `origin`), `upload_entries` and `upload_session` on `restaurant_menus`, and `account_usage` (uploads and edits per account and period). Phase E (migration `0008`) added `period_started_at` to `account_subscriptions` (the store's last renewal) and `language_changes_used` to `account_usage`.

- The draft is `MenuDraft` in `packages/contracts/src/restaurant.ts`. Only one row per entry and language is translated, which keeps per-dish syncing and overrides simple.
- The published copy is ready to serve, so the guest page needs one query for all its menus. If owners need to undo a publish, add a history table then.
- Phase D writes each language's translations into the published copy (`PublishedMenu.translations`) when publishing.
- Restaurant names and menu names are also translatable entries.

## API (website)

All routes require the bearer token and restaurant membership, except the public page. They are documented in [api.md](api.md#restaurants-roamenu-biz-).

- **Scan** reuses the consumer app's menu scanner, with the restaurant's own language as the target, so it reads the menu as written and translates nothing. The scanner may add short descriptions from general knowledge of a dish; the owner sees and can change them before anything is published.
- **PDF menus** (`pdf-menu.ts`) are read on the server with `unpdf` (pdf.js) and `@napi-rs/canvas`, without AI: each page's text layer, and a JPEG of the page. The usual scanner reads each picture, with the page's text as a hint for exact spelling and prices (`menuPromptVersion`), four pages at a time; pages merge as photographed pages do. Pages that fail are reported in `failedPages` rather than failing the whole PDF. Importing a PDF as new menus adds one small text-only call (`menu-grouper.ts`) that sorts the headings into menus (food, drinks, specials…); if it fails, the PDF becomes one menu. A PDF is one upload, up to 10 pages and 4 MB (the hosting platform's request limit).
- **Sync** makes one text-only AI call per language (in chunks of 50 entries for long menus), six at a time, through the same Gemini or OpenAI settings as scans (`menu-translator.ts`, `translationPromptVersion`). It runs in the request (up to 300 seconds) rather than as a background job; a long menu in 31 languages takes about a minute.
- **Logs** (Vercel's function logs, one JSON line per event, joined by `requestId`): `restaurant_menu_scan_completed`, `restaurant_menu_pdf_scan_completed`, `restaurant_pdf_import_completed` and `menu_translation_completed` give `elapsedMs`, the AI `calls` made, the `models` used (`provider:model`), and `inputTokens`, `outputTokens` and `totalTokens` summed over the request, as the guest app's `menu_scan_completed` does for one scan. Failed AI attempts log `restaurant_scan_provider_failed` or `menu_translation_failed`; a sync where every language failed logs `menu_translation_failed_all` with the tokens spent.
- **Publishing** copies the draft and the current translations. Anything out of date shows guests the original until the next sync.
- **Guest languages** are set with `PATCH /api/restaurants/:id`. Each language added counts as one of the 2 language changes a month; removing is free.
- **Source languages** are the 32 app languages for now. A restaurant whose menu is in another language (Thai, for example) needs a new source language in the scan and translation prompts.
- **Paid months** run from the store's last renewal (`purchase_date` in RevenueCat), so allowances reset on the billing date.

## Guest page

Built in phase B: `apps/website/src/app/r/[restaurantId]/[[...slug]]/`, with its logic in `src/lib/guest-menu-view.ts`.

- **URL:** `/r/<id>`, where `<id>` is short and permanent because it is printed on tables. The readable form `/r/<id>/<slug>` redirects to the current slug when the restaurant is renamed, and is the canonical address. `?menu=<menuId>` opens one menu; `?lang=<code>` picks a language.
- **Language:** the `?lang=` choice, then the remembered choice (a cookie set when the guest picks one, for a year), then the browser's languages in order, then English if the owner offers it, then the restaurant's own language. Only the owner's chosen languages are offered. The whole page, not just the dishes, is in that language. Arabic is laid out right to left.
- **Dishes** show the translated name with the name as written underneath, the pronunciation, description, price (in the guest's number format) and allergens in the guest's language. Anything not translated yet is shown as written, with a note saying so.
- **Several menus** appear as tabs, in the owner's order. The language picker is a plain disclosure, so the page works without JavaScript.
- **Caching:** each restaurant's data is cached (`src/services/guest-restaurant-cache.ts`), cleared at once by every change guests can see (publish, rename, reorder, delete), and refreshed hourly.
- **Offline:** unknown restaurants, and restaurants whose owner's subscription ended more than 30 days ago, answer `404` with "Menu not available".
- **Indexable**, unlike share links, with an address per language for search engines. It ends with a Roamenu app banner linking to the stores (`NEXT_PUBLIC_IOS_APP_STORE_URL`, `NEXT_PUBLIC_ANDROID_PLAY_STORE_URL`), or to the home page until those are set. Later, a universal link opens it in the Roamenu app.

## Plans

| Plan | Price per month | Guest languages | Menu uploads | Edits |
|---|---|---|---|---|
| 10 languages | $5 | 10, chosen by the owner | 1 per month | 10 per month |
| 20 languages | $6 | 20, chosen by the owner | 1 per month | 10 per month |
| All languages | $7 | All 31 besides the source (32 in total) | 1 per month | 10 per month |

The subscription belongs to the account and covers **one restaurant**. A second restaurant needs a second subscription.

**Store limit:** Apple and Google allow only one active subscription per subscription group for each store account. Two restaurants on one account therefore need a second set of the three products, in a second group ("Restaurant 2"). **For launch:** limit each account to one restaurant, and add groups when owners ask for more.

Definitions (confirmed 2026-12-03):

- **Guest languages exclude the source language**, which is always shown. On the 10-language plan, a Spanish restaurant shows Spanish plus 10 others.
- **One menu upload is one AI scan of one menu.** All its pages count as one upload, capped at 10 pages. Creating a menu by typing it in uses no upload. Several menus are allowed. **The first month (the trial) allows up to 5 uploads**, so a restaurant can scan all its menus. After that, each month allows 1.
- **One edit is one dish (or heading) re-translated by Sync.** Prices, allergens, reordering, deleting and owner-written translations cost nothing, because they need no AI. Ten edits cover small menu changes. A whole-menu change is a new upload.
- **Adding a guest language** translates the published menu into it and uses no edits. Allow 2 language changes per month, so the limit can't be dodged by rotating languages.
- **Allowances reset** on the billing date and don't carry over.
- **Changing plan:**
  - Upgrading takes effect at once.
  - When downgrading, the owner picks which languages stay. The others are hidden but kept, so upgrading again needs no new translation.
- **Trial:** one month on the All-languages plan with the same uploads and edits. When it ends, the owner picks a plan and keeps up to that many languages.

**Costs:**

- Translating a 100-dish menu into 31 languages with a text model costs cents, and a scan costs less than a cent, so the allowances protect margins against misuse rather than everyday use.
- The stores take 15% in the small-business programmes (30% above $1M a year), so $5 brings in about $4.25.
- The store price points are $4.99, $5.99 and $6.99.

### Stores and trial

- **Stores:** subscriptions unlock app features, so on iOS and Android they must be sold through Apple In-App Purchase and Google Play Billing. Use RevenueCat, as planned for the consumer scan packs ([roadmap](roadmap.md), Phase 6 item 4), and keep the plan on the server through RevenueCat webhooks.
  - Create three auto-renewing monthly products in one subscription group, so Apple handles upgrades and downgrades.
- **Trial:** started on the server when the first restaurant is created, with no payment details; one per account.
- **Deleting a restaurant does not cancel a store subscription.** The app must say so and link to the store's subscription settings. The server cannot cancel it.

### Setting up the stores

Built in phase E; this setup needs you:

1. **App Store Connect:**
   - One subscription group with three auto-renewing monthly subscriptions: `roamenu_biz_10_monthly` ($4.99), `roamenu_biz_20_monthly` ($5.99), `roamenu_biz_all_monthly` ($6.99).
   - Rank them so upgrades and downgrades work.
   - Join the Small Business Program for the 15% rate.
2. **Google Play Console:** the same three subscriptions, each with a monthly base plan.
3. **RevenueCat:**
   - Create a project with both apps. Add the three products to one entitlement, `biz`, and to the current offering.
   - Add a webhook to `https://<site>/api/webhooks/revenuecat`, with a random authorization header value.
4. **Website settings:** `REVENUECAT_SECRET_API_KEY`, `REVENUECAT_WEBHOOK_AUTH` (the same value as in RevenueCat), and `REVENUECAT_ALLOW_SANDBOX=1` while a version is in App Review ([environment.md](environment.md)).
5. **App builds:** `EXPO_PUBLIC_REVENUECAT_IOS_KEY` and `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` (public SDK keys) in `eas.json`. Purchases need a development or release build; they don't work in Expo Go or on the web.

Until then, development builds can try every plan with the test subscriptions on the subscription screen (mock, like mock sign-in).

### When a subscription ends

- **Days 1–30 after the trial or subscription ends:**
  - The guest pages stay online as they were.
  - The owner can't scan, edit, sync or publish.
  - The owner app shows a countdown.
- **After 30 days:**
  - The guest page shows "This menu is not available right now" with the Roamenu app banner, and status 404 so search engines drop it.
  - The data is kept for **30 more days** (60 days after the subscription ended), so renewing restores the menus at once.
- **After 60 days:** the restaurant and all its data are deleted, as when the owner deletes it.
- **Warnings:** the owner app warns before the page goes offline and before deletion. The privacy policy states both periods.

## Account deletion

1. The profile screen's Delete account calls the API. While the user owns restaurants, it returns `owns_restaurants`.
2. The app lists the restaurants and offers to delete each one, with confirmation and the subscription reminder above.
3. When none are left, account deletion proceeds as today (`account-deletion.ts`).
4. Update the privacy policy: what restaurant data is stored, that guest pages are public, deletion, and the guest page's language cookie (`roamenu_menu_language`, set only when a guest picks a language).

## Owner app

Built in phase C: `apps/roamenu-biz`, with its pure logic tested in `apps/roamenu-biz/tests`.

Owners can also manage their menus on the website (`/owner`): see [web-owner-pages.md](web-owner-pages.md) for what it covers and how it is protected.

- **Sign-in:** email and password; Sign in with Apple on iOS in release builds (Roamenu Biz, not Roamenu Biz Dev); mock sign-in in development builds (`EXPO_PUBLIC_MOCK_AUTH=1`, with the website started with `ROAMENU_MOCK_AUTH=1`; the server refuses it in production).
- **First run:** create the restaurant (name, the menu's language from a searchable list, currency); this starts the trial and goes straight to uploading the menu.
- **Restaurant:** plan and usage, the menu, guest languages, QR code, delete restaurant.
- **One menu per restaurant:** the scan finds the menu's own categories (headings), so owners don't split their menu into several. The menu (`defaultMenuName`) is created with the restaurant, or when first opened. Its name isn't shown to guests or translated. Restaurants made before this with several menus keep them, listed by name.
- **Menu editor:**
  - **Scan:** camera, library or a PDF (from Files, `expo-document-picker`), replacing or adding to the menu. Photos can add more pages to the same upload; a PDF is read whole.
  - **Editing:** dishes under their headings. Headings are edited like dishes, in their own screen: name, order, delete, and their translation into each guest language. Each change is saved at once.
  - **Translations:** a summary of what Sync would do and cost, the Sync button, and Publish, which offers to sync first.
- **Dish:** name, number, price (typed as the owner writes it), description, allergens and contents, set menu, heading, order. Below are its translations in each guest language: the owner can write their own, confirm one that needs review, or go back to AI.
- **QR code:** on screen, as a printable PDF (via the share sheet), or as a link.
- **Account:** sign out, delete account (refused until the restaurant is deleted).

Not done yet:

- **Google sign-in.** It needs Google OAuth client IDs for `com.roamenu.biz`.
  - Apple sign-in did not move the consumer app's sign-in hook into a shared package: the two apps' API clients and error handling differ, and the Apple part is about 30 lines (`src/session.ts`). Google's flow is longer (redirects, code exchange), so share it when adding Google.
  - So far only the sign-in form checks are shared (`packages/shared-utils/src/auth-form.ts`). The owner app has its own small API client and photo helper.
- **Interface languages:** the app speaks the owner's language, from the 32 app languages: their choice (sign-in and Account screens), otherwise the phone's, otherwise English. Strings live in `src/i18n/<code>.ts`; TypeScript rejects a missing one and `tests/i18n.test.ts` checks placeholders. Test-only strings (mock sign-in, test plans) stay in English. Arabic switches to right to left after a restart. The printed QR card speaks to guests instead: the menu's language, then English.
- **Editing translations of headings and menu names.** The API allows it; the app only offers it for dishes.

**Native setup:**

- Run `eas init`.
- Create Google OAuth client IDs for `com.roamenu.biz`.
- Add the bundle ID as an accepted audience for Google sign-in on the server. (Apple: done; the server accepts `com.roamenu.app` and `com.roamenu.biz` by default, see `APPLE_CLIENT_ID`.)
- Sign in with Apple: see [Setting up Sign in with Apple](#setting-up-sign-in-with-apple).
- Create store products for the subscription.

## Setting up Sign in with Apple

The code is done: the app shows Apple's button on iOS in release builds (`APP_VARIANT=release`, so EAS `preview` and `production`), and the server accepts tokens for `com.roamenu.biz`. What's left is on Apple's side and in the settings.

1. **App ID.** In the Apple Developer portal (Certificates, Identifiers & Profiles > Identifiers), make sure `com.roamenu.biz` exists with **Sign in with Apple** ticked. EAS Build normally does this for you: with EAS-managed credentials it registers the App ID and turns on the capabilities `app.config.ts` asks for (`usesAppleSignIn`) on the first build. If you build with your own credentials, tick it by hand and make a new provisioning profile.
2. **Group with Roamenu.** When ticking Sign in with Apple on `com.roamenu.biz`, choose **Group with an existing primary App ID** and pick `com.roamenu.app`. Owners then see one "Roamenu" entry under Apple ID > Sign in with Apple, and approve once. Apple gives a person the same user ID in every app of the team, so an owner who uses the consumer app with Apple signs in to the same Roamenu account either way.
3. **Server setting.** Leave `APPLE_CLIENT_ID` unset in Vercel (the default accepts both apps). If it is set (for example to `com.roamenu.app`), change it to `com.roamenu.app,com.roamenu.biz` in every environment, or the server rejects owners' Apple sign-ins. Deploy the website before handing out a build.
4. **Build and try.** `eas build --profile preview --platform ios` in `apps/roamenu-biz` (needs `eas init` first), install it, and sign in with Apple. Check the profile name, then sign out and in again: the name should stay (Apple sends it only the first time).
5. **App Review.** Apple's button must stay as Apple draws it. Once Google sign-in is added, Apple sign-in must stay too (guideline 4.8).

Roamenu Biz Dev (`com.roamenu.biz.dev`) is built without the capability and hides the button; use email or mock sign-in there.

## Phases

| Phase | Work |
|---|---|
| A. Foundation (done 2026-12-03) | Contract types; migration `0005` and memory stores; restaurant, menu and draft routes; trial and access checks; account deletion refused while the account owns a restaurant (`owns_restaurants`, with its message in the consumer app). |
| B. Guest page (done 2026-12-03) | `/r/[id]` with menus, language choice, switcher, RTL and caching; publishing the draft as it is (translations come in phase D). |
| C. Owner app MVP (done 2026-12-03) | Email and mock sign-in; restaurant, menus, guest languages; scan with several pages per upload; menu editor; translations per dish; sync and publish; printable QR code. See [Owner app](#owner-app) for what's still missing. |
| D. Translations (done 2026-12-03) | Owner scans (migration `0007`); upload and edit counters; translations per entry and language with source hashes; Sync with per-language failures and free retries; owner overrides and needs-review; publishing with translations. |
| E. Subscriptions (done 2026-12-03) | RevenueCat in the app (plans, purchase, restore, manage) and on the server (webhook, refresh, products mapped to plans); billing months; 2 language changes a month; downgrades show guests only the plan's languages; restaurants deleted 60 days after the end; test plans in development. Needs the store setup below. |
| F. Account deletion (done 2026-12-03) | Roamenu Biz offers to delete the restaurant, then the account, with the store-subscription reminder; the consumer app explains `owns_restaurants`. Privacy policy and terms cover Roamenu Biz, subscriptions, the guest pages and their cookie. Have the legal text reviewed before launch. |
| Later | Dish photos; sold-out toggle; menu schedules (lunch hours); views per language for owners; staff accounts; web editor for owners. |

## To do

Open after phases A to F (2026-12-03), roughly in the order they're needed.

**Before testing on a phone**
- [ ] Run `eas init` in `apps/roamenu-biz` (creates the Expo project and adds its ID to `app.json`).
- [ ] Run Roamenu Biz Dev on a phone with mock sign-in, then work through the whole flow: create a restaurant, scan a real menu (several pages), edit, sync, publish, open the QR code, change languages, delete.
  - Scans and Sync use the real AI keys, so they cost a little.
  - Import a real PDF menu with food and drinks (restaurant screen), and scan a PDF into an existing menu. The PDF picker needs a fresh native build (`npx expo run:ios` / `run:android`).
- [ ] Check the PDF reader on Vercel: `@napi-rs/canvas` ships a native binary per platform, so confirm a preview deployment renders pages.
- [ ] Time Sync on a long menu (about 100 dishes into 31 languages). If it gets near the 300-second limit, move it to a background job that the app polls.

**Sign-in**
- [ ] Google sign-in for Roamenu Biz: create Google OAuth client IDs for `com.roamenu.biz`, add them to the app and to the website's `GOOGLE_*_CLIENT_ID` settings.
- [x] Apple sign-in for Roamenu Biz in the app and on the server (2026-12-04).
- [ ] Apple sign-in, Apple's side: follow [Setting up Sign in with Apple](#setting-up-sign-in-with-apple), then sign in on a `preview` build.
- [ ] When adding Google, move the Google part of the consumer app's sign-in hook (`useAuthSession`) into a shared package instead of copying it.

**Store subscriptions** (see [Setting up the stores](#setting-up-the-stores))
- [ ] Create the three subscriptions in App Store Connect and Google Play, set up RevenueCat (entitlement `biz`, current offering, webhook) and the website and app keys.
- [ ] Make a sandbox purchase, upgrade, downgrade, cancel and restore. On the first webhook delivery, confirm RevenueCat sends the secret in the `Authorization` header, as the code assumes.
- [ ] Set `REVENUECAT_ALLOW_SANDBOX=1` in production while a version is in App Review, and back to `0` afterwards.
- [ ] Upgrade `react-native-purchases` from 11.1.1 once its `PurchasesHybridCommon` 21.x pod is on CocoaPods ([development.md](development.md#phone-builds-without-using-expos-build-quota)).

**Text and translations**
- [x] Translate the Roamenu Biz interface into the 32 app languages (done 2026-12-03: `apps/roamenu-biz/src/i18n/`). Have native speakers review them with the others below.
- [ ] Native-speaker review of the translations added for Roamenu Biz: its interface (`apps/roamenu-biz/src/i18n/`), the guest page strings in `packages/shared-utils/src/app-text.ts` (`guestMenu*`) and the `ownsRestaurants` error in `apps/roamenu/src/api-errors.ts`, together with the roadmap's earlier review.
- [ ] Let owners edit translations of headings and menu names in the app (the API already supports it; the app only offers it for dishes).

**Before launch**
- [ ] Have the privacy policy and terms reviewed: the Roamenu Biz sections, the subscription terms and the guest-page cookie.
- [ ] Store listing: name "Roamenu Biz", subtitle "Multilingual menus for restaurants", screenshots, and the terms and privacy links Apple requires for subscriptions.
- [ ] Deploy: apply migrations `0005` to `0008` to production (only with your approval), deploy the website (the daily clean-up now also deletes lapsed restaurants), then release the app ([release.md](release.md)).
- [ ] Merge `feature/dev-app-variant` (the consumer app's separate development app, Roamenu Dev).

**Small things**
- [ ] The "Menu not available" page (and the shared-link 404 page) reaches the browser after Next.js's default 404 text in the first HTML; browsers show the right page and the status is `404`. Check whether a `not-found` at a higher level fixes it.

## Open questions

None at the moment. All the plan and pricing decisions were confirmed on 2026-12-03.
