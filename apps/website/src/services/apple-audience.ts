// Apple puts the app's bundle ID in each identity token's audience. Both apps sign in to the same
// accounts: Roamenu (com.roamenu.app) and Roamenu Biz (com.roamenu.biz). Their development apps
// (`.dev` IDs) don't have Sign in with Apple, so they aren't listed.
export const defaultAppleAudiences = ["com.roamenu.app", "com.roamenu.biz"];

/** `APPLE_CLIENT_ID` overrides the list: one ID, or several separated by commas. */
export function appleAudiences(setting = process.env.APPLE_CLIENT_ID): string[] {
  const configured = (setting ?? "").split(",").map((id) => id.trim()).filter(Boolean);
  return configured.length ? configured : defaultAppleAudiences;
}
