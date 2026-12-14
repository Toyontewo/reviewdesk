import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { adminDb } from "@/db/client";
import { withRls } from "@/db/rls";
import { businesses, reviews } from "@/db/schema";

export const businessTag = (slug: string) => `business:${slug}`;

/** Businesses in a workspace with their (visible) review counts. */
export async function listBusinesses(workspaceId: string) {
  return withRls((tx) =>
    tx
      .select({
        id: businesses.id,
        name: businesses.name,
        slug: businesses.slug,
        createdAt: businesses.createdAt,
        reviewCount: sql<number>`count(${reviews.id})`.mapWith(Number),
      })
      .from(businesses)
      .leftJoin(reviews, eq(reviews.businessId, businesses.id))
      .where(eq(businesses.workspaceId, workspaceId))
      .groupBy(businesses.id)
      .orderBy(asc(businesses.createdAt)),
  );
}

/**
 * Public lookup for /r/[slug]. Cached across requests (it's public, non-user data) and
 * invalidated with updateTag(businessTag(slug)) when the business is renamed or deleted.
 */
export async function getPublicBusiness(slug: string) {
  "use cache";
  cacheTag(businessTag(slug));
  cacheLife("hours");

  const [row] = await adminDb
    .select({ name: businesses.name, slug: businesses.slug })
    .from(businesses)
    .where(eq(businesses.slug, slug))
    .limit(1);
  return row ?? null;
}
