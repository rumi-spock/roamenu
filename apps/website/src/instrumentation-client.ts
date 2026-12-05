import { initBotId } from "botid/client/core";

// Vercel BotID: adds an invisible proof to the website's sign-in requests, which the routes check with
// checkBotId() (lib/web-sign-in.ts). Only these routes: the apps call other routes and have no browser.
initBotId({
  protect: [
    { path: "/api/web-auth/password/login", method: "POST" },
    { path: "/api/web-auth/password/register", method: "POST" },
    { path: "/api/web-auth/password/reset-request", method: "POST" },
  ],
});
