# Roamenu Website

Public handoff site and standalone API for Roamenu: shared menu pages, legal pages, and the API the mobile app uses for sign-in, profiles, menu scanning, and share links.

## Local development

```bash
npm install
npm run dev
```

The local website and API run at `http://localhost:3001`.

Copy `.env.example` to `.env.local` when configuring the native app scheme, mobile token secret, database, or local CORS origins.

The mobile app should use `EXPO_PUBLIC_API_URL=http://192.168.1.173:3001` for phone testing.

Add `GEMINI_API_KEY` or `OPENAI_API_KEY` to `.env.local` to enable real menu scans. Without a configured provider, `/api/menu-scan` intentionally returns a JSON `503` configuration error.

Set `MENU_SCAN_IMAGE_BOUNDS_ENABLED=1` to request per-item image coordinates and enable the mobile `On image` view. Leave it set to `0` to reduce scan output tokens and use list-only results.

Available API routes:

- `GET /api/health`
- `POST /api/mobile-auth/mock`
- `POST /api/mobile-auth/password/register`
- `POST /api/mobile-auth/password/login`

## Vercel

Use the project root as the Vercel root directory and set:

```text
NEXT_PUBLIC_ROAMENU_APP_SCHEME=roamenu
# Add the published native app URLs for the no-app-installed fallback.
NEXT_PUBLIC_IOS_APP_STORE_URL=https://apps.apple.com/app/your-app-id
NEXT_PUBLIC_ANDROID_PLAY_STORE_URL=https://play.google.com/store/apps/details?id=your.package.name
```

The mobile app should use the deployed site origin as `EXPO_PUBLIC_PUBLIC_SITE_URL`.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3001](http://localhost:3001) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
