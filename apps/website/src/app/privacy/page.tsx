import Link from "next/link";
import { getLegalContent } from "../legal-content";
import styles from "../legal.module.css";

type LegalPageProps = {
  searchParams: Promise<{ lang?: string }>;
};

export default async function PrivacyPage({ searchParams }: LegalPageProps) {
  const { lang = "en" } = await searchParams;
  const legal = getLegalContent(lang, "privacy");
  return (
    <main className={styles.page}>
      <article className={styles.content}>
        <Link className={styles.back} href="/">Back to Roamenu</Link>
        <p className={styles.eyebrow}>{legal.eyebrow}</p>
        <h1 className={styles.title}>{legal.title}</h1>
        <p className={styles.updated}>{legal.updated}</p>
        <p className={styles.intro}>{legal.intro}</p>
        {legal.sections.map((section) => (
          <section className={styles.section} key={section.heading}>
            <h2 className={styles.heading}>{section.heading}</h2>
            <p className={styles.body}>{section.body}</p>
          </section>
        ))}
      </article>
    </main>
  );
}
