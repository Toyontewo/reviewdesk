import "server-only";
import { and, eq } from "drizzle-orm";
import { adminDb } from "@/db/client";
import { reviews, stripeEvents, workspaces } from "@/db/schema";
import type { BillingStore } from "./handle-stripe-event";

/**
 * Postgres implementation of BillingStore. Uses the admin connection on purpose: webhooks
 * have no signed-in user, and plan/Stripe columns are not writable by any app role.
 * Runs everything in one transaction (see handleStripeEvent for why).
 */
export function dbTransaction<T>(fn: (store: BillingStore) => Promise<T>): Promise<T> {
  return adminDb.transaction(async (tx) => {
    const store: BillingStore = {
      async recordEvent(id, type) {
        const inserted = await tx
          .insert(stripeEvents)
          .values({ id, type })
          .onConflictDoNothing()
          .returning({ id: stripeEvents.id });
        return inserted.length === 1;
      },

      async findWorkspaceIdByCustomer(customerId) {
        const [row] = await tx
          .select({ id: workspaces.id })
          .from(workspaces)
          .where(eq(workspaces.stripeCustomerId, customerId))
          .limit(1);
        return row?.id ?? null;
      },

      async getWorkspaceBilling(workspaceId) {
        // Row lock: concurrent events for the same workspace apply one after the other.
        const [row] = await tx
          .select({ plan: workspaces.plan, subscriptionId: workspaces.stripeSubscriptionId })
          .from(workspaces)
          .where(eq(workspaces.id, workspaceId))
          .for("update");
        return row ?? null;
      },

      async saveSubscription(s) {
        await tx
          .update(workspaces)
          .set({
            plan: s.plan,
            stripeCustomerId: s.customerId,
            stripeSubscriptionId: s.subscriptionId,
            subscriptionStatus: s.status,
            currentPeriodEnd: s.currentPeriodEnd,
            cancelAtPeriodEnd: s.cancelAtPeriodEnd,
          })
          .where(eq(workspaces.id, s.workspaceId));
      },

      async unlockReviews(workspaceId) {
        const unlocked = await tx
          .update(reviews)
          .set({ locked: false })
          .where(and(eq(reviews.workspaceId, workspaceId), eq(reviews.locked, true)))
          .returning({ id: reviews.id });
        return unlocked.length;
      },
    };
    return fn(store);
  });
}
