import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { serverEnv } from "@/lib/env.server";
import * as schema from "./schema";

// One pool per server instance; reused across hot reloads in dev.
const globalForDb = globalThis as unknown as { pg?: ReturnType<typeof postgres> };

const client =
  globalForDb.pg ??
  postgres(serverEnv.DATABASE_URL, {
    // Supabase's transaction pooler (pgbouncer-style) doesn't support prepared statements.
    prepare: false,
    max: 5,
    // Serverless instances sit idle between requests; give pooler connections back promptly.
    idle_timeout: 20,
    connect_timeout: 10,
  });

if (process.env.NODE_ENV !== "production") globalForDb.pg = client;

/**
 * Connects as the `postgres` role, which owns the tables and therefore BYPASSES RLS.
 * Only for: the public review endpoint, the Stripe webhook, the seed script, and
 * token-keyed lookups (invite preview). Everything user-facing goes through `withRls`.
 */
export const adminDb = drizzle(client, { schema });

export type Db = typeof adminDb;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
