import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Inbox, Lock, SearchX } from "lucide-react";
import { ReviewCard } from "@/components/reviews/review-card";
import { ReviewFilters } from "@/components/reviews/review-filters";
import { ReviewStats } from "@/components/reviews/review-stats";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { parseReviewFilters, REVIEWS_PAGE_SIZE, type ReviewFilters as Filters } from "@/lib/validation/reviews";
import { getReviewStats, listBusinessOptions, listReviews } from "@/server/queries/reviews";
import { requireWorkspace } from "@/server/queries/workspaces";

export const metadata: Metadata = { title: "Reviews" };

// loading.tsx in the workspace segment is the Suspense boundary for these runtime reads.
export default async function ReviewsPage({ params, searchParams }: PageProps<"/w/[workspace]/reviews">) {
  const ws = await requireWorkspace((await params).workspace);
  const filters = parseReviewFilters(await searchParams);
  const basePath = `/w/${ws.slug}/reviews`;

  const [stats, list, businessOptions] = await Promise.all([
    getReviewStats(ws.id),
    listReviews(ws.id, filters),
    listBusinessOptions(ws.id),
  ]);

  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Reviews</h1>

      {stats.locked > 0 && (
        <Alert>
          <Lock aria-hidden />
          <AlertTitle>
            {stats.locked} {stats.locked === 1 ? "review is" : "reviews are"} waiting behind the Free plan limit
          </AlertTitle>
          <AlertDescription>
            Free includes 50 reviews a month. Extra reviews are saved, not lost.{" "}
            {ws.role === "owner" ? (
              <Link href={`/w/${ws.slug}/settings/billing`} className="font-medium text-foreground underline underline-offset-4">
                Upgrade to Pro to read them.
              </Link>
            ) : (
              "Ask the workspace owner to upgrade to Pro to read them."
            )}
          </AlertDescription>
        </Alert>
      )}

      {businessOptions.length === 0 ? (
        <EmptyState
          icon={<Inbox className="size-8 text-muted-foreground" aria-hidden />}
          title="No businesses yet"
          body="Add a business to get its public review link. New reviews will land here."
          action={
            <Link href={`/w/${ws.slug}/businesses`} className={buttonVariants({ size: "sm" })}>
              Add a business
            </Link>
          }
        />
      ) : (
        <>
          <ReviewStats stats={stats} plan={ws.plan} basePath={basePath} />
          <ReviewFilters filters={filters} businesses={businessOptions} basePath={basePath} />

          {list.reviews.length === 0 ? (
            stats.total === 0 ? (
              <EmptyState
                icon={<Inbox className="size-8 text-muted-foreground" aria-hidden />}
                title="No reviews yet"
                body="Share your review link with customers: on receipts, in follow-up emails, or as a QR code at the counter."
                action={
                  <Link href={`/w/${ws.slug}/businesses`} className={buttonVariants({ size: "sm", variant: "outline" })}>
                    Get your review link
                  </Link>
                }
              />
            ) : (
              <EmptyState
                icon={<SearchX className="size-8 text-muted-foreground" aria-hidden />}
                title="No reviews match these filters"
                body="Try a wider date range or a different rating."
                action={
                  <Link href={basePath} className={buttonVariants({ size: "sm", variant: "outline" })}>
                    Clear filters
                  </Link>
                }
              />
            )
          ) : (
            <section aria-label="Reviews" className="grid gap-3">
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {rangeLabel(filters.page, list.total)}
              </p>
              <ul className="grid gap-3">
                {list.reviews.map((review) => (
                  <li key={review.id}>
                    <ReviewCard review={review} workspaceId={ws.id} role={ws.role} />
                  </li>
                ))}
              </ul>
              <Pagination filters={filters} total={list.total} basePath={basePath} />
            </section>
          )}
        </>
      )}
    </div>
  );
}

function rangeLabel(page: number, total: number) {
  const start = (page - 1) * REVIEWS_PAGE_SIZE + 1;
  const end = Math.min(page * REVIEWS_PAGE_SIZE, total);
  return `Showing ${start}–${end} of ${total} ${total === 1 ? "review" : "reviews"}`;
}

function pageHref(basePath: string, filters: Filters, page: number) {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filters, page: page > 1 ? page : undefined })) {
    if (value !== undefined) qs.set(key, String(value));
  }
  const query = qs.toString();
  return query ? `${basePath}?${query}` : basePath;
}

function Pagination({ filters, total, basePath }: { filters: Filters; total: number; basePath: string }) {
  const pages = Math.ceil(total / REVIEWS_PAGE_SIZE);
  if (pages <= 1) return null;
  const prev = filters.page > 1 ? pageHref(basePath, filters, filters.page - 1) : null;
  const next = filters.page < pages ? pageHref(basePath, filters, filters.page + 1) : null;
  const linkClass = buttonVariants({ variant: "outline", size: "sm" });

  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-2">
      {prev ? (
        <Link href={prev} className={linkClass} rel="prev">
          <ChevronLeft aria-hidden />
          Newer
        </Link>
      ) : (
        <span className={cn(linkClass, "pointer-events-none opacity-50")} aria-hidden>
          <ChevronLeft />
          Newer
        </span>
      )}
      <span className="text-sm text-muted-foreground">
        Page {filters.page} of {pages}
      </span>
      {next ? (
        <Link href={next} className={linkClass} rel="next">
          Older
          <ChevronRight aria-hidden />
        </Link>
      ) : (
        <span className={cn(linkClass, "pointer-events-none opacity-50")} aria-hidden>
          Older
          <ChevronRight />
        </span>
      )}
    </nav>
  );
}

function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="grid place-items-center gap-2 rounded-xl border border-dashed px-6 py-16 text-center">
      {icon}
      <p className="font-medium">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
