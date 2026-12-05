import type { Metadata } from "next";
import { passwordResetTexts, resetLanguage } from "@/lib/password-reset-text";
import { textDirection } from "@/lib/shared-menu-view";
import { ResetPasswordForm } from "./reset-password-form";
import styles from "../link-page.module.css";

// The page opened from a password reset email. The token is in the URL's #fragment, which only the
// browser sees; the form reads it and sends it with the new password.
export const metadata: Metadata = {
  title: "Roamenu",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type ResetPasswordPageProps = { searchParams: Promise<{ lang?: string | string[] }> };

export default async function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  const { lang } = await searchParams;
  const language = resetLanguage(Array.isArray(lang) ? lang[0] : lang);
  const text = passwordResetTexts[language];
  return (
    <main className={styles.page} lang={language} dir={textDirection(language)}>
      <div className={styles.card}>
        <p className={styles.brand}>Roamenu</p>
        <h1 className={styles.title}>{text.pageTitle}</h1>
        <ResetPasswordForm text={text} />
      </div>
    </main>
  );
}
