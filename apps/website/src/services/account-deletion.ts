import { deleteAccountSubscriptionForUser } from "@/services/account-subscription";
import { deleteAccountUsageForUser } from "@/services/account-usage";
import { getDatabaseClient, getDatabaseUrl } from "@/services/database-client";
import { deleteMenuSharesForUser } from "@/services/menu-share-store";
import { deletePasswordAccountForUser } from "@/services/password-auth";
import { deleteRestaurantMembershipsForUser } from "@/services/restaurant-store";
import { revokeUserTokens } from "@/services/token-revocation-store";
import { deleteUserProfileForUser } from "@/services/user-profile-store";
import { deleteWebSessionsForUser } from "@/services/web-session";

// The profile route refuses deletion while the account owns restaurants (owns_restaurants), so
// no restaurant is left without an owner.
export async function deleteUserAccount(userId: string): Promise<void> {
  const revokedAfterSeconds = Math.floor(Date.now() / 1000);
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) {
    await deleteUserProfileForUser(userId, null);
    await deletePasswordAccountForUser(userId, null);
    await deleteMenuSharesForUser(userId, null);
    await deleteRestaurantMembershipsForUser(userId, null);
    await deleteAccountSubscriptionForUser(userId, null);
    await deleteAccountUsageForUser(userId, null);
    await deleteWebSessionsForUser(userId, null);
    await revokeUserTokens(userId, revokedAfterSeconds, null);
    return;
  }

  await getDatabaseClient(databaseUrl).begin(async (transaction) => {
    await deleteUserProfileForUser(userId, transaction);
    await deletePasswordAccountForUser(userId, transaction);
    await deleteMenuSharesForUser(userId, transaction);
    await deleteRestaurantMembershipsForUser(userId, transaction);
    await deleteAccountSubscriptionForUser(userId, transaction);
    await deleteAccountUsageForUser(userId, transaction);
    await deleteWebSessionsForUser(userId, transaction);
    await revokeUserTokens(userId, revokedAfterSeconds, transaction);
  });
}
