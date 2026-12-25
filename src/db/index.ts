import { Pool } from "@neondatabase/serverless";
import { drizzle, type NeonDatabase } from "drizzle-orm/neon-serverless";
import * as schema from "@/src/db/schema";
import { getDatabaseUrl } from "@/src/lib/env";

export type AppDb = NeonDatabase<typeof schema>;

let cachedPool: Pool | null = null;
let cachedDb: AppDb | null = null;

export function getDb(): AppDb {
  if (cachedDb) {
    return cachedDb;
  }
  const connectionString = getDatabaseUrl();
  cachedPool = new Pool({
    connectionString,
    idleTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  });
  // Handle transient Neon idle WebSocket disconnects without crashing the server
  // or printing the pool object (which holds the connection string).
  cachedPool.on("error", () => {
    // Pool automatically discards the broken client and reconnects on next query.
  });
  cachedDb = drizzle(cachedPool, { schema });
  return cachedDb;
}

export async function closeDb(): Promise<void> {
  if (cachedPool) {
    await cachedPool.end();
    cachedPool = null;
    cachedDb = null;
  }
}
