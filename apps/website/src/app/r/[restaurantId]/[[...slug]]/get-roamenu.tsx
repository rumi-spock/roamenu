import Link from "next/link";
import styles from "./page.module.css";

/** Store links for the Roamenu app, or the Roamenu home page until the store links are configured. */
export function GetRoamenu({ label }: { label: string }) {
  const iosAppStoreUrl = process.env.NEXT_PUBLIC_IOS_APP_STORE_URL?.trim();
  const androidPlayStoreUrl = process.env.NEXT_PUBLIC_ANDROID_PLAY_STORE_URL?.trim();
  if (!iosAppStoreUrl && !androidPlayStoreUrl) {
    return <Link className={styles.getApp} href="/">{label}</Link>;
  }
  return (
    <nav className={styles.storeLinks} aria-label={label}>
      {iosAppStoreUrl ? <a className={styles.getApp} href={iosAppStoreUrl}>App Store</a> : null}
      {androidPlayStoreUrl ? <a className={styles.getApp} href={androidPlayStoreUrl}>Google Play</a> : null}
    </nav>
  );
}
