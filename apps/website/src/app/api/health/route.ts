import { NextResponse } from "next/server";
import { getPendingMigrations } from "@/db/migrations";
import { logError } from "@/lib/observability";
import { getDatabaseClient, getDatabaseUrl } from "@/services/database-client";
import { isAuthSecretConfigured } from "@/services/mobile-auth-token";

export const runtime = "nodejs";

type HealthProblem = "auth_secret" | "database_url" | "database_unreachable" | "migrations_pending";

async function databaseProblem(): Promise<HealthProblem | null> {
  let databaseUrl: string | undefined;
  try {
    databaseUrl = getDatabaseUrl();
  } catch {
    return "database_url";
  }
  // Without a database (local development only), stores use memory and there is nothing to migrate.
  if (!databaseUrl) return null;
  try {
    const pending = await getPendingMigrations(getDatabaseClient(databaseUrl));
    return pending === null || pending.length > 0 ? "migrations_pending" : null;
  } catch (error) {
    logError("health_database_check_failed", error);
    return "database_unreachable";
  }
}

// Problems name what to fix (see the release checklist) without revealing configuration values.
export async function GET(): Promise<NextResponse<{ ok: boolean; problems: HealthProblem[] }>> {
  const problems: HealthProblem[] = [];
  if (!isAuthSecretConfigured()) problems.push("auth_secret");
  const database = await databaseProblem();
  if (database) problems.push(database);
  return NextResponse.json({ ok: problems.length === 0, problems }, { status: problems.length === 0 ? 200 : 503 });
}
