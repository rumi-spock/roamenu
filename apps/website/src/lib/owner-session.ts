import { cookies, headers } from "next/headers";
import { matchLanguage, type SharedLanguage } from "@roamenu/shared-utils/translations";
import { getWebSession } from "@/services/web-session";

// For the owner pages' server components: who is signed in, and which language to show. The pages only
// decide what to render with this; every read and change still goes through the API, which checks the
// session itself (lib/request-auth.ts).

/** The cookie that remembers the language an owner picked on the owner pages. Not secret. */
export const ownerLanguageCookie = "roamenu_owner_language";

export async function currentOwnerUserId(): Promise<string | null> {
  const requestHeaders = await headers();
  const https = (requestHeaders.get("x-forwarded-proto") ?? "").split(",")[0]?.trim() === "https";
  const token = (await cookies()).get(https ? "__Host-roamenu_session" : "roamenu_session")?.value;
  if (!token) return null;
  return (await getWebSession(token))?.userId ?? null;
}

/** The owner's chosen language, else the browser's first language we have, else English. */
export async function ownerLanguage(): Promise<SharedLanguage> {
  const chosen = matchLanguage((await cookies()).get(ownerLanguageCookie)?.value);
  if (chosen) return chosen;
  const accepted = (await headers()).get("accept-language") ?? "";
  for (const part of accepted.split(",")) {
    const language = matchLanguage(part.split(";")[0]);
    if (language) return language;
  }
  return "en";
}
