import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

// Read the same .env.local as the app (CI passes env vars directly instead).
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  // Migrations run over the direct/session connection; the app uses the transaction pooler.
  dbCredentials: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "" },
  // Supabase owns these roles; Drizzle must not try to create or drop them.
  entities: { roles: { provider: "supabase" } },
  schemaFilter: ["public"],
  strict: true,
  verbose: true,
});
