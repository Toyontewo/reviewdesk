import "server-only";
import { and, count, eq, gte, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { withRls } from "@/db/rls";
import { businesses, reviews, workspaces } from "@/db/schema";
import { getStripe } from "@/lib/stripe";

const monthStart = sql`date_trunc('month', now() at time zone 'utc') at time zone 'utc'`;

/** Plan, subscription state and usage for the billing page. Readable by any member (RLS). */
export async function getBillingOverview(workspaceId: string) {
  return withRls(async (tx) => {
    const [[ws], [{ businessCount }], [{ reviewsThisMonth }], [{ locked }]] = await Promise.all([
      tx
        .select({
          plan: workspaces.plan,
          status: workspaces.subscriptionStatus,
          currentPeriodEnd: workspaces.currentPeriodEnd,
          cancelAtPeriodEnd: workspaces.cancelAtPeriodEnd,
          hasCustomer: sql<boolean>`${workspaces.stripeCustomerId} is not null`,
        })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId)),
      tx.select({ businessCount: count() }).from(businesses).where(eq(businesses.workspaceId, workspaceId)),
      tx
        .select({ reviewsThisMonth: count() })
        .from(reviews)
        .where(and(eq(reviews.workspaceId, workspaceId), gte(reviews.createdAt, monthStart))),
      tx.execute<{ locked: number }>(sql`select private.locked_review_count(${workspaceId}) as locked`),
    ]);
    return { ...ws, businessCount, reviewsThisMonth, locked: Number(locked) };
  });
}

/**
 * "$19 / month" from the real Stripe price, so the page can't drift from what Checkout
 * charges. Cached for hours (prices rarely change); null if billing isn't configured.
 */
export async function getProPriceLabel(): Promise<string | null> {
  "use cache";
  cacheTag("stripe-pro-price");
  cacheLife("hours");
  try {
    const { client, env } = getStripe();
    const price = await client.prices.retrieve(env.STRIPE_PRO_PRICE_ID);
    if (price.unit_amount == null) return null;
    const amount = new Intl.NumberFormat("en", {
      style: "currency",
      currency: price.currency,
      minimumFractionDigits: price.unit_amount % 100 === 0 ? 0 : 2,
    }).format(price.unit_amount / 100);
    const interval = price.recurring?.interval;
    return interval ? `${amount} / ${interval}` : amount;
  } catch {
    return null;
  }
}
