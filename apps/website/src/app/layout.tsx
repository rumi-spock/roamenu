import type { Metadata } from "next";
import { connection } from "next/server";
import "./globals.css";

export const metadata: Metadata = {
  title: "Roamenu",
  description: "Understand what you are ordering.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Every page renders per request, so Next.js can give its scripts the request's CSP nonce (src/proxy.ts).
  await connection();
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
