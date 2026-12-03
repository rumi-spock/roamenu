import { planForProduct, type SubscriptionPlanId } from '@roamenu/contracts';
import { Platform } from 'react-native';
import Purchases, { PURCHASES_ERROR_CODE, type PurchasesPackage } from 'react-native-purchases';

// Store subscriptions through RevenueCat. The app only buys; the server asks RevenueCat what was bought
// (POST /api/account/subscription/refresh), so nothing here decides what the owner may do.

const apiKey =
  (Platform.OS === 'ios'
    ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY
    : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY
  )?.trim() || null;

export const storeAvailable = apiKey !== null && Platform.OS !== 'web';

let configuredFor: string | null = null;

/** Connects RevenueCat to the signed-in account, so purchases belong to it. */
async function ready(userId: string): Promise<void> {
  if (!apiKey) throw new Error('RevenueCat is not configured for this build.');
  if (configuredFor === null) {
    Purchases.configure({ apiKey, appUserID: userId });
  } else if (configuredFor !== userId) {
    await Purchases.logIn(userId);
  }
  configuredFor = userId;
}

export type StorePlan = { plan: SubscriptionPlanId; price: string; storePackage: PurchasesPackage };

/** The plans on sale, with their prices in the owner's store currency. */
export async function loadStorePlans(userId: string): Promise<StorePlan[]> {
  await ready(userId);
  const offerings = await Purchases.getOfferings();
  return (offerings.current?.availablePackages ?? []).flatMap((storePackage) => {
    const plan = planForProduct(storePackage.product.identifier);
    return plan ? [{ plan, price: storePackage.product.priceString, storePackage }] : [];
  });
}

/** Buys a plan. False when the owner cancelled in the store's sheet. */
export async function buyPlan(userId: string, storePlan: StorePlan): Promise<boolean> {
  await ready(userId);
  try {
    await Purchases.purchasePackage(storePlan.storePackage);
    return true;
  } catch (error) {
    if ((error as { code?: string }).code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return false;
    throw error;
  }
}

export async function restorePurchases(userId: string): Promise<void> {
  await ready(userId);
  await Purchases.restorePurchases();
}

/** The store's own screen for changing or cancelling the subscription. */
export async function manageSubscription(userId: string): Promise<void> {
  await ready(userId);
  await Purchases.showManageSubscriptions();
}
