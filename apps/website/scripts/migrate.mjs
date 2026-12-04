// Applies pending database migrations: npm run db:migrate
// Reads DATABASE_URL (or POSTGRES_URL) from the environment; `node --env-file` style loading is left to the caller.
// Vercel runs it before every build (the `vercel-build` script), so a deployment never goes live on an
// unmigrated database: a failed migration fails the build and the previous deployment stays live.
import { latestMigrationVersion, runMigrations } from "../src/db/migrations.ts";

const databaseUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!databaseUrl) {
  // A Vercel preview without a database runs on the in-memory stores, so there is nothing to migrate.
  // Production must have a database.
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") {
    console.log(`DATABASE_URL is not set for this ${process.env.VERCEL_ENV} deployment. Skipping migrations.`);
    process.exit(0);
  }
  console.error("DATABASE_URL is not set. Nothing to migrate.");
  process.exit(1);
}

const host = (() => {
  try {
    return new URL(databaseUrl).host;
  } catch {
    return "the configured database";
  }
})();

console.log(`Migrating ${host} to version ${latestMigrationVersion}...`);
try {
  const applied = await runMigrations(databaseUrl, { log: (message) => console.log(message) });
  console.log(applied.length ? `Applied ${applied.length} migration(s).` : "Already up to date.");
} catch (error) {
  console.error("Migration failed:", error instanceof Error ? error.message : error);
  process.exit(1);
}
