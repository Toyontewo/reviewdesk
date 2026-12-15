/**
 * Creates or resets the demo account (demo@reviewdesk.app) and its workspace.
 *
 *   npm run db:seed-demo
 *
 * Uses DATABASE_URL and SUPABASE_SECRET_KEY from .env.local. Production runs the same code
 * nightly through the Vercel cron at /api/cron/reset-demo.
 */
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";

// The app's server modules import "server-only", a marker that Next.js resolves at build
// time. Outside Next it doesn't exist, so map it to an empty module (as vitest.config does).
const stub = new URL("../tests/stubs/server-only.ts", import.meta.url).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: stub, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// Imported after the env is loaded: the DB client validates env vars at import time.
const { resetDemo } = await import("../src/server/demo/reset");

const result = await resetDemo();
console.log("Demo reset:", result);
process.exit(0);
