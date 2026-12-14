import "server-only";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/**
 * Current user, verified with the Supabase Auth server (getUser, not getSession,
 * which only reads the cookie and can be spoofed). Cached per request.
 * io(): request-time only, never part of a prerender (see withRls in src/db/rls.ts).
 */
export const getUser = cache(async () => {
  await io();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

/** Use at the top of every protected page, layout and action. */
export async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}
