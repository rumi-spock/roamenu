import { apiError } from "@/lib/api-error";
import { corsJson, corsOptions } from "@/lib/cors";
import { getMenuShare } from "@/services/menu-share-store";

type MenuShareRouteProps = {
  params: Promise<{ shareId: string }>;
};

export async function GET(request: Request, { params }: MenuShareRouteProps): Promise<Response> {
  const { shareId } = await params;
  const menu = await getMenuShare(shareId);
  return menu ? corsJson(request, { menu }) : apiError(request, 404, "not_found", "Shared menu not found.");
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}