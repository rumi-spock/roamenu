import { NextResponse } from "next/server";
import { getMobilePageTranslationPack } from "@/services/mobile-page-translation-packs";
import { corsJson, corsOptions } from "@/lib/cors";

const languagePattern = /^[a-z]{2,3}(?:-[A-Z]{2})?$/;

export async function GET(
  request: Request,
  context: { params: Promise<{ language: string }> },
): Promise<NextResponse> {
  const { language } = await context.params;
  if (!languagePattern.test(language)) {
    return corsJson(request, { error: "Invalid language code." }, { status: 400 });
  }

  const pack = getMobilePageTranslationPack(language);
  if (!pack) {
    return corsJson(request, { error: "Translation pack unavailable." }, { status: 404 });
  }

  return corsJson(request, pack, {
    headers: {
      "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
    },
  });
}

export function OPTIONS(request: Request): NextResponse { return corsOptions(request); }
