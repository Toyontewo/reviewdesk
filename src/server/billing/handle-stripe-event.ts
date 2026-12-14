import type Stripe from "stripe";
import { fromUnix, planForStatus } from "@/lib/billing";
import type { Plan } from "@/lib/plans";

/*
 * Stripe webhook processing, written against two small interfaces so it can be unit-tested
 * with in-memory fakes (no database, no network):
 *
 *   BillingGateway  reads the current subscription from Stripe
 *   BillingStore    reads/writes our database, inside one transaction
 *
 * Design:
 * 1. Never trust the event payload's snapshot. Events can arrive late, twice, or out of order
 *    (an old `updated` after a newer one). We re-fetch the subscription from Stripe and apply
 *    its CURRENT state, so processing order doesn't matter.
 * 2. Idempotency: the event id is recorded in the same transaction as the changes. A redelivery
 *    finds the id and is a no-op; a crash mid-way rolls both back and Stripe retries.
 * 3. The network call happens before the transaction opens, so no DB locks are held while
 *    waiting on Stripe.
 */

export const HANDLED_EVENTS = new Set<string>([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
]);

export type SubscriptionSnapshot = {
  workspaceId: string;
  customerId: string;
  subscriptionId: string;
  status: string;
  plan: Plan;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
};

export interface BillingGateway {
  retrieveSubscription(id: string): Promise<Stripe.Subscription>;
}

export interface BillingStore {
  /** Inserts the event id. Returns false if it was already recorded (duplicate delivery). */
  recordEvent(id: string, type: string): Promise<boolean>;
  findWorkspaceIdByCustomer(customerId: string): Promise<string | null>;
  getWorkspaceBilling(workspaceId: string): Promise<{ plan: Plan; subscriptionId: string | null } | null>;
  saveSubscription(snapshot: SubscriptionSnapshot): Promise<void>;
  /** Over-quota reviews kept while on Free become visible after upgrading. Returns count. */
  unlockReviews(workspaceId: string): Promise<number>;
}

export type HandleResult =
  | { status: "ignored"; reason: string }
  | { status: "duplicate" }
  | { status: "skipped"; reason: string }
  | { status: "applied"; workspaceId: string; plan: Plan; unlocked: number };

const idOf = (v: string | { id: string } | null | undefined) => (typeof v === "string" ? v : (v?.id ?? null));

export async function handleStripeEvent(
  event: Stripe.Event,
  deps: { gateway: BillingGateway; transaction: <T>(fn: (store: BillingStore) => Promise<T>) => Promise<T> },
): Promise<HandleResult> {
  if (!HANDLED_EVENTS.has(event.type)) return { status: "ignored", reason: `unhandled type ${event.type}` };

  // Work out which subscription this is about, plus a workspace hint when the event has one.
  let subscriptionId: string | null;
  let workspaceHint: string | null = null;

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.mode !== "subscription") return { status: "ignored", reason: "not a subscription checkout" };
    subscriptionId = idOf(session.subscription);
    workspaceHint = session.client_reference_id ?? null;
  } else {
    subscriptionId = (event.data.object as Stripe.Subscription).id;
  }
  if (!subscriptionId) return { status: "ignored", reason: "no subscription on event" };

  // 1. Current truth from Stripe (outside the transaction).
  const sub = await deps.gateway.retrieveSubscription(subscriptionId);
  const customerId = idOf(sub.customer);
  if (!customerId) return { status: "skipped", reason: "subscription has no customer" };

  // In this API version the billing period lives on the subscription items.
  const periodEnd = Math.max(0, ...sub.items.data.map((item) => item.current_period_end ?? 0));
  const plan = planForStatus(sub.status);

  return deps.transaction(async (store) => {
    // 2. Idempotency.
    if (!(await store.recordEvent(event.id, event.type))) return { status: "duplicate" } as const;

    const workspaceId =
      sub.metadata?.workspaceId || workspaceHint || (await store.findWorkspaceIdByCustomer(customerId));
    if (!workspaceId) return { status: "skipped", reason: `no workspace for customer ${customerId}` } as const;

    const current = await store.getWorkspaceBilling(workspaceId);
    if (!current) return { status: "skipped", reason: `workspace ${workspaceId} not found` } as const;

    // A late event about an OLD subscription must not downgrade a workspace that has since
    // started a different one (e.g. cancelled, then subscribed again).
    if (current.subscriptionId && current.subscriptionId !== sub.id && plan === "free") {
      return { status: "skipped", reason: `stale event for replaced subscription ${sub.id}` } as const;
    }

    await store.saveSubscription({
      workspaceId,
      customerId,
      subscriptionId: sub.id,
      status: sub.status,
      plan,
      currentPeriodEnd: fromUnix(periodEnd),
      cancelAtPeriodEnd: sub.cancel_at_period_end,
    });

    const unlocked = plan === "pro" ? await store.unlockReviews(workspaceId) : 0;
    return { status: "applied", workspaceId, plan, unlocked } as const;
  });
}
