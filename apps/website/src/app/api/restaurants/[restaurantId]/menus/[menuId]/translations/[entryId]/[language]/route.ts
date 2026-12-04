import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { loadRestaurant, withPlanLanguages, readJsonBody, restaurantErrorResponse } from "@/lib/restaurant-request";
import { getMenuDraft } from "@/services/restaurant-store";
import { resetTranslation, setOwnerTranslation } from "@/services/restaurant-translations";

type TranslationRouteProps = { params: Promise<{ restaurantId: string; menuId: string; entryId: string; language: string }> };

/** Body: `{ name, description?, pronunciation? }`. The owner's translation, which Sync never replaces. */
export async function PUT(request: Request, { params }: TranslationRouteProps): Promise<Response> {
  const { restaurantId, menuId, entryId, language } = await params;
  const loaded = await loadRestaurant(request, restaurantId, { change: true });
  if (loaded instanceof Response) return loaded;
  const parsed = await readJsonBody(request);
  if (parsed instanceof Response) return parsed;
  try {
    const translation = await setOwnerTranslation(withPlanLanguages(loaded.restaurant, loaded.access), menuId, entryId, language, parsed.body);
    return translation ? corsJson(request, { translation }) : apiError(request, 404, "not_found", "Menu entry or language not found.");
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_translation_save_failed");
  }
}

/** Removes the translation; the next Sync makes a new AI one, without using an edit. */
export async function DELETE(request: Request, { params }: TranslationRouteProps): Promise<Response> {
  const { restaurantId, menuId, entryId, language } = await params;
  const loaded = await loadRestaurant(request, restaurantId, { change: true });
  if (loaded instanceof Response) return loaded;
  try {
    if (!(await getMenuDraft(loaded.restaurant.id, menuId))) return apiError(request, 404, "not_found", "Menu not found.");
    await resetTranslation(menuId, entryId, language);
    return corsJson(request, { success: true });
  } catch (error: unknown) {
    return restaurantErrorResponse(request, error, "restaurant_translation_reset_failed");
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}
