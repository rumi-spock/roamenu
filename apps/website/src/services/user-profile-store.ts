import { getDatabaseClient, getDatabaseUrl, type DatabaseTransaction } from "@/services/database-client";

export type UserProfile = {
  userId: string;
  displayName: string;
  foodPreferences: Array<{ id: string; label: string }>;
};

const memoryStore = new Map<string, UserProfile>();
const maximumDisplayNameLength = 80;
let schemaReady: Promise<void> | null = null;

export async function ensureUserProfileSchema(databaseUrl: string): Promise<void> {
  if (!schemaReady) {
    const sql = getDatabaseClient(databaseUrl);
    schemaReady = sql`
      CREATE TABLE IF NOT EXISTS user_profiles (
        user_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        food_preferences JSONB NOT NULL DEFAULT '[]'::jsonb,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `.then(async () => {
      await sql`ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS food_preferences JSONB NOT NULL DEFAULT '[]'::jsonb`;
    }).catch((error: unknown) => {
      schemaReady = null;
      throw error;
    });
  }
  await schemaReady;
}

function normaliseFoodPreferences(value: unknown): Array<{ id: string; label: string }> {
  if (typeof value === "string") {
    try {
      return normaliseFoodPreferences(JSON.parse(value) as unknown);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value
    .filter((entry): entry is { id: string; label: string } => (
      typeof entry === "object" && entry !== null &&
      typeof (entry as { id?: unknown }).id === "string" &&
      typeof (entry as { label?: unknown }).label === "string"
    ))
    .map((entry) => ({ id: entry.id.trim().slice(0, 100), label: entry.label.trim().replace(/\s+/g, " ").slice(0, 80) }))
    .filter((entry) => entry.id.length > 0 && entry.label.length > 0 && !seen.has(entry.label.toLocaleLowerCase()) && seen.add(entry.label.toLocaleLowerCase()))
    .slice(0, 50);
}

function normaliseDisplayName(value: string): string {
  return value.trim().replace(/\s+/g, " ").slice(0, maximumDisplayNameLength);
}

export async function getUserProfile(userId: string): Promise<UserProfile | null> {
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    await ensureUserProfileSchema(databaseUrl);
    const sql = getDatabaseClient(databaseUrl);
    const rows = await sql`SELECT user_id, display_name, food_preferences FROM user_profiles WHERE user_id = ${userId}` as Array<{ user_id: string; display_name: string; food_preferences: unknown }>;
    const profile = rows[0];
    return profile ? { userId: profile.user_id, displayName: profile.display_name, foodPreferences: normaliseFoodPreferences(profile.food_preferences) } : null;
  }
  return memoryStore.get(userId) ?? null;
}

/** A profile the user supplied is invalid; its message is safe to show. */
export class InvalidProfileError extends Error {}

export async function saveUserProfile(userId: string, displayName: string, foodPreferences?: unknown): Promise<UserProfile> {
  const normalisedName = normaliseDisplayName(displayName);
  if (normalisedName.length < 2) throw new InvalidProfileError("Display name must be at least 2 characters.");

  const existingProfile = foodPreferences === undefined ? await getUserProfile(userId) : null;
  const profile = { userId, displayName: normalisedName, foodPreferences: normaliseFoodPreferences(foodPreferences ?? existingProfile?.foodPreferences) };
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) {
    await ensureUserProfileSchema(databaseUrl);
    const sql = getDatabaseClient(databaseUrl);
    await sql`
      INSERT INTO user_profiles (user_id, display_name, food_preferences, updated_at)
      VALUES (${userId}, ${normalisedName}, ${JSON.stringify(profile.foodPreferences)}::jsonb, NOW())
      ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name, food_preferences = EXCLUDED.food_preferences, updated_at = NOW()
    `;
  } else {
    memoryStore.set(userId, profile);
  }
  return profile;
}

export async function deleteUserProfileForUser(userId: string, transaction: DatabaseTransaction | null): Promise<void> {
  if (transaction) {
    await transaction`DELETE FROM user_profiles WHERE user_id = ${userId}`;
    return;
  }
  memoryStore.delete(userId);
}
