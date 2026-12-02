import styles from "./page.module.css";

/** "Open in Roamenu" plus store links, when configured. */
export function AppLinks({ shareId, label }: { shareId?: string; label: string }) {
  const appScheme = process.env.NEXT_PUBLIC_ROAMENU_APP_SCHEME?.trim() || "roamenu";
  const appUrl = shareId ? `${appScheme}://menu/${encodeURIComponent(shareId)}` : `${appScheme}://`;
  const iosAppStoreUrl = process.env.NEXT_PUBLIC_IOS_APP_STORE_URL?.trim();
  const androidPlayStoreUrl = process.env.NEXT_PUBLIC_ANDROID_PLAY_STORE_URL?.trim();

  return (
    <div className={styles.appLinks}>
      <a className={styles.openButton} href={appUrl}>{label}</a>
      {iosAppStoreUrl || androidPlayStoreUrl ? (
        <nav className={styles.installLinks} aria-label="Install Roamenu">
          {iosAppStoreUrl ? <a href={iosAppStoreUrl}>App Store</a> : null}
          {androidPlayStoreUrl ? <a href={androidPlayStoreUrl}>Google Play</a> : null}
        </nav>
      ) : null}
    </div>
  );
}
