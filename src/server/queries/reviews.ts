import "server-only";
import { and, asc, desc, eq, gte, inArray, lt, sql, type SQL } from "drizzle-orm";
import { withRls } from "@/db/rls";
import { businesses, profiles, reviewNotes, reviews } from "@/db/schema";
import { REVIEWS_PAGE_SIZE, type ReviewFilters } from "@/lib/validation/reviews";

const currentUserId = sql`(select auth.uid())`;

/*
 * All queries run under RLS (withRls), so locked reviews and other tenants' rows are
 * filtered by Postgres. The explicit workspace_id filters are for index use and to scope
 * to the workspace in the URL when a user belongs to several.
 *
 * Time windows are computed in SQL (now()) so every count uses the database clock.
 */

const monthStart = sql`date_trunc('month', now() at time zone 'utc') at time zone 'utc'`;

export async function getReviewStats(workspaceId: string) {
  return withRls(async (tx) => {
    const [[stats], distribution, [{ locked }]] = await Promise.all([
      tx
        .select({
          total: sql<number>`count(*)`.mapWith(Number),
          average: sql<number | null>`round(avg(${reviews.rating}), 2)`.mapWith((v) => (v == null ? null : Number(v))),
          last7: sql<number>`count(*) filter (where ${reviews.createdAt} >= now() - interval '7 days')`.mapWith(Number),
          prev7: sql<number>`count(*) filter (where ${reviews.createdAt} >= now() - interval '14 days'
                                              and ${reviews.createdAt} < now() - interval '7 days')`.mapWith(Number),
          needsReply: sql<number>`count(*) filter (where ${reviews.status} = 'new')`.mapWith(Number),
          flagged: sql<number>`count(*) filter (where ${reviews.status} = 'flagged')`.mapWith(Number),
          // Unlocked reviews this month = what counts toward the Free quota.
          thisMonth: sql<number>`count(*) filter (where ${reviews.createdAt} >= ${monthStart})`.mapWith(Number),
        })
        .from(reviews)
        .where(eq(reviews.workspaceId, workspaceId)),
      tx
        .select({ rating: reviews.rating, count: sql<number>`count(*)`.mapWith(Number) })
        .from(reviews)
        .where(eq(reviews.workspaceId, workspaceId))
        .groupBy(reviews.rating),
      tx.execute<{ locked: number }>(sql`select private.locked_review_count(${workspaceId}) as locked`),
    ]);

    const byRating = [5, 4, 3, 2, 1].map((rating) => ({
      rating,
      count: distribution.find((d) => d.rating === rating)?.count ?? 0,
    }));
    return { ...stats, byRating, locked: Number(locked) };
  });
}
export type ReviewStats = Awaited<ReturnType<typeof getReviewStats>>;

function filterConditions(workspaceId: string, f: ReviewFilters): SQL[] {
  const where: SQL[] = [eq(reviews.workspaceId, workspaceId)];
  if (f.status) where.push(eq(reviews.status, f.status));
  if (f.rating) where.push(eq(reviews.rating, f.rating));
  if (f.business) where.push(eq(reviews.businessId, f.business));
  // Dates are whole UTC days; `to` is inclusive.
  if (f.from) where.push(gte(reviews.createdAt, sql`${f.from}::date`));
  if (f.to) where.push(lt(reviews.createdAt, sql`${f.to}::date + 1`));
  return where;
}

/** One page of reviews plus the total matching count, newest first. */
export async function listReviews(workspaceId: string, filters: ReviewFilters) {
  return withRls(async (tx) => {
    const rows = await tx
      .select({
        id: reviews.id,
        rating: reviews.rating,
        comment: reviews.comment,
        customerName: reviews.customerName,
        customerEmail: reviews.customerEmail,
        status: reviews.status,
        createdAt: reviews.createdAt,
        businessName: businesses.name,
        total: sql<number>`count(*) over ()`.mapWith(Number),
      })
      .from(reviews)
      .innerJoin(businesses, eq(businesses.id, reviews.businessId))
      .where(and(...filterConditions(workspaceId, filters)))
      .orderBy(desc(reviews.createdAt), desc(reviews.id))
      .limit(REVIEWS_PAGE_SIZE)
      .offset((filters.page - 1) * REVIEWS_PAGE_SIZE);

    const ids = rows.map((r) => r.id);
    const notes = ids.length
      ? await tx
          .select({
            id: reviewNotes.id,
            reviewId: reviewNotes.reviewId,
            body: reviewNotes.body,
            createdAt: reviewNotes.createdAt,
            authorName: profiles.fullName,
            authorEmail: profiles.email,
            isMine: sql<boolean>`${reviewNotes.authorId} = ${currentUserId}`,
          })
          .from(reviewNotes)
          .innerJoin(profiles, eq(profiles.id, reviewNotes.authorId))
          .where(inArray(reviewNotes.reviewId, ids))
          .orderBy(asc(reviewNotes.createdAt))
      : [];

    return {
      total: rows[0]?.total ?? 0,
      reviews: rows.map((r) => ({ ...r, notes: notes.filter((n) => n.reviewId === r.id) })),
    };
  });
}
export type ReviewListItem = Awaited<ReturnType<typeof listReviews>>["reviews"][number];

/** For the business filter dropdown. */
export async function listBusinessOptions(workspaceId: string) {
  return withRls((tx) =>
    tx
      .select({ id: businesses.id, name: businesses.name })
      .from(businesses)
      .where(eq(businesses.workspaceId, workspaceId))
      .orderBy(asc(businesses.name)),
  );
}
