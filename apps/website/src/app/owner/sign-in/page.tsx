import { redirect } from "next/navigation";
import { bizTextFor } from "@roamenu/shared-utils/biz-text";
import { currentOwnerUserId, ownerLanguage } from "@/lib/owner-session";
import { isWebMockSignInEnabled } from "@/lib/web-sign-in";
import styles from "../owner.module.css";
import { SignInForm } from "./sign-in-form";

type SignInPageProps = { searchParams: Promise<{ error?: string | string[] }> };

/** Sign-in for the owner pages: the same accounts and ways as Roamenu Biz. */
export default async function OwnerSignInPage({ searchParams }: SignInPageProps) {
  if (await currentOwnerUserId()) redirect("/owner");
  const language = await ownerLanguage();
  const text = bizTextFor(language);
  const { error } = await searchParams;
  const code = Array.isArray(error) ? error[0] : error;
  // Only codes the sign-in routes send; anything else shows the general message.
  const known = ["provider_rejected", "provider_unavailable", "cancelled", "rate_limited"];
  const problem = code ? (known.includes(code) ? text[`error_${code}` as keyof typeof text] : text.error_default) : "";
  return (
    <main className={`${styles.main} ${styles.narrow}`}>
      <div>
        <h1 className={styles.title}>{text.webSignInTitle}</h1>
        <p className={styles.muted}>{text.tagline}</p>
      </div>
      <SignInForm text={text} language={language} initialError={problem} mockEnabled={isWebMockSignInEnabled()} />
    </main>
  );
}
