import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { publicEnv } from "@/lib/env";

/**
 * Supabase admin client (secret key, bypasses RLS and can manage auth users).
 * Only the demo account needs it: the one-click demo sign-in and the nightly reset.
 * Validated lazily so the rest of the app runs without SUPABASE_SECRET_KEY.
 */
export class AdminNotConfiguredError extends Error {
  constructor() {
    super("SUPABASE_SECRET_KEY is not set. See .env.example.");
  }
}

let client: SupabaseClient | undefined;

export function createAdminClient() {
  if (client) return client;
  const key = z.string().startsWith("sb_secret_").safeParse(process.env.SUPABASE_SECRET_KEY);
  if (!key.success) throw new AdminNotConfiguredError();
  client = createClient(publicEnv.NEXT_PUBLIC_SUPABASE_URL, key.data, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
