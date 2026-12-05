"use client";

import { validatePasswordForm, type PasswordAuthMode } from "@roamenu/shared-utils/auth-form";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { errorText, ownerApi, type OwnerText } from "../owner-client";
import styles from "../owner.module.css";

type Mode = PasswordAuthMode | "reset";
type Props = { text: OwnerText; language: string; initialError: string; mockEnabled: boolean };

export function SignInForm({ text, language, initialError, mockEnabled }: Props) {
  const [mode, setMode] = useState<Mode>("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState(initialError);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const router = useRouter();
  const signedIn = () => {
    router.replace("/owner");
    router.refresh();
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (mode === "reset") {
      if (!email.trim().includes("@")) return setError(text.emailRequired);
      setBusy(true);
      const result = await ownerApi("POST", "/api/web-auth/password/reset-request", { email: email.trim(), language });
      setBusy(false);
      if (result.ok) setNotice(text.resetLinkSent);
      else setError(errorText(text, result));
      return;
    }
    const problem = validatePasswordForm(mode, { email, password, displayName, confirmation });
    if (problem) return setError(text[problem]);
    setBusy(true);
    const result =
      mode === "register"
        ? await ownerApi("POST", "/api/web-auth/password/register", { email: email.trim(), password, displayName: displayName.trim() })
        : await ownerApi("POST", "/api/web-auth/password/login", { email: email.trim(), password });
    setBusy(false);
    if (result.ok) signedIn();
    else setError(errorText(text, result));
  }

  async function mockSignIn() {
    setBusy(true);
    const result = await ownerApi("POST", "/api/web-auth/mock", { displayName: "Test Owner" });
    setBusy(false);
    if (result.ok) signedIn();
    else setError(errorText(text, result));
  }

  const switchMode = (next: Mode) => {
    setMode(next);
    setError("");
    setNotice("");
  };

  return (
    <div className={styles.card}>
      {mode !== "reset" ? (
        <>
          {/* Plain links: the browser goes to Google or Apple and comes back to our callback. */}
          <a className={styles.providerButton} href="/api/web-auth/apple/start">
            {text.continueWithApple}
          </a>
          <a className={styles.providerButton} href="/api/web-auth/google/start">
            {text.continueWithGoogle}
          </a>
          <p className={styles.divider}>{text.orUseEmail}</p>
        </>
      ) : (
        <p className={styles.muted}>{text.resetPasswordIntro}</p>
      )}

      <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
        {mode === "register" ? (
          <label className={styles.label}>
            {text.displayName}
            <input className={styles.input} value={displayName} onChange={(event) => setDisplayName(event.target.value)} autoComplete="name" maxLength={80} />
          </label>
        ) : null}
        <label className={styles.label}>
          {text.email}
          <input className={styles.input} type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" maxLength={254} />
        </label>
        {mode !== "reset" ? (
          <label className={styles.label}>
            {text.password}
            <input
              className={styles.input}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              maxLength={128}
            />
          </label>
        ) : null}
        {mode === "register" ? (
          <label className={styles.label}>
            {text.confirmPassword}
            <input className={styles.input} type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" maxLength={128} />
          </label>
        ) : null}
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className={styles.notice} role="status">
            {notice}
          </p>
        ) : null}
        <button className={styles.button} type="submit" disabled={busy}>
          {busy ? text.loading : mode === "register" ? text.register : mode === "reset" ? text.sendResetLink : text.signIn}
        </button>
      </form>

      {mode === "signIn" ? (
        <>
          <button className={styles.linkButton} type="button" onClick={() => switchMode("reset")}>
            {text.forgotPassword}
          </button>
          <button className={styles.linkButton} type="button" onClick={() => switchMode("register")}>
            {text.switchToRegister}
          </button>
        </>
      ) : (
        <button className={styles.linkButton} type="button" onClick={() => switchMode("signIn")}>
          {mode === "reset" ? text.backToSignIn : text.switchToSignIn}
        </button>
      )}
      {mockEnabled ? (
        <button className={styles.secondaryButton} type="button" disabled={busy} onClick={() => void mockSignIn()}>
          {text.mockSignIn}
        </button>
      ) : null}
    </div>
  );
}
