"use client";

import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import type { EmailVerificationText } from "@/lib/email-verification-text";
import styles from "../link-page.module.css";

type Status = "ready" | "busy" | "done" | "invalidLink";

// Read once: the page then removes it from the address bar.
let linkToken: string | null = null;
function readLinkToken(): string {
  linkToken ??= new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
  return linkToken;
}
const noSubscription = () => () => undefined;

export function VerifyEmailForm({ text }: { text: EmailVerificationText }) {
  // null while rendering on the server, which can't see the #fragment.
  const token = useSyncExternalStore(noSubscription, readLinkToken, () => null);
  const [status, setStatus] = useState<Status>("ready");
  const [error, setError] = useState("");

  useEffect(() => {
    // Keeps the token out of the address bar, history and anything the person copies from it.
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setStatus("busy");
    try {
      const response = await fetch("/api/account/email-verification/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (response.ok) return setStatus("done");
      const code = ((await response.json().catch(() => null)) as { code?: string } | null)?.code;
      if (code === "invalid_verification_link") return setStatus("invalidLink");
      setError(text.failed);
    } catch {
      setError(text.failed);
    }
    setStatus("ready");
  }

  if (token === null) return null;
  if (status === "done") return <p className={styles.message}>{text.done}</p>;
  if (!token || status === "invalidLink") return <p className={styles.error}>{text.invalidLink}</p>;
  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)}>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <button className={styles.button} type="submit" disabled={status === "busy"}>
        {status === "busy" ? text.busy : text.confirm}
      </button>
    </form>
  );
}
