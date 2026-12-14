import "server-only";
import { sql } from "drizzle-orm";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { adminDb, type Tx } from "./client";

/**
 * Run queries as the signed-in user, with Postgres Row Level Security enforced.
 *
 * Inside one transaction we:
 *   1. load the user's VERIFIED JWT claims into `request.jwt.claims` (what auth.uid() / auth.jwt() read)
 *   2. switch to the `authenticated` role, which does not bypass RLS
 * Both settings are transaction-local, so the pooled connection is clean afterwards.
 *
 * Claims come from supabase.auth.getClaims(), which verifies the JWT signature. Decoding the
 * cookie without verifying (as some examples do) would let a forged cookie impersonate anyone.
 * Values are bound as parameters, never string-interpolated into SQL.
 *
 * `await io()` first: this is per-user, per-request work, and getClaims() checks token expiry
 * against the clock. With Partial Prefetching, cookies can resolve during a prerender, so
 * without io() that clock read happens mid-prerender and Next.js rejects it.
 */
export async function withRls<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  await io();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) redirect("/login");

  const claims = JSON.stringify(data.claims);

  return adminDb.transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('request.jwt.claims', ${claims}, true), set_config('role', 'authenticated', true)`,
    );
    return fn(tx);
  });
}
