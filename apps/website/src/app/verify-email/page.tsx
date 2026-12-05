import type { Metadata } from "next";
import { emailVerificationTexts } from "@/lib/email-verification-text";
import { resetLanguage } from "@/lib/password-reset-text";
import { textDirection } from "@/lib/shared-menu-view";
import { VerifyEmailForm } from "./verify-email-form";
import styles from "../link-page.module.css";

// The page opened from an email-confirmation email. The token is in the URL's #fragment, which only the
// browser sees. Confirming takes a button press, so link scanners that open the link don't use it up.
export const metadata: Metadata = {
  title: "Roamenu",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type VerifyEmailPageProps = { searchParams: Promise<{ lang?: string | string[] }> };

export default async function VerifyEmailPage({ searchParams }: VerifyEmailPageProps) {
  const { lang } = await searchParams;
  const language = resetLanguage(Array.isArray(lang) ? lang[0] : lang);
  const text = emailVerificationTexts[language];
  return (
    <main className={styles.page} lang={language} dir={textDirection(language)}>
      <div className={styles.card}>
        <p className={styles.brand}>Roamenu</p>
        <h1 className={styles.title}>{text.pageTitle}</h1>
        <VerifyEmailForm text={text} />
      </div>
    </main>
  );
}
