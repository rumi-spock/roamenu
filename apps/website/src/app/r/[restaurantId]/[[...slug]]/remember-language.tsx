"use client";

import { useEffect } from "react";
import { guestLanguageCookie } from "@/lib/guest-menu-view";

/** Remembers a language the guest picked, for a year, on restaurant pages only. */
export function RememberLanguage({ language }: { language: string }) {
  useEffect(() => {
    document.cookie = `${guestLanguageCookie}=${encodeURIComponent(language)}; path=/r; max-age=31536000; samesite=lax`;
  }, [language]);
  return null;
}
