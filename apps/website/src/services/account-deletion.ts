import { getDatabaseClient, getDatabaseUrl } from "@/services/database-client";
import { deleteMenuSharesForUser } from "@/services/menu-share-store";
import { deletePasswordAccountForUser } from "@/services/password-auth";
import { revokeUserTokens } from "@/services/token-revocation-store";
import { deleteUserProfileForUser } from "@/services/user-profile-store";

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

  await getDatabaseClient(databaseUrl).begin(async (transaction) => {
    await deleteUserProfileForUser(userId, transaction);
    await deletePasswordAccountForUser(userId, transaction);
    await deleteMenuSharesForUser(userId, transaction);
    await revokeUserTokens(userId, revokedAfterSeconds, transaction);
  });
}
