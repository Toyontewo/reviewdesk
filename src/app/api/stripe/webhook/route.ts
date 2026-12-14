import type Stripe from "stripe";
import { BillingNotConfiguredError, getStripe } from "@/lib/stripe";
import { dbTransaction } from "@/server/billing/db-store";
import { handleStripeEvent } from "@/server/billing/handle-stripe-event";

/**
 * Stripe webhook endpoint. Excluded from the auth proxy (see src/proxy.ts matcher): Stripe
 * authenticates itself with the signature header, verified against the raw body.
 *
 * Status codes matter here, Stripe retries anything that isn't 2xx:
 *   400  bad/missing signature: not from Stripe, don't retry
 *   500  our failure (DB down, Stripe API error): retry later, nothing was half-applied
 *   200  processed, duplicate, or deliberately ignored
 */
export async function POST(request: Request) {
  let stripe: ReturnType<typeof getStripe>;
  try {
    stripe = getStripe();
  } catch (e) {
    if (e instanceof BillingNotConfiguredError) {
      console.error("[stripe webhook]", e.message);
      return Response.json({ error: "billing not configured" }, { status: 500 });
    }
    throw e;
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) return Response.json({ error: "missing signature" }, { status: 400 });

  let event: Stripe.Event;
  try {
    // Must be the exact raw body: re-serialized JSON would fail verification.
    const body = await request.text();
    event = stripe.client.webhooks.constructEvent(body, signature, stripe.env.STRIPE_WEBHOOK_SECRET);
  } catch {
    return Response.json({ error: "invalid signature" }, { status: 400 });
  }

  try {
    const result = await handleStripeEvent(event, {
      gateway: { retrieveSubscription: (id) => stripe.client.subscriptions.retrieve(id) },
      transaction: dbTransaction,
    });
    if (result.status !== "ignored") console.info(`[stripe webhook] ${event.type} ${event.id} ${JSON.stringify(result)}`);
    return Response.json({ received: true, result: result.status });
  } catch (e) {
    console.error("[stripe webhook] failed", event.type, event.id, e);
    return Response.json({ error: "processing failed" }, { status: 500 });
  }
}
