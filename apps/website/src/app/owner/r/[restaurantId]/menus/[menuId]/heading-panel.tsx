"use client";

import type { MenuDraftSection, MenuScanLanguage, Restaurant, StoredTranslation } from "@roamenu/contracts";
import { languageOptions } from "@roamenu/shared-utils/translations";
import { useEffect, useState, type FormEvent } from "react";
import { formatText, type OwnerText } from "../../../../owner-client";
import styles from "../../../../owner.module.css";
import { stateLabel, TranslationEditor } from "./dish-panel";

type Props = {
  text: OwnerText;
  restaurant: Restaurant;
  /** The menu's API path. */
  base: string;
  section: MenuDraftSection;
  translations: Partial<Record<MenuScanLanguage, StoredTranslation>>;
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
  onDelete: () => Promise<void>;
  onMove: (direction: -1 | 1) => void;
  onTranslationsChanged: () => void;
};

/**
 * One heading (a category such as Starters), edited like a dish: its name in the restaurant's language,
 * its place on the menu, and its translation into each guest language.
 */
export function HeadingPanel(props: Props) {
  const { text, restaurant, section } = props;
  const [name, setName] = useState(section.name);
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
    if (!name.trim()) return setError(text.nameRequired);
    setBusy(true);
    await props.onSave(name.trim());
    setBusy(false);
  }

  return (
    <div className={styles.overlay} onClick={(event) => event.target === event.currentTarget && props.onClose()}>
      <aside className={styles.panel} role="dialog" aria-modal="true" aria-label={text.heading}>
        <div className={styles.panelHeader}>
          <h2 className={styles.cardTitle}>{text.heading}</h2>
          <button className={styles.linkButton} type="button" onClick={props.onClose}>
            {text.cancel}
          </button>
        </div>

        <form className={`${styles.card} ${styles.form}`} onSubmit={(event) => void save(event)} noValidate>
          <label className={styles.label}>
            {text.name}
            <input className={styles.input} value={name} onChange={(event) => setName(event.target.value)} placeholder={text.headingName} maxLength={200} />
          </label>
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
          <button className={styles.button} type="submit" disabled={busy}>
            {text.save}
          </button>
        </form>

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
              if (window.confirm(formatText(text.deleteHeadingConfirm, { name: section.name }))) void props.onDelete();
            }}
          >
            {text.delete}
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
                path={`${props.base}/translations/${encodeURIComponent(section.id)}/${guestLanguage}`}
                translation={translation ?? null}
                nameOnly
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
                </span>
                <span className={styles.rowMeta}>{text.editTranslation}</span>
              </button>
            );
          })}
        </section>
      </aside>
    </div>
  );
}
