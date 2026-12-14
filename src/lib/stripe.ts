import "server-only";
import Stripe from "stripe";
import { z } from "zod";

/*
 * Stripe config is validated lazily (on first use), not at import: the rest of the app keeps
 * working in environments without billing keys, and only billing features report the gap.
 */
const stripeEnvSchema = z.object({
  STRIPE_SECRET_KEY: z.string().regex(/^(sk|rk)_(test|live)_/, "must be a Stripe secret or restricted key"),
  STRIPE_WEBHOOK_SECRET: z.string().startsWith("whsec_"),
  STRIPE_PRO_PRICE_ID: z.string().startsWith("price_"),
});
export type StripeEnv = z.infer<typeof stripeEnvSchema>;

export class BillingNotConfiguredError extends Error {
  constructor(detail: string) {
    super(`Stripe is not configured: ${detail}. See .env.example.`);
  }
}

let cached: { client: Stripe; env: StripeEnv } | null = null;

export function getStripe() {
  if (cached) return cached;
  const parsed = stripeEnvSchema.safeParse({
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    STRIPE_PRO_PRICE_ID: process.env.STRIPE_PRO_PRICE_ID,
  });
  if (!parsed.success) {
    throw new BillingNotConfiguredError(parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join(", "));
  }
  // No apiVersion override: the SDK pins the API version it was generated for.
  const client = new Stripe(parsed.data.STRIPE_SECRET_KEY, {
    appInfo: { name: "ReviewDesk" },
    maxNetworkRetries: 2,
  });
  cached = { client, env: parsed.data };
  return cached;
}

export function isBillingConfigured() {
  try {
    getStripe();
    return true;
  } catch {
    return false;
  }
}
