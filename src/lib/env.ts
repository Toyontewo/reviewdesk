import { z } from "zod";

/**
 * Public env vars (safe in the browser bundle).
 * Each key is read with a literal `process.env.X` so Next can inline it at build time.
 * Server-only secrets live in `env.server.ts` so they can never leak into a client import.
 */
const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  NEXT_PUBLIC_SITE_URL: z.url(),
});

const parsed = publicSchema.safeParse({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
});

if (!parsed.success) {
  const missing = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
  throw new Error(`Invalid public environment variables: ${missing}. See .env.example.`);
}

export const publicEnv = parsed.data;

/** Absolute URL on this site, e.g. siteUrl("/auth/callback"). */
export function siteUrl(path: string) {
  return new URL(path, publicEnv.NEXT_PUBLIC_SITE_URL).toString();
}

/**
 * Google sign-in needs the Google provider enabled in Supabase (an OAuth client from Google
 * Cloud). Until then the button stays hidden instead of leading to a provider error.
 */
export const googleAuthEnabled = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true";
