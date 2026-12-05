import type { NextConfig } from "next";

// The Content Security Policy is set per request in src/proxy.ts, because it carries a fresh nonce.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Also covered by the CSP's frame-ancestors; kept for older browsers.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  // Browsers that have seen the site once only ever use HTTPS for it, for two years. Ignored on http://localhost.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  // Workspace packages are TypeScript source, so Next.js compiles them.
  transpilePackages: ["@roamenu/contracts", "@roamenu/shared-utils"],
  // PDF menus: pdf.js loads its workers and decoders at run time, and the canvas package is native.
  serverExternalPackages: ["unpdf", "@napi-rs/canvas"],
  cacheComponents: false,
  headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
