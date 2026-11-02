import { corsJson, corsOptions } from "@/lib/cors";
import { getMenuShare } from "@/services/menu-share-store";

type MenuShareRouteProps = {
  params: Promise<{ shareId: string }>;
};

export async function GET(request: Request, { params }: MenuShareRouteProps): Promise<Response> {
  const { shareId } = await params;
  const menu = await getMenuShare(shareId);
  return menu ? corsJson(request, { menu }) : corsJson(request, { error: "Shared menu not found." }, { status: 404 });
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}