import { corsJson, corsOptions } from "@/lib/cors";
import { createMenuShare } from "@/services/menu-share-store";

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return corsJson(request, { error: "Invalid menu." }, { status: 400 });
  }

  try {
    const shareId = await createMenuShare(body);
    return corsJson(request, { shareId }, { status: 201 });
  } catch (error: unknown) {
    return corsJson(request, { error: error instanceof Error ? error.message : "Unable to create a share link." }, { status: 400 });
  }
}

export function OPTIONS(request: Request): Response {
  return corsOptions(request);
}