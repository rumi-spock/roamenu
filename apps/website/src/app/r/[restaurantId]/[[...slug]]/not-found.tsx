import { headers } from "next/headers";
import { getAppText } from "@roamenu/shared-utils/app-text";
import { pageLanguage, textDirection } from "@/lib/shared-menu-view";
import { GetRoamenu } from "./get-roamenu";
import styles from "./page.module.css";

/** Unknown restaurants, and restaurants whose subscription ended more than 30 days ago. Status 404. */
export default async function GuestMenuNotFound() {
  const language = pageLanguage((await headers()).get("accept-language"));
  const text = getAppText(language);
  return (
    <main className={styles.page} lang={language} dir={textDirection(language)}>
      <header className={`${styles.header} ${styles.headerAlone}`}>
        <p className={styles.eyebrow}>ROAMENU</p>
        <h1>{text.guestMenuUnavailableTitle}</h1>
        <p className={styles.summary}>{text.guestMenuUnavailableMessage}</p>
      </header>
      <footer className={styles.footer}>
        <p>{text.guestMenuAppPromo}</p>
        <GetRoamenu label={text.guestMenuGetApp} />
      </footer>
    </main>
  );
}
