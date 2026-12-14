"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { NativeSelect } from "@/components/forms/native-select";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ReviewFilters as Filters } from "@/lib/validation/reviews";
import { REVIEW_STATUSES } from "@/lib/validation/reviews";
import { STATUS_LABELS } from "./review-status-badge";

/**
 * Filters live in the URL, so they're shareable, survive refresh and work with the back
 * button. Changing a field navigates client-side with only the non-empty params (clean,
 * shareable links). Without JS it's a plain GET form with an Apply button.
 * Page is never sent, so any filter change resets to page 1.
 */
export function ReviewFilters({
  filters,
  businesses,
  basePath,
}: {
  filters: Filters;
  businesses: { id: string; name: string }[];
  basePath: string;
}) {
  const active = Boolean(filters.status || filters.rating || filters.business || filters.from || filters.to);
  const router = useRouter();

  function apply(form: HTMLFormElement) {
    const qs = new URLSearchParams();
    for (const [key, value] of new FormData(form)) if (value) qs.set(key, String(value));
    router.replace(qs.size ? `${basePath}?${qs}` : basePath, { scroll: false });
  }
  const submit = (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => {
    if (e.currentTarget.form) apply(e.currentTarget.form);
  };

  return (
    <form
      action={basePath}
      method="get"
      onSubmit={(e) => {
        e.preventDefault();
        apply(e.currentTarget);
      }}
      // Re-mount when the URL changes (e.g. "Clear") so the uncontrolled fields match it.
      key={JSON.stringify({ ...filters, page: undefined })}
      className="grid grid-cols-2 gap-3 rounded-xl border bg-card p-3 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-end"
      aria-label="Filter reviews"
    >
      <Field label="Status" htmlFor="f-status">
        <NativeSelect id="f-status" name="status" defaultValue={filters.status ?? ""} onChange={submit}>
          <option value="">All statuses</option>
          {REVIEW_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Rating" htmlFor="f-rating">
        <NativeSelect id="f-rating" name="rating" defaultValue={filters.rating ?? ""} onChange={submit}>
          <option value="">Any rating</option>
          {[5, 4, 3, 2, 1].map((r) => (
            <option key={r} value={r}>
              {r} {r === 1 ? "star" : "stars"}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {businesses.length > 1 && (
        <Field label="Business" htmlFor="f-business">
          <NativeSelect id="f-business" name="business" defaultValue={filters.business ?? ""} onChange={submit}>
            <option value="">All businesses</option>
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
      <Field label="From" htmlFor="f-from">
        <Input id="f-from" name="from" type="date" defaultValue={filters.from} max={filters.to} onChange={submit} />
      </Field>
      <Field label="To" htmlFor="f-to">
        <Input id="f-to" name="to" type="date" defaultValue={filters.to} min={filters.from} onChange={submit} />
      </Field>
      <div className="col-span-full flex gap-2 lg:col-span-1">
        <noscript>
          <button type="submit" className={buttonVariants({ size: "sm" })}>
            Apply
          </button>
        </noscript>
        {active && (
          <Link href={basePath} replace scroll={false} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            <X aria-hidden />
            Clear filters
          </Link>
        )}
      </div>
    </form>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="grid min-w-0 gap-1 lg:w-40">
      <Label htmlFor={htmlFor} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}
