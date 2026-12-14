import "server-only";
import { z } from "zod";

/** Server-only secrets. Importing this from a Client Component fails the build. */
const serverSchema = z.object({
  // Supabase "Transaction pooler" string (port 6543). Used by the app at runtime.
  DATABASE_URL: z.string().startsWith("postgres"),
});

const parsed = serverSchema.safeParse({
  DATABASE_URL: process.env.DATABASE_URL,
});

if (!parsed.success) {
  const missing = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
  throw new Error(`Invalid server environment variables: ${missing}. See .env.example.`);
}

export const serverEnv = parsed.data;
