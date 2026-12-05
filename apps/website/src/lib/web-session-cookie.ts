import type { NextResponse } from "next/server";
import { webSessionLifetimeSeconds } from "@/services/web-session";

// The owner pages' sign-in cookie. HttpOnly, so page scripts (and anything injected into a page) can't
// read it; SameSite=Lax, so other sites can't make the browser send it with their requests (only plain
// link navigations carry it, and those never change anything). On HTTPS it is Secure and uses the
// __Host- prefix, which browsers only accept from this exact host, over HTTPS, for the whole site.

const secureCookieName = "__Host-roamenu_session";
// Local development runs on http://localhost, where Secure and __Host- cookies aren't reliable.
const localCookieName = "roamenu_session";

function isHttps(request: Request): boolean {
  return new URL(request.url).protocol === "https:";
}

export function webSessionCookieName(request: Request): string {
  return isHttps(request) ? secureCookieName : localCookieName;
}

/** The session token from the request's cookies, or null. */
export function readWebSessionToken(request: Request): string | null {
  const name = webSessionCookieName(request);
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() !== name) continue;
    const value = part.slice(separator + 1).trim();
    return value || null;
  }
  return null;
}

export function setWebSessionCookie(request: Request, response: NextResponse, token: string): void {
  response.cookies.set({
    name: webSessionCookieName(request),
    value: token,
    httpOnly: true,
    secure: isHttps(request),
    sameSite: "lax",
    path: "/",
    maxAge: webSessionLifetimeSeconds,
  });
}

export function clearWebSessionCookie(request: Request, response: NextResponse): void {
  response.cookies.set({
    name: webSessionCookieName(request),
    value: "",
    httpOnly: true,
    secure: isHttps(request),
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
