import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Roamenu",
  description: "Understand what you are ordering.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
