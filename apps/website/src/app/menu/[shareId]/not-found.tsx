import { AppLinks } from "./app-links";
import styles from "./page.module.css";

export default function SharedMenuNotFound() {
  return (
    <main className={styles.page}>
      <header className={`${styles.header} ${styles.headerAlone}`}>
        <p className={styles.eyebrow}>ROAMENU</p>
        <h1>This menu link has expired</h1>
        <p className={styles.summary}>
          Shared menus last 7 days. Ask the person who sent it to share the menu again, or scan it yourself with Roamenu.
        </p>
        <AppLinks />
      </header>
    </main>
  );
}
