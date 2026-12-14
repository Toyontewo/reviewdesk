"use client";

import { useActionState } from "react";
import { CircleCheck } from "lucide-react";
import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { SubmitButton } from "@/components/forms/submit-button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { initialActionState } from "@/lib/action-state";
import { HONEYPOT_FIELD } from "@/lib/honeypot";
import { submitReview } from "@/server/actions/public-reviews";
import { StarRatingInput } from "./star-rating-input";

export function PublicReviewForm({ businessSlug, businessName }: { businessSlug: string; businessName: string }) {
  const [state, action, pending] = useActionState(submitReview, initialActionState);

  if (state.success) {
    return (
      <div className="grid place-items-center gap-3 py-8 text-center" role="status">
        <CircleCheck className="size-12 text-emerald-600" aria-hidden />
        <p className="text-lg font-medium">Thank you!</p>
        <p className="max-w-xs text-sm text-muted-foreground">
          Your feedback has been sent to {businessName}. You can close this page.
        </p>
      </div>
    );
  }

  const v = state.values;
  return (
    <form action={action} className="grid gap-5" noValidate>
      <FormAlert state={state} />
      <input type="hidden" name="businessSlug" value={businessSlug} />

      <StarRatingInput
        name="rating"
        key={v?.rating /* keep the choice after a failed submit */}
        defaultValue={v?.rating ? Number(v.rating) : undefined}
        error={state.fieldErrors?.rating?.[0]}
      />

      <div className="grid gap-1.5">
        <Label htmlFor="comment">Tell us more (optional)</Label>
        <Textarea
          id="comment"
          name="comment"
          rows={4}
          maxLength={2000}
          placeholder="What went well? What could be better?"
          defaultValue={v?.comment}
          aria-invalid={state.fieldErrors?.comment ? true : undefined}
        />
        {state.fieldErrors?.comment && <p className="text-sm text-destructive">{state.fieldErrors.comment[0]}</p>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          name="customerName"
          label="Name (optional)"
          autoComplete="name"
          maxLength={80}
          defaultValue={v?.customerName}
          errors={state.fieldErrors?.customerName}
        />
        <FormField
          name="customerEmail"
          label="Email (optional)"
          type="email"
          autoComplete="email"
          hint="Only if you'd like a reply."
          defaultValue={v?.customerEmail}
          errors={state.fieldErrors?.customerEmail}
        />
      </div>

      {/* Honeypot: off-screen (not display:none, which some bots skip), unfocusable, unannounced. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Website
          <input type="text" name={HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      <SubmitButton pending={pending} size="lg" className="w-full">
        Send review
      </SubmitButton>
    </form>
  );
}
