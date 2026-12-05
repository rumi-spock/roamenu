"use client";

import {
  dietaryTags,
  type DietaryTag,
  type MenuDraftItem,
  type MenuDraftSection,
  type MenuScanLanguage,
  type Restaurant,
  type StoredTranslation,
} from "@roamenu/contracts";
import { dietaryLabel } from "@roamenu/shared-utils/dietary-labels";
import { parsePriceInput, priceInputText } from "@roamenu/shared-utils/prices";
import { languageOptions } from "@roamenu/shared-utils/translations";
import { useEffect, useState, type FormEvent } from "react";
import { errorText, ownerApi, type OwnerText } from "../../../../owner-client";
import styles from "../../../../owner.module.css";

type Props = {
  text: OwnerText;
  language: string;
  restaurant: Restaurant;
  /** The menu's API path. */
  base: string;
  item: MenuDraftItem;
  isNew: boolean;
  sections: MenuDraftSection[];
  translations: Partial<Record<MenuScanLanguage, StoredTranslation>>;
  onClose: () => void;
  onSave: (item: MenuDraftItem) => Promise<void>;
  onDelete: () => Promise<void>;
  onMove: (direction: -1 | 1) => void;
  onTranslationsChanged: () => void;
};

export function stateLabel(text: OwnerText, translation: StoredTranslation): string {
  if (translation.state === "needs_review") return text.stateNeedsReview;
  if (translation.state === "outdated") return text.stateOutdated;
  return translation.origin === "owner" ? text.stateOwner : "";
}

/** One dish, in a side panel: its details in the restaurant's language, and its translations. */
export function DishPanel(props: Props) {
  const { text, language, restaurant, item } = props;
  const [name, setName] = useState(item.name);
  const [number, setNumber] = useState(item.number ?? "");
  const [price, setPrice] = useState(priceInputText(item.priceMinor, restaurant.currency));
  const [description, setDescription] = useState(item.description);
  const [tags, setTags] = useState<DietaryTag[]>(item.tags);
  const [isSetMenu, setIsSetMenu] = useState(item.isSetMenu === true);
  const [sectionId, setSectionId] = useState(item.sectionId);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [translating, setTranslating] = useState<MenuScanLanguage | null>(null);

  useEffect(() => {
    const close = (event: KeyboardEvent) => event.key === "Escape" && props.onClose();
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [props]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const priceMinor = parsePriceInput(price, restaurant.currency);
    if (!name.trim()) return setError(text.nameRequired);
    if (priceMinor === undefined) return setError(text.priceInvalid);
    setBusy(true);
    await props.onSave({
      ...item,
      name: name.trim(),
      number: number.trim() || null,
      priceMinor,
      description: description.trim(),
      tags,
      sectionId,
      ...(isSetMenu ? { isSetMenu: true } : { isSetMenu: undefined }),
    });
    setBusy(false);
  }

  const toggleTag = (tag: DietaryTag) => setTags((current) => (current.includes(tag) ? current.filter((entry) => entry !== tag) : [...current, tag]));

  return (
    <div className={styles.overlay} onClick={(event) => event.target === event.currentTarget && props.onClose()}>
      <aside className={styles.panel} role="dialog" aria-modal="true" aria-label={text.dish}>
        <div className={styles.panelHeader}>
          <h2 className={styles.cardTitle}>{text.dish}</h2>
          <button className={styles.linkButton} type="button" onClick={props.onClose}>
            {text.cancel}
          </button>
        </div>

        <form className={`${styles.card} ${styles.form}`} onSubmit={(event) => void save(event)} noValidate>
          <label className={styles.label}>
            {text.name}
            <input className={styles.input} value={name} onChange={(event) => setName(event.target.value)} autoFocus={props.isNew} maxLength={200} />
          </label>
          <div className={styles.split}>
            <label className={styles.label}>
              {text.number}
              <input className={styles.input} value={number} onChange={(event) => setNumber(event.target.value)} maxLength={20} />
            </label>
            <label className={styles.label}>
              {`${text.price}${restaurant.currency ? ` (${restaurant.currency})` : ""}`}
              <input className={styles.input} value={price} onChange={(event) => setPrice(event.target.value)} inputMode="decimal" maxLength={20} />
            </label>
          </div>
          <label className={styles.label}>
            {text.description}
            <textarea className={styles.textarea} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} />
          </label>
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>{text.contains}</legend>
            <div className={styles.chips}>
              {dietaryTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={tags.includes(tag)}
                  className={`${styles.chip} ${tags.includes(tag) ? styles.chipSelected : ""}`}
                  onClick={() => toggleTag(tag)}
                >
                  {dietaryLabel(tag, language)}
                </button>
              ))}
            </div>
          </fieldset>
          <label className={styles.inline}>
            <input type="checkbox" checked={isSetMenu} onChange={(event) => setIsSetMenu(event.target.checked)} />
            <span className={styles.muted}>{text.setMenu}</span>
          </label>
          {props.sections.length > 0 ? (
            <label className={styles.label}>
              {text.heading}
              <select className={styles.select} value={sectionId ?? ""} onChange={(event) => setSectionId(event.target.value || null)}>
                <option value="">{text.withoutHeading}</option>
                {props.sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
          <button className={styles.button} type="submit" disabled={busy}>
            {text.save}
          </button>
        </form>

        {!props.isNew ? (
          <>
            <div className={styles.inline}>
              <button className={styles.secondaryButton} type="button" onClick={() => props.onMove(-1)}>
                {text.moveUp}
              </button>
              <button className={styles.secondaryButton} type="button" onClick={() => props.onMove(1)}>
                {text.moveDown}
              </button>
              <button
                className={styles.dangerButton}
                type="button"
                onClick={() => {
                  if (window.confirm(`${text.deleteDish}: ${item.name}?`)) void props.onDelete();
                }}
              >
                {text.deleteDish}
              </button>
            </div>

            <section className={styles.card}>
              <h3 className={styles.cardTitle}>{text.translationsTitle}</h3>
              {restaurant.guestLanguages.map((guestLanguage) => {
                const translation = props.translations[guestLanguage];
                const option = languageOptions.find((candidate) => candidate.code === guestLanguage);
                const label = option ? `${option.flag} ${option.label}` : guestLanguage;
                return translating === guestLanguage ? (
                  <TranslationEditor
                    key={guestLanguage}
                    text={text}
                    label={label}
                    path={`${props.base}/translations/${encodeURIComponent(item.id)}/${guestLanguage}`}
                    translation={translation ?? null}
                    onClose={() => setTranslating(null)}
                    onChanged={() => {
                      setTranslating(null);
                      props.onTranslationsChanged();
                    }}
                  />
                ) : (
                  <button key={guestLanguage} className={styles.row} type="button" onClick={() => setTranslating(guestLanguage)}>
                    <span className={styles.rowMain}>
                      <span className={styles.muted}>
                        {label}
                        {translation && stateLabel(text, translation) ? ` · ${stateLabel(text, translation)}` : ""}
                      </span>
                      <span className={styles.rowTitle}>{translation?.name ?? text.notTranslated}</span>
                      {translation?.description ? <span className={styles.muted}>{translation.description}</span> : null}
                    </span>
                    <span className={styles.rowMeta}>{text.editTranslation}</span>
                  </button>
                );
              })}
            </section>
          </>
        ) : (
          <p className={styles.muted}>{text.saveDishFirst}</p>
        )}
      </aside>
    </div>
  );
}

type TranslationEditorProps = {
  text: OwnerText;
  label: string;
  path: string;
  translation: StoredTranslation | null;
  /** Headings have only a name: no description or pronunciation. */
  nameOnly?: boolean;
  onClose: () => void;
  onChanged: () => void;
};

/** The owner writes or corrects one translation. Sync never replaces it; "Use AI translation" hands it back. */
export function TranslationEditor({ text, label, path, translation, nameOnly = false, onClose, onChanged }: TranslationEditorProps) {
  const [name, setName] = useState(translation?.name ?? "");
  const [description, setDescription] = useState(translation?.description ?? "");
  const [pronunciation, setPronunciation] = useState(translation?.pronunciation ?? "");
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) return setError(text.nameRequired);
    const result = await ownerApi("PUT", path, { name: name.trim(), description: description.trim(), pronunciation: pronunciation.trim() || null });
    if (result.ok) onChanged();
    else setError(errorText(text, result));
  }

  async function handBackToAi() {
    const result = await ownerApi("DELETE", path);
    if (result.ok) onChanged();
    else setError(errorText(text, result));
  }

  return (
    <form className={`${styles.translation} ${styles.form}`} onSubmit={(event) => void save(event)} noValidate>
      <p className={styles.rowTitle}>
        {text.editTranslation} · {label}
      </p>
      {translation ? <p className={styles.muted}>{stateLabel(text, translation)}</p> : null}
      <label className={styles.label}>
        {text.name}
        <input className={styles.input} value={name} onChange={(event) => setName(event.target.value)} maxLength={200} />
      </label>
      {nameOnly ? null : (
        <>
          <label className={styles.label}>
            {text.description}
            <textarea className={styles.textarea} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} />
          </label>
          <label className={styles.label}>
            {text.pronunciation}
            <input className={styles.input} value={pronunciation} onChange={(event) => setPronunciation(event.target.value)} maxLength={200} />
          </label>
        </>
      )}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.inline}>
        <button className={styles.button} type="submit">
          {translation?.state === "needs_review" && name === translation.name ? text.keepTranslation : text.save}
        </button>
        {translation ? (
          <button className={styles.secondaryButton} type="button" onClick={() => void handBackToAi()}>
            {text.useAiTranslation}
          </button>
        ) : null}
        <button className={styles.linkButton} type="button" onClick={onClose}>
          {text.cancel}
        </button>
      </div>
    </form>
  );
}
