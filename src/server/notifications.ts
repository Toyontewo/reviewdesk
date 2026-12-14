import "server-only";
import { and, count, eq, gte, sql } from "drizzle-orm";
import { adminDb } from "@/db/client";
import { businesses, profiles, reviews, workspaces } from "@/db/schema";
import { siteUrl } from "@/lib/env";
import { PLAN_LIMITS } from "@/lib/plans";
import { sendEmail } from "./email/send";
import { newReviewEmail, quotaReachedEmail } from "./email/templates";

const monthStart = sql`date_trunc('month', now() at time zone 'utc') at time zone 'utc'`;

/**
 * Emails the workspace owner about a new review. Runs after the response is sent (via
 * `after()` in submitReview), so it never slows down or fails the public form.
 *
 * - Unlocked review: "New 4★ review for X", with the comment, reply-to set to the customer.
 * - Locked (over the Free quota): the content is hidden in the app, so it's never emailed.
 *   Instead the owner gets ONE "limit reached" email per month: on the first locked review.
 *
 * Admin connection: there's no signed-in user here, and it only reads.
 */
export async function notifyNewReview(reviewId: string) {
  const [row] = await adminDb
    .select({
      rating: reviews.rating,
      comment: reviews.comment,
      customerName: reviews.customerName,
      customerEmail: reviews.customerEmail,
      locked: reviews.locked,
      workspaceId: workspaces.id,
      workspaceName: workspaces.name,
      workspaceSlug: workspaces.slug,
      isDemo: workspaces.isDemo,
      businessName: businesses.name,
      ownerEmail: profiles.email,
    })
    .from(reviews)
    .innerJoin(businesses, eq(businesses.id, reviews.businessId))
    .innerJoin(workspaces, eq(workspaces.id, reviews.workspaceId))
    .innerJoin(profiles, eq(profiles.id, workspaces.ownerId))
    .where(eq(reviews.id, reviewId))
    .limit(1);

  // Demo workspace: anyone can post to its public page; don't email from it.
  if (!row || row.isDemo) return;

  if (!row.locked) {
    const email = newReviewEmail({
      businessName: row.businessName,
      rating: row.rating,
      comment: row.comment,
      customerName: row.customerName,
      customerEmail: row.customerEmail,
      dashboardUrl: siteUrl(`/w/${row.workspaceSlug}/reviews`),
    });
    await sendEmail({
      ...email,
      to: row.ownerEmail,
      replyTo: row.customerEmail ?? undefined,
      tag: "new_review",
      idempotencyKey: `new-review-${reviewId}`,
    });
    return;
  }

  const [{ lockedThisMonth }] = await adminDb
    .select({ lockedThisMonth: count() })
    .from(reviews)
    .where(and(eq(reviews.workspaceId, row.workspaceId), eq(reviews.locked, true), gte(reviews.createdAt, monthStart)));
  if (lockedThisMonth !== 1) return;

  const month = new Date().toISOString().slice(0, 7);
  await sendEmail({
    ...quotaReachedEmail({
      workspaceName: row.workspaceName,
      limit: PLAN_LIMITS.free.reviewsPerMonth,
      billingUrl: siteUrl(`/w/${row.workspaceSlug}/settings/billing`),
    }),
    to: row.ownerEmail,
    tag: "quota_reached",
    // One per workspace per month, even if two locked reviews race to count 1.
    idempotencyKey: `quota-reached-${row.workspaceId}-${month}`,
  });
}
