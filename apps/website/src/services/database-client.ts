import postgres, { type Sql, type TransactionSql } from "postgres";
import { isProductionEnvironment } from "./environment";

export type DatabaseTransaction = TransactionSql<Record<string, unknown>>;

export class DatabaseConfigurationError extends Error {}

const clients = new Map<string, Sql<Record<string, unknown>>>();

// Without a database URL, stores fall back to per-process memory, which is only acceptable outside production.
export function getDatabaseUrl(): string | undefined {
  const databaseUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL || undefined;
  if (!databaseUrl && isProductionEnvironment()) throw new DatabaseConfigurationError("DATABASE_URL is required in production.");
  return databaseUrl;
}

export function getDatabaseClient(databaseUrl: string): Sql<Record<string, unknown>> {
  const existing = clients.get(databaseUrl);
  if (existing) return existing;

  const client = postgres(databaseUrl, {
    ssl: databaseUrl.includes("sslmode=require") ? "require" : undefined,
    connect_timeout: 10,
    max: 1,
    idle_timeout: 20,
    max_lifetime: 60 * 5,
  });
  clients.set(databaseUrl, client);
  return client;
}