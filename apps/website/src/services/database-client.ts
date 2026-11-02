import postgres, { type Sql } from "postgres";

const clients = new Map<string, Sql<Record<string, unknown>>>();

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