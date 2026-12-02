import styles from "./page.module.css";

export default function Home() {
  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <p className={styles.eyebrow}>ROAMENU</p>
        <h1>Menus made easier to understand.</h1>
        <p className={styles.description}>Roamenu is a mobile app for scanning menus, translating dishes, and hearing original names aloud.</p>
        <p className={styles.note}>Open a shared menu link on your phone to continue in the Roamenu app.</p>
      </main>
    </div>
  );
}
