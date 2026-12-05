"use client";

import {
  canChangeRestaurants,
  type AccountAccess,
  type MenuDraft,
  type MenuDraftItem,
  type MenuDraftSection,
  type MenuTranslationStatus,
  type Restaurant,
  type RestaurantMenu,
  type TranslationSyncResult,
} from "@roamenu/contracts";
import {
  addItem,
  addSection,
  emptyItem,
  groupDraft,
  moveItem,
  moveSection,
  removeItem,
  removeSection,
  renameSection,
  updateItem,
} from "@roamenu/shared-utils/draft-editing";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { errorText, formatText, ownerApi, shrinkMenuPhoto, type ApiFailure, type OwnerText } from "../../../../owner-client";
import styles from "../../../../owner.module.css";
import { textDirection } from "@/lib/shared-menu-view";
import { DishPanel } from "./dish-panel";
import { HeadingPanel } from "./heading-panel";

type Props = { text: OwnerText; language: string; restaurantId: string; menuId: string };
type DraftAnswer = { menu: RestaurantMenu; draft: MenuDraft; draftVersion: number };
type ScanAnswer = DraftAnswer & { uploadId: string; pagesLeft: number; addedItems: number };
/** A choice waiting for the owner: replace or add scanned pages, or publish with missing translations. */
type Choice = { kind: "scan"; files: File[] } | { kind: "publish" } | null;

const priceFormat = (priceMinor: number | null, currency: string | null, language: string): string => {
  if (priceMinor === null) return "";
  if (!currency) return (priceMinor / 100).toFixed(2);
  try {
    const digits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
    return new Intl.NumberFormat(language, { style: "currency", currency }).format(priceMinor / 10 ** digits);
  } catch {
    return (priceMinor / 100).toFixed(2);
  }
};

export function MenuEditor({ text, language, restaurantId, menuId }: Props) {
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [access, setAccess] = useState<AccountAccess | null>(null);
  const [menu, setMenu] = useState<RestaurantMenu | null>(null);
  const [draft, setDraft] = useState<MenuDraft | null>(null);
  const [status, setStatus] = useState<MenuTranslationStatus | null>(null);
  const [editing, setEditing] = useState<{ item: MenuDraftItem; isNew: boolean } | null>(null);
  const [editingSection, setEditingSection] = useState<MenuDraftSection | null>(null);
  /** Older restaurants can have several menus, each with a name; a restaurant's only menu has none to show. */
  const [severalMenus, setSeveralMenus] = useState(false);
  const [choice, setChoice] = useState<Choice>(null);
  const [headingName, setHeadingName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const router = useRouter();
  /** The draftVersion of the copy on screen; saves are queued so each starts from the previous one's. */
  const draftVersion = useRef(0);
  const saves = useRef<Promise<unknown>>(Promise.resolve());
  const base = `/api/restaurants/${restaurantId}/menus/${menuId}`;

  const fail = useCallback((failure: ApiFailure) => setError(errorText(text, failure)), [text]);

  const loadStatus = useCallback(async () => {
    const result = await ownerApi<MenuTranslationStatus>("GET", `${base}/translations`);
    if (result.ok) setStatus(result);
  }, [base]);

  const loadDraft = useCallback(async () => {
    const result = await ownerApi<DraftAnswer>("GET", `${base}/draft`);
    if (!result.ok) return fail(result);
    draftVersion.current = result.draftVersion;
    setMenu(result.menu);
    setDraft(result.draft);
  }, [base, fail]);

  useEffect(() => {
    void (async () => {
      const details = await ownerApi<{ restaurant: Restaurant; access: AccountAccess; menus: RestaurantMenu[] }>("GET", `/api/restaurants/${restaurantId}`);
      if (!details.ok) return fail(details);
      setRestaurant(details.restaurant);
      setSeveralMenus(details.menus.length > 1);
      setAccess(details.access);
      await loadDraft();
      await loadStatus();
    })();
  }, [restaurantId, loadDraft, loadStatus, fail]);

  /**
   * Shows a change at once and saves it. When the menu changed elsewhere (the app, another tab), the
   * newer copy is loaded instead and the owner is told to make the change again.
   */
  const commit = async (next: MenuDraft): Promise<boolean> => {
    const previous = draft;
    setDraft(next);
    setError("");
    const save = saves.current.then(() => ownerApi<DraftAnswer>("PUT", `${base}/draft`, { ...next, baseVersion: draftVersion.current }));
    saves.current = save.catch(() => undefined);
    const result = await save;
    if (!result.ok) {
      if (result.code === "draft_changed") await loadDraft();
      else setDraft(previous);
      fail(result);
      return false;
    }
    draftVersion.current = result.draftVersion;
    void loadStatus();
    return true;
  };

  /** Uploads the chosen pages one by one as one upload: the first starts it, the rest join it. */
  const scan = async (files: File[], mode: "replace" | "append") => {
    setChoice(null);
    setError("");
    setNotice("");
    let uploadId: string | null = null;
    let added = 0;
    for (const [index, file] of files.entries()) {
      setBusy(formatText(text.scanningPage, { page: index + 1, pages: files.length }));
      let photo: Blob;
      try {
        photo = await shrinkMenuPhoto(file);
      } catch {
        setBusy(null);
        return setError(text.error_invalid_image);
      }
      const form = new FormData();
      form.append("menu", photo, "menu.jpg");
      form.append("mode", index === 0 ? mode : "append");
      if (uploadId) form.append("uploadId", uploadId);
      const result: Awaited<ReturnType<typeof ownerApi<ScanAnswer>>> = await ownerApi<ScanAnswer>("POST", `${base}/scan`, form);
      if (!result.ok) {
        setBusy(null);
        fail(result);
        break;
      }
      draftVersion.current = result.draftVersion;
      setDraft(result.draft);
      uploadId = result.uploadId;
      added += result.addedItems;
      if (result.pagesLeft === 0) break;
    }
    setBusy(null);
    if (added > 0) setNotice(formatText(text.scanAdded, { count: added }));
    void loadStatus();
  };

  const chooseFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []).slice(0, 10);
    event.target.value = "";
    if (files.length === 0) return;
    if (draft && draft.items.length > 0) setChoice({ kind: "scan", files });
    else void scan(files, "replace");
  };

  const sync = async (): Promise<boolean> => {
    setBusy(text.syncing);
    setError("");
    setNotice("");
    const result = await ownerApi<TranslationSyncResult>("POST", `${base}/sync`);
    setBusy(null);
    await loadStatus();
    if (!result.ok) {
      fail(result);
      return false;
    }
    const notes = [text.syncDone];
    if (result.charged === "upload") notes.push(text.syncUsedUpload);
    if (result.failedLanguages.length > 0) notes.push(formatText(text.syncPartial, { languages: result.failedLanguages.join(", ") }));
    setNotice(notes.join(" "));
    return result.failedLanguages.length === 0;
  };

  const publishNow = async () => {
    setChoice(null);
    setBusy(text.publishing);
    setError("");
    const result = await ownerApi("POST", `${base}/publish`);
    setBusy(null);
    if (result.ok) setNotice(text.published);
    else fail(result);
  };

  const publish = () => {
    if (!status || status.toTranslate === 0) void publishNow();
    else setChoice({ kind: "publish" });
  };

  const renameMenu = async () => {
    const name = window.prompt(text.renameMenu, menu?.name ?? "")?.trim();
    if (!name) return;
    const result = await ownerApi<{ menu: RestaurantMenu }>("PATCH", base, { name });
    if (result.ok) setMenu(result.menu);
    else fail(result);
  };

  const deleteMenu = async () => {
    if (!window.confirm(formatText(text.deleteMenuConfirm, { name: menu?.name ?? "" }))) return;
    const result = await ownerApi("DELETE", base);
    if (result.ok) router.push("/owner");
    else fail(result);
  };

  const addHeading = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft || !headingName.trim()) return;
    if (await commit(addSection(draft, headingName).draft)) setHeadingName("");
  };

  if (!draft || !menu || !restaurant || !access) {
    return (
      <main className={styles.main}>
        {error ? <p className={styles.error} role="alert">{error}</p> : <p className={styles.muted}>{text.loading}</p>}
        <Link className={styles.linkButton} href="/owner">
          {text.back}
        </Link>
      </main>
    );
  }

  const canChange = canChangeRestaurants(access);
  const working = busy !== null;
  const groups = groupDraft(draft);
  return (
    <main className={styles.main}>
      <div>
        <Link className={styles.linkButton} href="/owner">
          {textDirection(language) === "rtl" ? "→" : "←"} {restaurant.name}
        </Link>
        <h1 className={styles.title}>{severalMenus ? menu.name : text.yourMenu}</h1>
        {status ? (
          <p className={styles.muted}>
            {status.toTranslate > 0 ? formatText(text.toTranslate, { count: status.toTranslate }) : text.allTranslated}
            {status.editsNeeded > 0 ? ` ${formatText(text.editsNeeded, { count: status.editsNeeded })}` : ""}
            {status.needsReview > 0 ? ` ${formatText(text.needsReview, { count: status.needsReview })}` : ""}
          </p>
        ) : null}
      </div>

      {canChange ? (
        <div className={styles.toolbar}>
          <button className={styles.button} type="button" disabled={working} onClick={() => fileInput.current?.click()}>
            {text.choosePhotos}
          </button>
          <input ref={fileInput} className={styles.hiddenInput} type="file" accept="image/jpeg,image/png,image/webp,image/heic" multiple onChange={chooseFiles} />
          <button className={styles.secondaryButton} type="button" disabled={working || !status || status.toTranslate === 0} onClick={() => void sync()}>
            {text.sync}
          </button>
          <button className={styles.secondaryButton} type="button" disabled={working || draft.items.length === 0} onClick={publish}>
            {text.publish}
          </button>
          {severalMenus ? (
            <>
              <button className={styles.smallButton} type="button" disabled={working} onClick={() => void renameMenu()}>
                {text.renameMenu}
              </button>
              <button className={styles.smallButton} type="button" disabled={working} onClick={() => void deleteMenu()}>
                {text.deleteMenu}
              </button>
            </>
          ) : null}
        </div>
      ) : (
        <p className={styles.warning}>{text.error_subscription_required}</p>
      )}
      {canChange && (draft.items.length > 0 || draft.sections.length > 0) ? <p className={styles.muted}>{formatText(text.choosePhotosHint, { pages: 10 })}</p> : null}

      {choice?.kind === "scan" ? (
        <div className={styles.card} role="dialog" aria-label={text.replaceOrAddTitle}>
          <h2 className={styles.cardTitle}>{text.replaceOrAddTitle}</h2>
          <p className={styles.muted}>{text.replaceOrAddMessage}</p>
          <div className={styles.inline}>
            <button className={styles.button} type="button" onClick={() => void scan(choice.files, "append")}>
              {text.addToMenu}
            </button>
            <button className={styles.dangerButton} type="button" onClick={() => void scan(choice.files, "replace")}>
              {text.replace}
            </button>
            <button className={styles.linkButton} type="button" onClick={() => setChoice(null)}>
              {text.cancel}
            </button>
          </div>
        </div>
      ) : null}
      {choice?.kind === "publish" ? (
        <div className={styles.card} role="dialog" aria-label={text.publishMissingTitle}>
          <h2 className={styles.cardTitle}>{text.publishMissingTitle}</h2>
          <p className={styles.muted}>{text.publishMissingMessage}</p>
          <div className={styles.inline}>
            <button
              className={styles.button}
              type="button"
              onClick={() => {
                setChoice(null);
                void sync().then(() => publishNow());
              }}
            >
              {text.syncAndPublish}
            </button>
            <button className={styles.secondaryButton} type="button" onClick={() => void publishNow()}>
              {text.publishAnyway}
            </button>
            <button className={styles.linkButton} type="button" onClick={() => setChoice(null)}>
              {text.cancel}
            </button>
          </div>
        </div>
      ) : null}

      {busy ? <p className={styles.notice} role="status">{busy}</p> : null}
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      {notice && !busy ? <p className={styles.notice} role="status">{notice}</p> : null}

      <section className={styles.card}>
        {draft.items.length === 0 && draft.sections.length === 0 ? (
          <>
            <h2 className={styles.cardTitle}>{text.uploadMenuTitle}</h2>
            <p className={styles.muted}>{text.uploadMenuHint}</p>
          </>
        ) : null}
        {groups.map((group) => (
          <div key={group.section?.id ?? "_none"} className={styles.list}>
            <div className={styles.sectionHeader}>
              {group.section && canChange ? (
                <button className={`${styles.linkButton} ${styles.sectionName}`} type="button" onClick={() => setEditingSection(group.section)}>
                  {group.section.name}
                </button>
              ) : (
                <span className={styles.sectionName}>{group.section?.name ?? text.withoutHeading}</span>
              )}
              {canChange ? (
                <button className={styles.smallButton} type="button" onClick={() => setEditing({ item: emptyItem(group.section?.id ?? null), isNew: true })}>
                  {text.addDish}
                </button>
              ) : null}
            </div>
            {group.items.map((item) => (
              <button key={item.id} className={styles.row} type="button" disabled={!canChange} onClick={() => setEditing({ item, isNew: false })}>
                <span className={styles.rowMain}>
                  <span className={styles.rowTitle}>
                    {item.number ? `${item.number}. ` : ""}
                    {item.name}
                  </span>
                  {item.description ? <span className={styles.muted}>{item.description}</span> : null}
                </span>
                <span className={styles.rowMeta}>{priceFormat(item.priceMinor, restaurant.currency, language)}</span>
              </button>
            ))}
          </div>
        ))}
        {canChange ? (
          <form className={styles.inline} onSubmit={(event) => void addHeading(event)}>
            <input className={styles.input} value={headingName} onChange={(event) => setHeadingName(event.target.value)} placeholder={text.headingName} aria-label={text.addHeading} maxLength={120} />
            <button className={styles.secondaryButton} type="submit">
              {text.addHeading}
            </button>
          </form>
        ) : null}
      </section>

      {editingSection ? (
        <HeadingPanel
          text={text}
          restaurant={restaurant}
          base={base}
          section={editingSection}
          translations={status?.entries[editingSection.id] ?? {}}
          onClose={() => setEditingSection(null)}
          onSave={async (name) => {
            if (await commit(renameSection(draft, editingSection.id, name))) setEditingSection(null);
          }}
          onDelete={async () => {
            if (await commit(removeSection(draft, editingSection.id))) setEditingSection(null);
          }}
          onMove={(direction) => void commit(moveSection(draft, editingSection.id, direction))}
          onTranslationsChanged={() => void loadStatus()}
        />
      ) : null}

      {editing ? (
        <DishPanel
          text={text}
          language={language}
          restaurant={restaurant}
          base={base}
          item={editing.item}
          isNew={editing.isNew}
          sections={draft.sections}
          translations={status?.entries[editing.item.id] ?? {}}
          onClose={() => setEditing(null)}
          onSave={async (item) => {
            const next = editing.isNew ? addItem(draft, item) : updateItem(draft, item);
            if (await commit(next)) setEditing(null);
          }}
          onDelete={async () => {
            if (await commit(removeItem(draft, editing.item.id))) setEditing(null);
          }}
          onMove={(direction) => void commit(moveItem(draft, editing.item.id, direction))}
          onTranslationsChanged={() => void loadStatus()}
        />
      ) : null}
    </main>
  );
}
