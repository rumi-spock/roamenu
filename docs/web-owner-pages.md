# Owner pages on the website

Restaurant owners can manage their menus on the website as well as in Roamenu Biz. Both use the same accounts, the same API routes and the same rules (plan, allowances, limits). This page describes how the website signs owners in and what protects it.

## Security model

### Sign-in sessions

- The browser keeps a random token in an `HttpOnly`, `SameSite=Lax` cookie: `__Host-roamenu_session` over HTTPS (Secure, this host only), `roamenu_session` on `http://localhost`. Page scripts can't read it.
- Only the token's SHA-256 is stored, in `web_sessions` (`src/services/web-session.ts`).
- A session ends after **12 hours without use**, after **7 days** however busy, on sign-out, and whenever the account's tokens are revoked: password reset, "sign out everywhere" and account deletion end web sessions and app tokens alike (`revoked_user_tokens`).

### Requests from other sites (CSRF)

The browser attaches the cookie to every request for this site, including ones another site makes it send. So the API only accepts the cookie on requests that prove they come from our pages (`src/lib/request-auth.ts`):

- the `X-Roamenu-Client: web` header, which other sites can't add without a CORS preflight that we never allow with credentials;
- `Sec-Fetch-Site: same-origin` and an `Origin` of this site, whenever the browser sends them.

Anything else gets `403 forbidden`. A request with an `Authorization` header (the apps) is judged by that header alone, never by a cookie.

### Email confirmation

Password accounts confirm their email before they can add a restaurant, so nobody can register with a restaurant's address and run its menus. Google and Apple accounts arrive with a verified email. The link is sent the first time it's needed (adding a restaurant), not on sign-up, so guest-app users never get one. A password reset also confirms the email, since its link reached the same inbox.

### Editing on two devices

Every draft has a `draftVersion`. Saves send the version they started from; if the draft changed since (on the phone, on another tab, or by a scan), the save is refused with `draft_changed` and the newer copy is loaded, instead of one device silently overwriting the other. Older app builds that send no version still save as before.

### Change log

Every change to a restaurant is recorded in `restaurant_changes`: who, from the app or the website, the request's method and path (IDs only), and when. It is kept for 180 days and deleted with the restaurant. Use it to spot and investigate a misused account.

### Caching

API answers are sent with `Cache-Control: no-store`, so no browser or shared cache keeps one owner's data.
