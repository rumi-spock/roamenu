import { headers } from "next/headers";
import { getAppText } from "@roamenu/shared-utils/app-text";
import { pageLanguage, textDirection } from "@/lib/shared-menu-view";
import { AppLinks } from "./app-links";
import styles from "./page.module.css";

export default async function SharedMenuNotFound() {
  const language = pageLanguage((await headers()).get("accept-language"));
  const text = getAppText(language);
  return (
    <main className={styles.page} lang={language} dir={textDirection(language)}>
      <header className={`${styles.header} ${styles.headerAlone}`}>
        <p className={styles.eyebrow}>ROAMENU</p>
        <h1>{text.linkExpiredTitle}</h1>
        <p className={styles.summary}>{text.linkExpiredMessage}</p>
        <AppLinks label={text.openInApp} />
      </header>
    </main>
  );
}
