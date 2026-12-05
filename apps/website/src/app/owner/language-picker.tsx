"use client";

import { useRouter } from "next/navigation";
import styles from "./owner.module.css";

type Props = { label: string; language: string; options: Array<{ code: string; label: string }> };

/** Remembers the owner's language in a cookie (lib/owner-session.ts) and redraws the page in it. */
export function LanguagePicker({ label, language, options }: Props) {
  const router = useRouter();
  return (
    <select
      className={styles.languageSelect}
      aria-label={label}
      value={language}
      onChange={(event) => {
        document.cookie = `roamenu_owner_language=${encodeURIComponent(event.target.value)}; path=/; max-age=31536000; samesite=lax`;
        router.refresh();
      }}
    >
      {options.map((option) => (
        <option key={option.code} value={option.code}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
