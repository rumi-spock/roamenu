import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(process.cwd(), "src"),
    },
  },
  test: {
    // Shell-exported credentials (for example from direnv) must never reach tests.
    env: {
      DATABASE_URL: "",
      POSTGRES_URL: "",
      GEMINI_API_KEY: "",
      OPENAI_API_KEY: "",
      RESEND_API_KEY: "",
      EMAIL_FROM: "",
      ROAMENU_SITE_URL: "",
      AUTH_SECRET: "vitest-only-secret-with-at-least-32-characters",
      ROAMENU_ENVIRONMENT: "development",
      VERCEL_ENV: "",
      CORS_ALLOWED_ORIGINS: "",
    },
  },
});