import type { Metadata } from "next";
import { bizTextFor } from "@roamenu/shared-utils/biz-text";
import { languageOptions } from "@roamenu/shared-utils/translations";
import { ownerLanguage } from "@/lib/owner-session";
import { textDirection } from "@/lib/shared-menu-view";
import { LanguagePicker } from "./language-picker";
import styles from "./owner.module.css";

// The owner pages: restaurant owners manage their menus here as in Roamenu Biz (docs/web-owner-pages.md).
export const metadata: Metadata = {
  title: "Roamenu Biz",
  robots: { index: false, follow: false },
  referrer: "strict-origin-when-cross-origin",
};

export default async function OwnerLayout({ children }: LayoutProps<"/owner">) {
  const language = await ownerLanguage();
  const text = bizTextFor(language);
  return (
    <div className={styles.shell} lang={language} dir={textDirection(language)}>
      <header className={styles.header}>
        <span className={styles.brand}>{text.appName}</span>
        <LanguagePicker
          label={text.appLanguage}
          language={language}
          options={languageOptions.map((option) => ({ code: option.code, label: option.label }))}
        />
      </header>
      {children}
    </div>
  );
}
