import { Badge } from "@/components/ui/badge";
import type { ReviewStatus } from "@/db/schema";
import { cn } from "@/lib/utils";

export const STATUS_LABELS: Record<ReviewStatus, string> = {
  new: "New",
  replied: "Replied",
  flagged: "Flagged",
};

const STYLES: Record<ReviewStatus, string> = {
  new: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  replied: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  flagged: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300",
};

export function ReviewStatusBadge({ status }: { status: ReviewStatus }) {
  return <Badge className={cn("border-transparent", STYLES[status])}>{STATUS_LABELS[status]}</Badge>;
}
