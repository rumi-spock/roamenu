import { getDatabaseClient, getDatabaseUrl } from "@/services/database-client";
import { deleteMenuSharesForUser, ensureMenuShareSchema } from "@/services/menu-share-store";
import { deletePasswordAccountForUser, ensurePasswordAccountSchema } from "@/services/password-auth";
import { ensureTokenRevocationSchema, revokeUserTokens } from "@/services/token-revocation-store";
import { deleteUserProfileForUser, ensureUserProfileSchema } from "@/services/user-profile-store";

export async function deleteUserAccount(userId: string): Promise<void> {
  const revokedAfterSeconds = Math.floor(Date.now() / 1000);
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    await deleteUserProfileForUser(userId, null);
    await deletePasswordAccountForUser(userId, null);
    await deleteMenuSharesForUser(userId, null);
    await revokeUserTokens(userId, revokedAfterSeconds, null);
    return;
  }

  // Schemas must exist before the transaction: the pool has one connection, which the transaction holds.
  await ensureUserProfileSchema(databaseUrl);
  await ensurePasswordAccountSchema(databaseUrl);
  await ensureMenuShareSchema(databaseUrl);
  await ensureTokenRevocationSchema(databaseUrl);
  await getDatabaseClient(databaseUrl).begin(async (transaction) => {
    await deleteUserProfileForUser(userId, transaction);
    await deletePasswordAccountForUser(userId, transaction);
    await deleteMenuSharesForUser(userId, transaction);
    await revokeUserTokens(userId, revokedAfterSeconds, transaction);
  });
}
