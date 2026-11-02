import type { Metadata } from "next";
import styles from "./page.module.css";

type MenuHandoffProps = {
  params: Promise<{ shareId: string }>;
};

export const metadata: Metadata = {
  title: "Open menu in Roamenu",
  description: "Continue viewing this shared menu in the Roamenu app.",
};

export default async function MenuHandoff({ params }: MenuHandoffProps) {
  const { shareId } = await params;
  const appScheme = process.env.NEXT_PUBLIC_ROAMENU_APP_SCHEME?.trim() || "roamenu";
  const appUrl = `${appScheme}://menu/${encodeURIComponent(shareId)}`;

  return (
    <main className={styles.page}>
      <section className={styles.panel} aria-labelledby="handoff-title">
        <p className={styles.eyebrow}>ROAMENU</p>
        <h1 id="handoff-title">Your menu is ready.</h1>
        <p className={styles.description}>Continue in the Roamenu mobile app to read the shared menu.</p>
        <a className={styles.openButton} href={appUrl}>Open in Roamenu</a>
        <p className={styles.fallback}>If the app does not open, install Roamenu on your phone and return to this link.</p>
      </section>
    </main>
  );
}
