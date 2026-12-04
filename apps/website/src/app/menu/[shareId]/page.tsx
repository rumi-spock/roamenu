import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { dishImageSearchUrl, dishPhotoQuery, formatMenuPrice, type SharedMenuItem } from "@roamenu/contracts";
import { getAppText, type AppText } from "@roamenu/shared-utils/app-text";
import { groupMenuItems, isPlausibleShareId, pageLanguage, preferredLocale, textDirection } from "@/lib/shared-menu-view";
import { getMenuShare } from "@/services/menu-share-store";
import { AppLinks } from "./app-links";
import styles from "./page.module.css";

type SharedMenuPageProps = {
  params: Promise<{ shareId: string }>;
};

// Shared menus are private links: keep them out of search engines.
export async function generateMetadata(): Promise<Metadata> {
  const text = getAppText(pageLanguage((await headers()).get("accept-language")));
  return { title: `${text.sharedMenu} · Roamenu`, robots: { index: false, follow: false } };
}

export default async function SharedMenuPage({ params }: SharedMenuPageProps) {
  const { shareId } = await params;
  if (!isPlausibleShareId(shareId)) notFound();
  const menu = await getMenuShare(shareId);
  if (!menu) notFound();

  // The page speaks the visitor's language; the dishes stay in the language they were shared in.
  const acceptLanguage = (await headers()).get("accept-language");
  const language = pageLanguage(acceptLanguage);
  const text = getAppText(language);
  const locale = preferredLocale(acceptLanguage);
  const groups = groupMenuItems(menu, text.otherDishes);
  const hasAllergens = menu.items.some((item) => item.allergens.length > 0);
  const dishCount = menu.items.filter((item) => !item.isSetMenu).length;

  return (
    <main className={styles.page} lang={language} dir={textDirection(language)}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>ROAMENU</p>
        <h1>{text.sharedMenu}</h1>
        <p className={styles.summary}>
          {dishCount} {text.scannedItems}
        </p>
        <AppLinks shareId={shareId} label={text.openInApp} />
      </header>

      {hasAllergens ? (
        <p className={styles.notice} role="note">
          {text.allergyDisclaimer}
        </p>
      ) : null}

      {groups.map((group, groupIndex) => (
        <section key={groupIndex} className={styles.section} aria-label={group.heading ?? "Dishes"}>
          {group.heading ? <h2 dir="auto">{group.heading}</h2> : null}
          <ul className={styles.items}>
            {group.items.map((item) => item.isSetMenu
              ? <SetMenuRow key={item.id} item={item} currency={menu.currency} locale={locale} />
              : <MenuItemRow key={item.id} item={item} sections={menu.sections} currency={menu.currency} locale={locale} text={text} language={language} />)}
          </ul>
        </section>
      ))}

      <footer className={styles.footer}>
        {text.sharedLinkFooter} {text.photosNoticeMessage}
      </footer>
    </main>
  );
}

/** A set menu (one price for several courses), shown as a heading over the dishes that follow it. */
function SetMenuRow({ item, currency, locale }: { item: SharedMenuItem; currency: string | null; locale: string }) {
  return (
    <li className={styles.setMenu}>
      <div className={styles.itemHeading}>
        <h3 dir="auto">{item.translatedName}</h3>
        {item.priceMinor !== null ? (
          <span className={styles.price}>{formatMenuPrice(item.priceMinor, currency, locale)}</span>
        ) : null}
      </div>
      {item.originalName !== item.translatedName ? <p className={styles.original} dir="auto">{item.originalName}</p> : null}
      {item.description ? <p className={styles.description} dir="auto">{item.description}</p> : null}
    </li>
  );
}

function MenuItemRow({ item, sections, currency, locale, text, language }: { item: SharedMenuItem; sections: string[]; currency: string | null; locale: string; text: AppText; language: string }) {
  const showOriginal = item.originalName !== item.translatedName;
  return (
    <li className={styles.item}>
      <div className={styles.itemHeading}>
        <h3 dir="auto">
          {item.number ? <span className={styles.number}>{item.number}</span> : null}
          {item.translatedName}
        </h3>
        {item.priceMinor !== null ? (
          <span className={styles.price}>{formatMenuPrice(item.priceMinor, currency, locale)}</span>
        ) : null}
      </div>
      <p className={styles.original} dir="auto">
        {showOriginal ? item.originalName : null}
        {showOriginal && item.pronunciation ? " · " : null}
        {item.pronunciation ? <span className={styles.pronunciation}>{item.pronunciation}</span> : null}
        {/* A Google Images search for the dish (see dishPhotoQuery), unless the menu pictures it. */}
        {item.hasPhoto ? null : (
        <a className={styles.photosLink} href={dishImageSearchUrl(dishPhotoQuery(item, sections), language)} target="_blank" rel="noopener noreferrer">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
            <path d="M3 15l5-4 4 3 3-2 6 5" />
          </svg>
          {text.photos}
        </a>
        )}
      </p>
      {item.description ? <p className={styles.description} dir="auto">{item.description}</p> : null}
      {item.allergens.length > 0 ? (
        <p className={styles.allergens}>
          <span className={styles.allergenLabel}>{text.allergens}</span>
          {item.allergens.map((allergen, index) => (
            <span key={index} className={styles.allergen} dir="auto">{allergen}</span>
          ))}
        </p>
      ) : null}
    </li>
  );
}
