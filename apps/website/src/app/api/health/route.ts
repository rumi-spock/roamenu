import { NextResponse } from "next/server";
import { getDatabaseUrl } from "@/services/database-client";
import { isAuthSecretConfigured } from "@/services/mobile-auth-token";

function isDatabaseConfigured(): boolean {
  try {
    getDatabaseUrl();
    return true;
  } catch {
    return false;
  }
}

export function GET(): NextResponse<{ ok: boolean }> {
  const ok = isAuthSecretConfigured() && isDatabaseConfigured();
  return NextResponse.json({ ok }, { status: ok ? 200 : 503 });
}
