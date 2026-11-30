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
  const iosAppStoreUrl = process.env.NEXT_PUBLIC_IOS_APP_STORE_URL?.trim();
  const androidPlayStoreUrl = process.env.NEXT_PUBLIC_ANDROID_PLAY_STORE_URL?.trim();

  return (
    <main className={styles.page}>
      <section className={styles.panel} aria-labelledby="handoff-title">
        <p className={styles.eyebrow}>ROAMENU</p>
        <h1 id="handoff-title">Your menu is ready.</h1>
        <p className={styles.description}>Continue in the Roamenu mobile app to read the shared menu.</p>
        <a className={styles.openButton} href={appUrl}>Open in Roamenu</a>
        <p className={styles.fallback}>If Roamenu is not installed, install the app and open this link again.</p>
        {iosAppStoreUrl || androidPlayStoreUrl ? <nav className={styles.installLinks} aria-label="Install Roamenu">
          {iosAppStoreUrl ? <a href={iosAppStoreUrl}>Install on the App Store</a> : null}
          {androidPlayStoreUrl ? <a href={androidPlayStoreUrl}>Install on Google Play</a> : null}
        </nav> : null}
      </section>
    </main>
  );
}
