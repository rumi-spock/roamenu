"use client";

import { canChangeRestaurants, type AccountAccess, type AccountUsage, type Restaurant, type RestaurantMenu } from "@roamenu/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { errorText, formatDate, formatText, ownerApi, ownerSignInPath, type OwnerText } from "./owner-client";
import styles from "./owner.module.css";

type Details = { restaurant: Restaurant; menus: RestaurantMenu[]; access: AccountAccess; usage: AccountUsage };
type Props = { text: OwnerText; language: string; displayName: string };

const day = 24 * 60 * 60 * 1000;

function planLine(text: OwnerText, access: AccountAccess, language: string): string {
  const date = (iso: string | null) => formatDate(iso, language);
  const endsAt = access.endsAt ? Date.parse(access.endsAt) : null;
  if (access.status === "trial") return formatText(text.planTrial, { date: date(access.endsAt) });
  if (access.status === "active") return formatText(text.planActive, { date: date(access.endsAt) });
  if (access.status === "grace" && endsAt) return formatText(text.planGrace, { date: date(new Date(endsAt + 30 * day).toISOString()) });
  // Restaurants are deleted 60 days after the trial or subscription ends.
  return endsAt
    ? `${text.planOffline} ${formatText(text.planOfflineDeletion, { date: date(new Date(endsAt + 60 * day).toISOString()) })}`
    : text.planOffline;
}

export function OwnerHome({ text, language, displayName }: Props) {
  const [details, setDetails] = useState<Details | null>(null);
  const [noRestaurant, setNoRestaurant] = useState(false);
  const [menuName, setMenuName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const load = useCallback(async () => {
    const list = await ownerApi<{ restaurants: Restaurant[] }>("GET", "/api/restaurants");
    if (!list.ok) return setError(errorText(text, list));
    const restaurant = list.restaurants[0];
    if (!restaurant) return setNoRestaurant(true);
    const result = await ownerApi<Details>("GET", `/api/restaurants/${restaurant.id}`);
    if (result.ok) setDetails(result);
    else setError(errorText(text, result));
  }, [text]);

  useEffect(() => {
    // Loads once the page is in the browser; the API checks the session on every request.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function addMenu(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!details || !menuName.trim()) return setError(text.nameRequired);
    setBusy(true);
    setError("");
    const result = await ownerApi<{ menu: RestaurantMenu }>("POST", `/api/restaurants/${details.restaurant.id}/menus`, { name: menuName.trim() });
    setBusy(false);
    if (!result.ok) return setError(errorText(text, result));
    router.push(`/owner/r/${details.restaurant.id}/menus/${result.menu.id}`);
  }

  async function signOut(everywhere: boolean) {
    if (everywhere && !window.confirm(text.signOutEverywhereConfirm)) return;
    setBusy(true);
    await ownerApi("POST", everywhere ? "/api/web-auth/sign-out-everywhere" : "/api/web-auth/sign-out");
    router.replace(ownerSignInPath);
    router.refresh();
  }

  const account = (
    <section className={styles.card}>
      <h2 className={styles.cardTitle}>{text.account}</h2>
      {displayName ? <p className={styles.muted}>{formatText(text.signedInAs, { name: displayName })}</p> : null}
      <p className={styles.muted}>{text.appOnlyHint}</p>
      <div className={styles.inline}>
        <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => void signOut(false)}>
          {text.signOut}
        </button>
        <button className={styles.dangerButton} type="button" disabled={busy} onClick={() => void signOut(true)}>
          {text.signOutEverywhere}
        </button>
      </div>
      <p className={styles.muted}>{text.signOutEverywhereHint}</p>
    </section>
  );

  if (noRestaurant) {
    return (
      <main className={styles.main}>
        <section className={styles.card}>
          <h1 className={styles.title}>{text.createRestaurantTitle}</h1>
          <p className={styles.muted}>{text.noRestaurantWeb}</p>
        </section>
        {account}
      </main>
    );
  }
  if (!details) {
    return (
      <main className={styles.main}>
        {error ? <p className={styles.error} role="alert">{error}</p> : <p className={styles.muted}>{text.loading}</p>}
      </main>
    );
  }

  const { restaurant, menus, access, usage } = details;
  const canChange = canChangeRestaurants(access);
  return (
    <main className={styles.main}>
      <h1 className={styles.title}>{restaurant.name}</h1>

      <section className={styles.card}>
        <p className={canChange ? styles.muted : styles.warning}>{planLine(text, access, language)}</p>
        {usage.periodEndsAt ? (
          <p className={styles.muted}>
            {formatText(text.usage, {
              uploadsUsed: usage.uploadsUsed,
              uploadsLimit: usage.uploadsLimit,
              editsUsed: usage.editsUsed,
              editsLimit: usage.editsLimit,
              languageChangesUsed: usage.languageChangesUsed,
              languageChangesLimit: usage.languageChangesLimit,
              date: formatDate(usage.periodEndsAt, language),
            })}
          </p>
        ) : null}
        <a className={styles.linkButton} href={`/r/${restaurant.id}/${restaurant.slug}`} target="_blank" rel="noopener noreferrer">
          {text.openGuestPage}
        </a>
      </section>

      <section className={styles.card}>
        <h2 className={styles.cardTitle}>{text.menus}</h2>
        {menus.length === 0 ? <p className={styles.muted}>{text.noMenus}</p> : null}
        <div className={styles.list}>
          {menus.map((menu) => (
            <Link key={menu.id} className={styles.row} href={`/owner/r/${restaurant.id}/menus/${menu.id}`}>
              <span className={styles.rowTitle}>{menu.name}</span>
              <span className={styles.rowMeta}>{formatDate(menu.updatedAt, language)}</span>
            </Link>
          ))}
        </div>
        {canChange ? (
          <form className={styles.inline} onSubmit={(event) => void addMenu(event)}>
            <input
              className={styles.input}
              value={menuName}
              onChange={(event) => setMenuName(event.target.value)}
              placeholder={text.menuNamePlaceholder}
              aria-label={text.addMenu}
              maxLength={80}
            />
            <button className={styles.button} type="submit" disabled={busy}>
              {text.addMenu}
            </button>
          </form>
        ) : null}
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
      </section>

      {account}
    </main>
  );
}
