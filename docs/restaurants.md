# Roamenu for Restaurants: plan

Restaurant owners scan their menu once in their own language, correct it, and publish it. Guests scan a QR code on the table and read the menu on the Roamenu website in their phone's language, with a switcher for the other 31. Guests never trigger an AI call: every translation is stored.

Status: planned, not started. Last updated 2026-12-02. The owner app (`apps/restaurant-owner`) is a placeholder screen with configuration only.

## Decisions

| Topic | Decision |
|---|---|
| App | A separate Expo app, **Roamenu for Restaurants** (store name; a short home-screen name such as "Roamenu Biz"). |
| Public surface | The Roamenu website. No separate site: guest pages promote the Roamenu app. |
| Source of truth | The owner's language. Everything else is derived from it. |
| AI use | One vision scan when the owner scans a menu (extract only, no translation). Text-only translation afterwards, only for what changed. |
| Overrides | The owner can edit any source field and any translation. |
| Re-translation | Editing a dish marks only that dish out of date. A **Sync translations** button translates only out-of-date dishes. |
| Menus | Several menus per restaurant (for example Lunch, Dinner, Drinks). |
| Accounts | Same database, same accounts and login tokens, same API as the consumer app. |
| Account deletion | Blocked while the user owns restaurants: the app asks them to delete their restaurants (and all their data) first. |
| Business model | Paid subscription with a one-month free trial. |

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

## Data model

New numbered migrations in `apps/website/src/db/migrations.ts`, with memory stores for local work and tests.

```
restaurants             id (short, permanent, used in the QR), slug, name, source_language, currency,
                        created_at, deleted_at
restaurant_members      restaurant_id, user_id, role ('owner' now, 'staff' later)
menus                   id, restaurant_id, name, position, created_at
menu_drafts             menu_id, draft_json (source language, stable entry IDs), updated_at
menu_translations       menu_id, entry_id, language, fields_json, source_hash, origin ('ai' | 'owner'),
                        status ('ok' | 'failed'), updated_at
menu_versions           id, menu_id, published_at, published_json (source and all languages, ready to serve)
restaurant_entitlements restaurant_id or user_id, plan, trial_ends_at, active_until, store, store_reference
```

- The draft JSON follows the menu types in `packages/contracts`. Only one row per entry and language is translated, which keeps per-dish syncing and overrides simple.
- `menu_versions` stores a ready-made snapshot, so the guest page needs one read per menu. Keep the last few versions for rollback.
- Restaurant names and menu names are also translatable entries.

## API (website)

All routes require the bearer token and restaurant membership, except the public page.

| Route | Purpose |
|---|---|
| `POST/GET/PATCH/DELETE /api/restaurants` | Create, list, rename, delete (cascade: menus, drafts, translations, versions). |
| `POST/GET/PATCH/DELETE /api/restaurants/:id/menus` | Manage menus and their order. |
| `POST /api/restaurants/:id/menus/:menuId/scan` | Owner scan (extract only), with its own rate limit, separate from consumer scans. |
| `GET/PUT /api/restaurants/:id/menus/:menuId/draft` | Read and save the draft. The response includes per-entry translation status. |
| `PUT /api/restaurants/:id/menus/:menuId/translations/:entryId/:lang` | Owner override, or reset to AI. |
| `POST /api/restaurants/:id/menus/:menuId/sync` | Translate out-of-date entries. Returns progress; the app polls until done. |
| `POST /api/restaurants/:id/menus/:menuId/publish` | Publish, then refresh the guest page cache. |

- New error codes go in `packages/contracts/src/api.ts`, with translated messages in each app.
- `DELETE /api/profile` returns a new code, such as `owns_restaurants`, while the user owns any restaurant.
- Scan, sync and publish require an active trial or subscription.

## Guest page

- **URL:** `roamenu.com/r/<id>`, where `<id>` is short and permanent because it is printed on tables. An optional readable form, `/r/<id>/<slug>`, redirects if the name changes. `/r/<id>?menu=<menuId>` opens one menu directly.
- **Language:** the `?lang=` setting, then a cookie, then the browser's `Accept-Language`, then the source language. The switcher updates the URL and cookie. Arabic uses `textDirection`. Each dish shows the translated name with the original underneath.
- **Several menus** appear as tabs, in the owner's order.
- **Caching:** rendered on the server and cached per restaurant and language, then refreshed on publish. Read the caching guide in `apps/website/node_modules/next/dist/docs/` when building it.
- **Indexable**, unlike share links. It carries a small Roamenu app banner with store links. Later, a universal link opens it in the Roamenu app.

## Subscriptions

- **Stores:** subscriptions unlock app features, so on iOS and Android they must be sold through Apple In-App Purchase and Google Play Billing. Use RevenueCat, as planned for the consumer scan packs ([roadmap](roadmap.md), Phase 6 item 4), and keep the entitlement on the server through RevenueCat webhooks.
- **Trial:** one month. Start it on the server when the first restaurant is created, with no payment details, and allow one trial per account. A store introductory offer asks for payment details up front; a server-side trial converts fewer owners into payers, but more owners try the app.
- **Deleting a restaurant does not cancel a store subscription.** The app must say so and link to the store's subscription settings. The server cannot cancel it.

## Account deletion

1. The profile screen's Delete account calls the API. While the user owns restaurants, it returns `owns_restaurants`.
2. The app lists the restaurants and offers to delete each one, with confirmation and the subscription reminder above.
3. When none are left, account deletion proceeds as today (`account-deletion.ts`).
4. Update the privacy policy: what restaurant data is stored, that guest pages are public, and deletion.

## Owner app

Screens:

1. Sign in (email, Google, Apple).
2. Restaurants.
3. Restaurant (menus, QR code, subscription).
4. Menu editor (sections, dishes, prices, allergens, status per dish).
5. Dish detail (source fields plus translations per language, with an override or reset for each).
6. Scan.
7. Sync and Publish.
8. QR code: save as PNG or PDF for printing, plus share link.
9. Subscription and trial.

Before building it, move what both apps need out of `apps/roamenu` into a shared package (for example `packages/mobile-core`): photo shrinking, OCR, the API client's sign-in calls and the sign-in hook. Don't copy them.

**Native setup:**

- Run `eas init`.
- Create Google OAuth client IDs for `com.roamenu.restaurantowner`.
- Add the bundle ID as an accepted audience for Apple and Google sign-in on the server.
- Create store products for the subscription.

## Phases

| Phase | Work |
|---|---|
| A. Foundation | Contract types; migrations and memory stores; restaurant, menu and draft routes; entitlement checks (trial only). |
| B. Guest page | `/r/[id]` with menus, language choice, switcher, RTL and caching, first with test data. |
| C. Owner app MVP | Shared mobile package; sign-in; restaurants and menus; scan; editor; publish; QR code. |
| D. Translations | Sync route; per-entry hashes; overrides and needs-review; per-language status and retries. |
| E. Subscriptions | RevenueCat, store products, webhooks, trial expiry screens. |
| F. Account deletion | `owns_restaurants` flow in both apps; privacy policy update. |
| Later | Dish photos; sold-out toggle; menu schedules (lunch hours); views per language for owners; staff accounts; web editor for owners. |

## Open questions

1. **Subscription unit:** is it per account, or per restaurant? It is simplest per account, with a restaurant limit per plan.
2. **After a trial or subscription ends:** does the guest page stay online (read-only, with no edits), or go offline after a grace period? Printed QR codes favour keeping it online for at least a short grace period.
3. **Price and plans:** these decide the store products.
