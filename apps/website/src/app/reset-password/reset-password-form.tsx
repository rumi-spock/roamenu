"use client";

import { minimumPasswordLength } from "@roamenu/shared-utils/auth-form";
import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import type { PasswordResetText } from "@/lib/password-reset-text";
import styles from "../link-page.module.css";

type Status = "editing" | "busy" | "done" | "invalidLink";

// Read once: the page then removes it from the address bar.
let linkToken: string | null = null;
function readLinkToken(): string {
  linkToken ??= new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
  return linkToken;
}
const noSubscription = () => () => undefined;

export function ResetPasswordForm({ text }: { text: PasswordResetText }) {
  // null while rendering on the server, which can't see the #fragment.
  const token = useSyncExternalStore(noSubscription, readLinkToken, () => null);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [status, setStatus] = useState<Status>("editing");
  const [error, setError] = useState("");

  useEffect(() => {
    // Keeps the token out of the address bar, history and anything the person copies from it.
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password.length < minimumPasswordLength) return setError(text.tooShort);
    if (password !== confirmation) return setError(text.mismatch);
    setStatus("busy");
    try {
      const response = await fetch("/api/mobile-auth/password/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      if (response.ok) return setStatus("done");
      const code = ((await response.json().catch(() => null)) as { code?: string } | null)?.code;
      if (code === "invalid_reset_link") return setStatus("invalidLink");
      setError(code === "invalid_password" ? text.tooShort : code === "rate_limited" ? text.rateLimited : text.failed);
    } catch {
      setError(text.failed);
    }
    setStatus("editing");
  }

  if (token === null) return null;
  if (status === "done") return <p className={styles.message}>{text.done}</p>;
  if (!token || status === "invalidLink") return <p className={styles.error}>{text.invalidLink}</p>;
  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)}>
      <label className={styles.label}>
        {text.newPassword}
        <input
          className={styles.input}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </label>
      <label className={styles.label}>
        {text.confirmPassword}
        <input
          className={styles.input}
          type="password"
          autoComplete="new-password"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          required
        />
      </label>
      <p className={styles.hint}>{text.passwordHint}</p>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <button className={styles.button} type="submit" disabled={status === "busy"}>
        {status === "busy" ? text.busy : text.submit}
      </button>
    </form>
  );
}
