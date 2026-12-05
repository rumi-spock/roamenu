import postgres, { type Sql } from "postgres";

// Versioned schema changes, applied in order by `npm run db:migrate` and recorded in schema_migrations.
// Never edit a migration that has run anywhere; add a new one instead.
// This file imports only `postgres`, so scripts/migrate.mjs can run it with plain Node.

export type Migration = { version: string; description: string; sql: string };

export const migrations: Migration[] = [
  {
    version: "0001",
    description: "Baseline: the tables the lazy setup functions used to create",
    // IF NOT EXISTS makes this safe on databases those functions already set up.
    sql: `
      CREATE TABLE IF NOT EXISTS user_profiles (
        user_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        food_preferences JSONB NOT NULL DEFAULT '[]'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS food_preferences JSONB NOT NULL DEFAULT '[]'::jsonb;

      CREATE TABLE IF NOT EXISTS password_accounts (
        user_id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS menu_shares (
        share_id TEXT PRIMARY KEY,
        menu JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE menu_shares ADD COLUMN IF NOT EXISTS owner_user_id TEXT;

      CREATE TABLE IF NOT EXISTS scan_rate_limits (
        client_key TEXT PRIMARY KEY,
        request_times JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS revoked_user_tokens (
        user_id TEXT PRIMARY KEY,
        revoked_after BIGINT NOT NULL
      );
    `,
  },
  {
    version: "0002",
    description: "Convert JSON that older code stored as a quoted string into real JSON",
    // Writes like ${JSON.stringify(value)}::jsonb stored the JSON text as a JSON string.
    sql: `
      UPDATE scan_rate_limits SET request_times = (request_times #>> '{}')::jsonb WHERE jsonb_typeof(request_times) = 'string';
      UPDATE menu_shares SET menu = (menu #>> '{}')::jsonb WHERE jsonb_typeof(menu) = 'string';
      UPDATE user_profiles SET food_preferences = (food_preferences #>> '{}')::jsonb WHERE jsonb_typeof(food_preferences) = 'string';
    `,
  },
  {
    version: "0003",
    description: "Indexes for share expiry, account deletion and rate-limit clean-up",
    sql: `
      CREATE INDEX IF NOT EXISTS menu_shares_created_at_idx ON menu_shares (created_at);
      CREATE INDEX IF NOT EXISTS menu_shares_owner_user_id_idx ON menu_shares (owner_user_id);
      CREATE INDEX IF NOT EXISTS scan_rate_limits_updated_at_idx ON scan_rate_limits (updated_at);
    `,
  },
  {
    version: "0004",
    description: "Rename priceInPence to priceMinor in stored shared menus",
    // Prices are not always pence. Reading code accepts both names, so this can run before or after deploying.
    sql: `
      UPDATE menu_shares
      SET menu = jsonb_set(menu, '{items}', (
        SELECT COALESCE(jsonb_agg(
          CASE WHEN item ? 'priceInPence'
            THEN (item - 'priceInPence') || jsonb_build_object('priceMinor', item -> 'priceInPence')
            ELSE item END
          ORDER BY position), '[]'::jsonb)
        FROM jsonb_array_elements(menu -> 'items') WITH ORDINALITY AS entries(item, position)
      ))
      WHERE jsonb_typeof(menu -> 'items') = 'array'
        AND EXISTS (SELECT 1 FROM jsonb_array_elements(menu -> 'items') AS entries(item) WHERE item ? 'priceInPence');
    `,
  },
  {
    version: "0005",
    description: "Roamenu Biz: restaurants, their menus and drafts, and account subscriptions",
    // See docs/restaurants.md. Translations, published versions and usage counters come in later migrations.
    sql: `
      CREATE TABLE restaurants (
        restaurant_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL,
        source_language TEXT NOT NULL,
        currency TEXT,
        guest_languages JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE restaurant_members (
        restaurant_id TEXT NOT NULL REFERENCES restaurants (restaurant_id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('owner')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (restaurant_id, user_id)
      );
      CREATE INDEX restaurant_members_user_id_idx ON restaurant_members (user_id);

      CREATE TABLE restaurant_menus (
        menu_id TEXT PRIMARY KEY,
        restaurant_id TEXT NOT NULL REFERENCES restaurants (restaurant_id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        position INTEGER NOT NULL,
        draft JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX restaurant_menus_restaurant_id_idx ON restaurant_menus (restaurant_id, position);

      CREATE TABLE account_subscriptions (
        user_id TEXT PRIMARY KEY,
        plan TEXT NOT NULL,
        trial_ends_at TIMESTAMPTZ,
        active_until TIMESTAMPTZ,
        store TEXT,
        store_reference TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      -- A hash of each account that has had a trial. Kept after account deletion, so deleting an
      -- account and signing in again doesn't start a new trial.
      CREATE TABLE trial_claims (
        claim_key TEXT PRIMARY KEY,
        claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `,
  },
  {
    version: "0006",
    description: "Roamenu Biz: the published copy of each menu, which guests see",
    // The draft can change freely; guests see this copy until the owner publishes again.
    // { publishedAt, sections, items, translations }; NULL until the first publish.
    sql: `
      ALTER TABLE restaurant_menus ADD COLUMN published JSONB;
      ALTER TABLE restaurant_menus ADD COLUMN published_at TIMESTAMPTZ;
    `,
  },
  {
    version: "0007",
    description: "Roamenu Biz: translations, uploads and the plan's monthly usage",
    sql: `
      -- One row per menu entry (dish, heading, or _menu for the menu name) and guest language.
      -- source_hash identifies the text it was made from; origin says whether the AI or the owner wrote it.
      CREATE TABLE menu_translations (
        menu_id TEXT NOT NULL REFERENCES restaurant_menus (menu_id) ON DELETE CASCADE,
        entry_id TEXT NOT NULL,
        language TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        pronunciation TEXT,
        source_hash TEXT NOT NULL,
        origin TEXT NOT NULL CHECK (origin IN ('ai', 'owner')),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (menu_id, entry_id, language)
      );

      -- Entries a scan added, whose first translation the upload pays for, and the scan in progress
      -- ({ id, pages, startedAt }), whose further pages belong to the same upload.
      ALTER TABLE restaurant_menus ADD COLUMN upload_entries JSONB NOT NULL DEFAULT '[]'::jsonb;
      ALTER TABLE restaurant_menus ADD COLUMN upload_session JSONB;

      -- Uploads and edits used in each trial or monthly period.
      CREATE TABLE account_usage (
        user_id TEXT NOT NULL,
        period_start TIMESTAMPTZ NOT NULL,
        uploads_used INTEGER NOT NULL DEFAULT 0,
        edits_used INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, period_start)
      );
    `,
  },
  {
    version: "0008",
    description: "Roamenu Biz: store subscriptions' billing months and guest language changes",
    sql: `
      -- When the current paid month began (the store's last renewal), so allowances reset on the billing date.
      ALTER TABLE account_subscriptions ADD COLUMN period_started_at TIMESTAMPTZ;
      ALTER TABLE account_usage ADD COLUMN language_changes_used INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    version: "0009",
    description: "Password reset links",
    sql: `
      -- One live link per account: asking again replaces it. Only the SHA-256 of the token is stored,
      -- so a database leak can't be used to reset passwords. Deleted with the account.
      CREATE TABLE password_reset_tokens (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE REFERENCES password_accounts (user_id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `,
  },
  {
    version: "0010",
    description: "Owner pages on the website: web sessions, email verification, draft versions and a change log",
    sql: `
      -- Browser sign-ins for the owner pages. The cookie holds a random token; only its SHA-256 is
      -- stored, so a database leak can't be used to sign in. Ended by sign-out, by the account's token
      -- revocation (password reset, sign out everywhere, deletion) or by expiry.
      CREATE TABLE web_sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL
      );
      CREATE INDEX web_sessions_user_id_idx ON web_sessions (user_id);

      -- Password accounts prove their email before they can own a restaurant. Google and Apple accounts
      -- come with a verified email. One live link per account, stored as a hash, like reset links.
      ALTER TABLE password_accounts ADD COLUMN email_verified_at TIMESTAMPTZ;
      CREATE TABLE email_verification_tokens (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE REFERENCES password_accounts (user_id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      -- Counts every change to a draft, so a save based on an older copy (another device) is refused.
      ALTER TABLE restaurant_menus ADD COLUMN draft_version INTEGER NOT NULL DEFAULT 1;

      -- Who changed a restaurant, from where, and when: for spotting and investigating a misused account.
      -- Deleted with the restaurant, and after 180 days by the daily clean-up.
      CREATE TABLE restaurant_changes (
        change_id BIGSERIAL PRIMARY KEY,
        restaurant_id TEXT NOT NULL REFERENCES restaurants (restaurant_id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        client TEXT NOT NULL CHECK (client IN ('app', 'web')),
        action TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX restaurant_changes_restaurant_id_idx ON restaurant_changes (restaurant_id, created_at DESC);
    `,
  },
];

export const latestMigrationVersion = migrations[migrations.length - 1].version;

// Any fixed number works; it stops two deployments migrating the same database at once.
const migrationLockId = 7_340_210;

async function ensureMigrationTable(sql: Sql): Promise<void> {
  await sql`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      description TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
}

async function appliedVersions(sql: Sql): Promise<Set<string>> {
  const rows = await sql<Array<{ version: string }>>`SELECT version FROM schema_migrations`;
  return new Set(rows.map((row) => row.version));
}

/** Versions not yet applied, or null when the migrations table doesn't exist yet. */
export async function getPendingMigrations(sql: Sql, available: Migration[] = migrations): Promise<string[] | null> {
  const [table] = await sql<Array<{ exists: boolean }>>`SELECT to_regclass('schema_migrations') IS NOT NULL AS exists`;
  if (!table?.exists) return null;
  const applied = await appliedVersions(sql);
  return available.filter((migration) => !applied.has(migration.version)).map((migration) => migration.version);
}

/**
 * Applies pending migrations, each in its own transaction, and returns the versions applied.
 * Uses its own single connection, separate from the app's client, and holds an advisory lock throughout.
 */
export async function runMigrations(databaseUrl: string, options: { migrations?: Migration[]; log?: (message: string) => void } = {}): Promise<string[]> {
  const available = options.migrations ?? migrations;
  const log = options.log ?? (() => undefined);
  const sql = postgres(databaseUrl, {
    ssl: databaseUrl.includes("sslmode=require") ? "require" : undefined,
    connect_timeout: 10,
    max: 1,
    onnotice: () => undefined,
  });
  const applied: string[] = [];
  try {
    await sql`SELECT pg_advisory_lock(${migrationLockId})`;
    try {
      await ensureMigrationTable(sql);
      const done = await appliedVersions(sql);
      for (const migration of available) {
        if (done.has(migration.version)) continue;
        log(`Applying ${migration.version}: ${migration.description}`);
        await sql.begin(async (transaction) => {
          await transaction.unsafe(migration.sql);
          await transaction`INSERT INTO schema_migrations (version, description) VALUES (${migration.version}, ${migration.description})`;
        });
        applied.push(migration.version);
      }
    } finally {
      await sql`SELECT pg_advisory_unlock(${migrationLockId})`;
    }
  } finally {
    await sql.end();
  }
  return applied;
}
