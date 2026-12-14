import Link from "next/link";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { reviewUsage, type Plan } from "@/lib/plans";
import { cn } from "@/lib/utils";
import type { ReviewStats as Stats } from "@/server/queries/reviews";
import { Stars } from "./stars";

export function ReviewStats({ stats, plan, basePath }: { stats: Stats; plan: Plan; basePath: string }) {
  const usage = reviewUsage(plan, stats.thisMonth);
  const delta = stats.last7 - stats.prev7;
  const maxBucket = Math.max(1, ...stats.byRating.map((b) => b.count));

  return (
    <section aria-label="Review stats" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Card>
        <CardHeader>
          <CardDescription>Average rating</CardDescription>
          <CardTitle className="flex items-baseline gap-2 text-3xl tabular-nums">
            {stats.average?.toFixed(1) ?? "–"}
            {stats.average != null && <Stars rating={stats.average} />}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-1" aria-label="Ratings breakdown">
            {stats.byRating.map((b) => (
              <li key={b.rating} className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="w-3 tabular-nums">{b.rating}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-amber-400"
                    style={{ width: `${(b.count / maxBucket) * 100}%` }}
                  />
                </span>
                <span className="w-6 text-right tabular-nums">{b.count}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardDescription>Reviews in the last 7 days</CardDescription>
          <CardTitle className="text-3xl tabular-nums">{stats.last7}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            {delta !== 0 &&
              (delta > 0 ? (
                <ArrowUpRight className="size-3.5 text-emerald-600" aria-hidden />
              ) : (
                <ArrowDownRight className="size-3.5 text-rose-600" aria-hidden />
              ))}
            {delta === 0 ? "Same as" : `${Math.abs(delta)} ${delta > 0 ? "more" : "fewer"} than`} the previous 7 days
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardDescription>Needs reply</CardDescription>
          <CardTitle className="text-3xl tabular-nums">{stats.needsReply}</CardTitle>
        </CardHeader>
        <CardContent className="flex gap-3 text-xs">
          <Link href={`${basePath}?status=new`} className="underline underline-offset-4">
            Show new
          </Link>
          {stats.flagged > 0 && (
            <Link href={`${basePath}?status=flagged`} className="underline underline-offset-4">
              {stats.flagged} flagged
            </Link>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardDescription>This month</CardDescription>
          <CardTitle className="text-3xl tabular-nums">
            {usage.used}
            {usage.limit != null && <span className="text-base font-normal text-muted-foreground"> / {usage.limit}</span>}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {usage.limit != null ? (
            <div className="grid gap-1">
              <div
                className="h-1.5 overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-label="Free plan monthly reviews used"
                aria-valuenow={usage.used}
                aria-valuemin={0}
                aria-valuemax={usage.limit}
              >
                <div
                  className={cn("h-full rounded-full", usage.percent >= 90 ? "bg-rose-500" : "bg-primary")}
                  style={{ width: `${usage.percent}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground">Free plan, resets on the 1st (UTC)</p>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Pro plan, unlimited</p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
