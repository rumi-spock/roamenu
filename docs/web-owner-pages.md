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

### Signing in

Owners sign in with the same three ways as in the apps, to the same accounts:

- **Email and password** (`/api/web-auth/password/*`), with the apps' attempt limits (shared, so using both doesn't double an attacker's guesses) and generic errors that never say whether an email has an account. Lockouts are deliberately not used: an attacker could use them to lock real owners out.
- **Google** and **Apple**, as redirects handled on the server, so no third-party scripts run on our pages. A random `state` (and Google's PKCE verifier) in a 10-minute HttpOnly cookie ties the answer to the browser that started, and the ID token must carry our nonce. Google signs in `google-<sub>` and Apple `apple-<sub>`, as the apps do. Apple needs HTTPS and a registered domain, so try it on a preview deployment; locally, use mock sign-in. Settings: `GOOGLE_WEB_CLIENT_SECRET` and `APPLE_WEB_SERVICES_ID` ([environment.md](environment.md)).
- **Mock sign-in** in development only (`ROAMENU_MOCK_AUTH=1`; refused in production whatever the setting, with a test for it).

Sign-in routes also require the web request headers, so another site can't sign a visitor in to an account of its choosing (login CSRF).

### Bots (Vercel BotID)

The password sign-in, sign-up and reset routes are protected by [Vercel BotID](https://vercel.com/docs/botid): `src/instrumentation-client.ts` adds an invisible proof to those requests from our pages, and `checkBotId()` refuses automated ones (`bot_detected`). Outside Vercel production it always answers "human". If BotID itself fails, the request goes ahead and the failure is logged (`web_auth_bot_check_failed`), so an outage can't lock every owner out; the rate limits still apply. Turn on **Deep Analysis** in the Vercel dashboard (Firewall > Rules) for stronger checks.

### Content Security Policy and other headers

- Every page gets an enforced CSP with a fresh nonce per request (`src/proxy.ts`): only Next.js's own scripts and scripts they load run, so even text that slipped through unescaped couldn't run as a script. All pages therefore render per request.
- `Strict-Transport-Security` (two years), `X-Frame-Options: DENY` and `frame-ancestors 'none'` (no framing, so no clickjacking), `nosniff`, a strict referrer policy and a restrictive `Permissions-Policy` are set in `next.config.ts`.

### Caching

API answers are sent with `Cache-Control: no-store`, so no browser or shared cache keeps one owner's data.
