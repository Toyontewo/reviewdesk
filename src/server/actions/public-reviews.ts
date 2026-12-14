"use server";

import { and, count, eq, gte, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { after } from "next/server";
import { adminDb } from "@/db/client";
import { businesses, reviews, workspaces } from "@/db/schema";
import { fieldErrorsFrom, type ActionState } from "@/lib/action-state";
import { serverEnv } from "@/lib/env.server";
import { shouldLockReview, startOfUtcMonth } from "@/lib/plans";
import { clientIp, hashIp, HONEYPOT_FIELD, isRateLimited, RATE_LIMITS } from "@/lib/spam";
import { submitReviewSchema } from "@/lib/validation/reviews";
import { notifyNewReview } from "@/server/notifications";

const THANKS = "Thanks! Your review has been sent.";

/**
 * Public, unauthenticated review submission. Uses the admin connection on purpose: there's
 * no user to apply RLS to, and this is the one write path for reviews, so every check lives
 * here: Zod validation, honeypot, per-IP rate limit, and the monthly quota.
 */
export async function submitReview(_prev: ActionState, formData: FormData): Promise<ActionState> {
  // Honeypot filled: pretend it worked so bots don't learn to adapt.
  if (String(formData.get(HONEYPOT_FIELD) ?? "") !== "") return { success: THANKS };

  const parsed = submitReviewSchema.safeParse(Object.fromEntries(formData));
  const values = {
    rating: String(formData.get("rating") ?? ""),
    comment: String(formData.get("comment") ?? ""),
    customerName: String(formData.get("customerName") ?? ""),
    customerEmail: String(formData.get("customerEmail") ?? ""),
  };
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error), values };
  const input = parsed.data;

  const ipHash = hashIp(clientIp(await headers()), serverEnv.IP_HASH_SALT);

  const outcome = await adminDb.transaction(async (tx) => {
    const [business] = await tx
      .select({ id: businesses.id, workspaceId: businesses.workspaceId })
      .from(businesses)
      .where(eq(businesses.slug, input.businessSlug))
      .limit(1);
    if (!business) return "not_found" as const;

    const minutesAgo = (m: number) => sql`now() - make_interval(mins => ${m})`;
    const [recent] = await tx
      .select({
        perBusiness: sql<number>`count(*) filter (where ${reviews.businessId} = ${business.id}
          and ${reviews.createdAt} > ${minutesAgo(RATE_LIMITS.perBusiness.windowMinutes)})`.mapWith(Number),
        global: count(),
      })
      .from(reviews)
      .where(and(eq(reviews.ipHash, ipHash), gte(reviews.createdAt, minutesAgo(RATE_LIMITS.global.windowMinutes))));
    if (isRateLimited(recent)) return "rate_limited" as const;

    // Lock the workspace row so concurrent submissions can't both slip under the quota.
    const [ws] = await tx
      .select({ plan: workspaces.plan })
      .from(workspaces)
      .where(eq(workspaces.id, business.workspaceId))
      .for("update");

    const [{ accepted }] = await tx
      .select({ accepted: count() })
      .from(reviews)
      .where(
        and(
          eq(reviews.workspaceId, business.workspaceId),
          eq(reviews.locked, false),
          gte(reviews.createdAt, startOfUtcMonth()),
        ),
      );

    const [inserted] = await tx.insert(reviews).values({
      workspaceId: business.workspaceId,
      businessId: business.id,
      rating: input.rating,
      comment: input.comment,
      customerName: input.customerName,
      customerEmail: input.customerEmail,
      locked: shouldLockReview(ws.plan, accepted),
      ipHash,
    }).returning({ id: reviews.id });
    return { reviewId: inserted.id };
  });

  if (outcome === "not_found") return { error: "This review link is no longer active.", values };
  if (outcome === "rate_limited") {
    return { error: "You've sent several reviews in a short time. Please try again later.", values };
  }

  // Email the owner after the response is sent: never slows down or fails the submission.
  after(() =>
    notifyNewReview(outcome.reviewId).catch((e) => console.error("[notify] new review email failed", e)),
  );
  return { success: THANKS };
}
