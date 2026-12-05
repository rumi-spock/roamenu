// The in-memory stand-ins for the database (local development and tests, without DATABASE_URL).
// Next.js loads separate copies of server modules for pages and for API routes, so a plain module-level
// Map would give a page and a route different data: a session started by a sign-in route would be
// unknown to the owner pages. Stores the pages read keep their memory here, once per process.

const registry = globalThis as typeof globalThis & { __roamenuMemoryStores?: Map<string, unknown> };

export function sharedMemory<T>(name: string, create: () => T): T {
  registry.__roamenuMemoryStores ??= new Map();
  if (!registry.__roamenuMemoryStores.has(name)) registry.__roamenuMemoryStores.set(name, create());
  return registry.__roamenuMemoryStores.get(name) as T;
}
