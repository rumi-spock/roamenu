# Roamenu website and API

The Next.js project behind `https://roamenu.vercel.app`: the API the apps use (sign-in, profiles, menu scanning, share links), shared-menu pages and legal pages.

```sh
npm install          # from the repository root
npm run dev          # in this folder: http://localhost:3001
npm run db:migrate   # after setting DATABASE_URL, and whenever a migration is added
```


See the repository's `docs/` folder for the [API](../../docs/api.md), [environment settings](../../docs/environment.md), [development](../../docs/development.md) and [release](../../docs/release.md) guides. Read `AGENTS.md` before changing Next.js code.
