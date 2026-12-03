import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { displayDietaryTags, formatMenuPrice, type GuestRestaurant, type MenuScanLanguage } from "@roamenu/contracts";
import { getAppText, type AppText } from "@roamenu/shared-utils/app-text";
import { dietaryLabel } from "@roamenu/shared-utils/dietary-labels";
import { languageOptions } from "@roamenu/shared-utils/translations";
import {
  chooseGuestLanguage,
  guestLanguageCookie,
  guestMenuHref,
  isPlausibleRestaurantId,
  offeredLanguages,
  requestedLanguage,
  viewPublishedMenu,
  type GuestDish,
} from "@/lib/guest-menu-view";
import { textDirection } from "@/lib/shared-menu-view";
import { getCachedGuestRestaurant } from "@/services/guest-restaurant-cache";
import { RememberLanguage } from "./remember-language";
import { GetRoamenu } from "./get-roamenu";
import styles from "./page.module.css";

// A restaurant's public menu, opened from the QR code on its tables: /r/:id, or /r/:id/:slug.

type GuestMenuPageProps = {
  params: Promise<{ restaurantId: string; slug?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function single(value: string | string[] | undefined): string | null {
  return typeof value === "string" ? value : null;
}

async function loadRestaurant(restaurantId: string): Promise<GuestRestaurant> {
  if (!isPlausibleRestaurantId(restaurantId)) notFound();
  const guest = await getCachedGuestRestaurant(restaurantId);
  if (!guest) notFound();
  return guest;
}

async function pageLanguage(guest: GuestRestaurant, requested: string | null): Promise<MenuScanLanguage> {
  return chooseGuestLanguage(guest.restaurant, {
    requested,
    cookie: (await cookies()).get(guestLanguageCookie)?.value,
    acceptLanguage: (await headers()).get("accept-language"),
  });
}

export async function generateMetadata({ params, searchParams }: GuestMenuPageProps): Promise<Metadata> {
  const { restaurantId } = await params;
  // The page itself answers unknown restaurants with not-found.tsx.
  const guest = isPlausibleRestaurantId(restaurantId) ? await getCachedGuestRestaurant(restaurantId) : null;
  if (!guest) return { title: "Roamenu", robots: { index: false, follow: false } };
  const query = await searchParams;
  const language = await pageLanguage(guest, single(query.lang));
  const menuId = single(query.menu);
  const { restaurant } = guest;
  const languages = Object.fromEntries(
    offeredLanguages(restaurant).map((code) => [code, guestMenuHref(restaurant, { language: code, menuId })]),
  );
  return {
    title: `${restaurant.name} · Roamenu`,
    // Each language has its own address, so search engines can list the menu in every language.
    alternates: { canonical: guestMenuHref(restaurant, { language, menuId }), languages },
  };
}

export default async function GuestMenuPage({ params, searchParams }: GuestMenuPageProps) {
  const { restaurantId, slug } = await params;
  const query = await searchParams;
  const guest = await loadRestaurant(restaurantId);
  const { restaurant, menus } = guest;
  const requested = single(query.lang);
  const menuId = single(query.menu);

  // An old readable address (the restaurant was renamed) moves to the current one.
  if (slug && (slug.length !== 1 || slug[0] !== restaurant.slug)) {
    redirect(guestMenuHref(restaurant, { language: requestedLanguage(restaurant, requested) ?? undefined, menuId }));
  }

  const language = await pageLanguage(guest, requested);
  const text = getAppText(language);
  const menu = menus.find((candidate) => candidate.id === menuId) ?? menus[0];
  const view = menu ? viewPublishedMenu(menu, language, restaurant.sourceLanguage) : null;
  const offered = offeredLanguages(restaurant);
  const current = languageOptions.find((option) => option.code === language);

  return (
    <main className={styles.page} lang={language} dir={textDirection(language)}>
      {requestedLanguage(restaurant, requested) ? <RememberLanguage language={language} /> : null}
      <header className={styles.header}>
        <p className={styles.eyebrow}>ROAMENU</p>
        <h1 dir="auto">{restaurant.name}</h1>

        {offered.length > 1 ? (
          <details className={styles.languages}>
            <summary>
              <span className={styles.languagesLabel}>{text.guestMenuLanguage}</span>
              {current ? `${current.flag} ${current.label}` : language}
            </summary>
            <ul>
              {offered.map((code) => {
                const option = languageOptions.find((candidate) => candidate.code === code);
                return (
                  <li key={code}>
                    <a
                      href={guestMenuHref(restaurant, { language: code, menuId: menu?.id })}
                      hrefLang={code}
                      lang={code}
                      aria-current={code === language ? "true" : undefined}
                    >
                      {option ? `${option.flag} ${option.label}` : code}
                    </a>
                  </li>
                );
              })}
            </ul>
          </details>
        ) : null}

        {menus.length > 1 ? (
          <nav className={styles.menuTabs} aria-label={restaurant.name}>
            {menus.map((candidate) => {
              const name = language === restaurant.sourceLanguage ? candidate.name : candidate.translations[language]?.menuName ?? candidate.name;
              return (
                <a
                  key={candidate.id}
                  href={guestMenuHref(restaurant, { language: requested ? language : undefined, menuId: candidate.id })}
                  aria-current={candidate.id === menu?.id ? "page" : undefined}
                  dir="auto"
                >
                  {name}
                </a>
              );
            })}
          </nav>
        ) : null}
      </header>

      {!menu || !view ? (
        <p className={styles.summary}>{text.guestMenuEmpty}</p>
      ) : (
        <>
          {menus.length === 1 ? <h2 className={styles.menuName} dir="auto">{view.name}</h2> : null}
          {view.hasUntranslated ? <p className={styles.notice} role="note">{text.guestMenuNotTranslated}</p> : null}
          {view.hasTags ? <p className={styles.notice} role="note">{text.guestMenuAllergyNote}</p> : null}

          {view.groups.map((group) => (
            <section key={group.id ?? "first"} className={styles.section} aria-label={group.heading ?? view.name}>
              {group.heading ? <h3 className={styles.heading} dir="auto">{group.heading}</h3> : null}
              <ul className={styles.items}>
                {group.dishes.map((dish) => (
                  <DishRow key={dish.id} dish={dish} currency={restaurant.currency} language={language} text={text} />
                ))}
              </ul>
            </section>
          ))}
        </>
      )}

      <footer className={styles.footer}>
        <p>{text.guestMenuAppPromo}</p>
        <GetRoamenu label={text.guestMenuGetApp} />
      </footer>
    </main>
  );
}

function DishRow({ dish, currency, language, text }: { dish: GuestDish; currency: string | null; language: MenuScanLanguage; text: AppText }) {
  const tags = displayDietaryTags(dish.tags);
  return (
    <li className={dish.isSetMenu ? styles.setMenu : styles.item}>
      <div className={styles.itemHeading}>
        <h4 dir="auto">
          {dish.number ? <span className={styles.number}>{dish.number}</span> : null}
          {dish.name}
        </h4>
        {dish.priceMinor !== null ? <span className={styles.price}>{formatMenuPrice(dish.priceMinor, currency, language)}</span> : null}
      </div>
      {dish.originalName || dish.pronunciation ? (
        <p className={styles.original} dir="auto">
          {dish.originalName}
          {dish.originalName && dish.pronunciation ? " · " : null}
          {dish.pronunciation ? <span className={styles.pronunciation}>{dish.pronunciation}</span> : null}
        </p>
      ) : null}
      {dish.description ? <p className={styles.description} dir="auto">{dish.description}</p> : null}
      {tags.length > 0 ? (
        <p className={styles.allergens}>
          <span className={styles.allergenLabel}>{text.allergens}</span>
          {tags.map((tag) => (
            <span key={tag} className={styles.allergen}>{dietaryLabel(tag, language)}</span>
          ))}
        </p>
      ) : null}
    </li>
  );
}
