"use client";

import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { NativeSelect } from "@/components/forms/native-select";
import type { ReviewStatus } from "@/db/schema";
import { REVIEW_STATUSES } from "@/lib/validation/reviews";
import { setReviewStatus } from "@/server/actions/reviews";
import { ReviewStatusBadge, STATUS_LABELS } from "./review-status-badge";

/** Changes apply instantly (optimistic) and roll back with a toast if the server refuses. */
export function ReviewStatusSelect({
  workspaceId,
  reviewId,
  status,
}: {
  workspaceId: string;
  reviewId: string;
  status: ReviewStatus;
}) {
  const [optimistic, setOptimistic] = useOptimistic(status);
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex items-center gap-2">
      <ReviewStatusBadge status={optimistic} />
      <NativeSelect
        aria-label="Change status"
        className="h-7 w-28 text-xs"
        value={optimistic}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value as ReviewStatus;
          startTransition(async () => {
            setOptimistic(next);
            const result = await setReviewStatus({ workspaceId, reviewId, status: next });
            if (result.error) toast.error(result.error);
          });
        }}
      >
        {REVIEW_STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABELS[s]}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}
