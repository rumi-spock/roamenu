# Roamenu

Roamenu scans a restaurant menu with the phone camera, translates every dish, explains ingredients and possible allergens, and highlights dishes that may not suit the diner's food preferences. Scanned menus can be shared as a link or QR code.

The product name is provisional.

## Repository

| Folder | What it is |
|---|---|
| `apps/roamenu` | The consumer app (Expo / React Native, iOS and Android) |
| `apps/website` | The website and API (Next.js on Vercel): sign-in, profiles, menu scanning, share links, shared-menu pages, legal pages |
| `apps/roamenu-biz` | Roamenu Biz, the app for restaurant owners: their menus, translated for guests (see `docs/restaurants.md`) |
| `packages/contracts` | Types, validation, language lists and error codes shared by the website and apps |
| `packages/shared-utils` | App text in 32 languages, language options and brand colours |
| `docs/` | Architecture, API, environment, development and release guides, and the roadmap |

npm workspaces install everything from the root with one lockfile.

## Quick start

```sh
npm install                       # once, from the repository root
npm run website                   # website and API on http://localhost:3001
npm run app                       # Metro for the consumer app, in a second terminal
```

The app needs `EXPO_PUBLIC_API_URL` in `apps/roamenu/.env.local`, pointing at your computer's address and port 3001 (for example `http://192.168.1.10:3001`). See [docs/development.md](docs/development.md) for phone builds, environment files and tests.

## Documentation

- [Architecture](docs/architecture.md): how the parts fit together
- [API](docs/api.md): routes, sign-in, error codes and limits
- [Environment](docs/environment.md): every setting, per environment
- [Development](docs/development.md): local setup, phone builds and tests
- [Release](docs/release.md): deploying the website and releasing the app
- [Roadmap](docs/roadmap.md): what is done and what is next

Run every check with `npm run check` from the root.
