import { revalidateTag, unstable_cache } from "next/cache";
import type { GuestRestaurant } from "@roamenu/contracts";
import { logError } from "@/lib/observability";
import { getGuestRestaurant } from "@/services/restaurant-store";

// Guest pages are read far more often than owners change them, so their data is cached per restaurant.
// Every change guests can see clears that restaurant's entry. The hourly refresh also catches a page
// going offline 30 days after its subscription ended.

function tagFor(restaurantId: string): string {
  return `guest-restaurant:${restaurantId}`;
}

export function getCachedGuestRestaurant(restaurantId: string): Promise<GuestRestaurant | null> {
  return unstable_cache(() => getGuestRestaurant(restaurantId), ["guest-restaurant", restaurantId], {
    tags: [tagFor(restaurantId)],
    revalidate: 3600,
  })();
}

/** Call after a change guests can see. The next visit reads fresh data rather than a stale copy. */
export function invalidateGuestRestaurant(restaurantId: string): void {
  try {
    revalidateTag(tagFor(restaurantId), { expire: 0 });
  } catch (error: unknown) {
    // Outside a Next.js server (unit tests) there is no cache to clear.
    if (process.env.NEXT_RUNTIME) logError("guest_cache_invalidation_failed", error, { restaurantId });
  }
}
