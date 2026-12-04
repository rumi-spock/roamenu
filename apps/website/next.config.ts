import type { NextConfig } from "next";

const isDevelopment = process.env.NODE_ENV === "development";

// Report-only for now: browsers log violations to the console without blocking anything.
// Once the pages run cleanly with it, rename the header to Content-Security-Policy to enforce it.
// Inline scripts are allowed because the static pages don't use nonces (see the Next.js CSP guide).
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // frame-ancestors is not honoured in report-only mode, so X-Frame-Options enforces it meanwhile.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Content-Security-Policy-Report-Only", value: contentSecurityPolicy },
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
