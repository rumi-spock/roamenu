import { getDatabaseClient, getDatabaseUrl, toJsonParameter, type DatabaseTransaction } from "@/services/database-client";

import type { UserProfile } from "@roamenu/contracts";
import { sharedMemory } from "@/services/memory-store";

export type { UserProfile };

const memoryStore = sharedMemory("user-profiles", () => new Map<string, UserProfile>());
const maximumDisplayNameLength = 80;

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
    const sql = getDatabaseClient(databaseUrl);
    await sql`
      INSERT INTO user_profiles (user_id, display_name, food_preferences, updated_at)
      VALUES (${userId}, ${normalisedName}, ${toJsonParameter(sql, profile.foodPreferences)}, NOW())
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
