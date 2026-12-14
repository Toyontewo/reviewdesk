"use client";

import { useActionState } from "react";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Textarea } from "@/components/ui/textarea";
import { initialActionState } from "@/lib/action-state";
import { addNote } from "@/server/actions/reviews";

export function AddNoteForm({ workspaceId, reviewId }: { workspaceId: string; reviewId: string }) {
  const [state, action, pending] = useActionState(addNote, initialActionState);
  const error = state.fieldErrors?.body?.[0];

  return (
    <form action={action} className="grid gap-2">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="reviewId" value={reviewId} />
      <label htmlFor={`note-${reviewId}`} className="sr-only">
        Add an internal note
      </label>
      <Textarea
        id={`note-${reviewId}`}
        name="body"
        rows={2}
        maxLength={2000}
        placeholder="Add an internal note (only your team sees this)"
        key={state.data?.noteId ?? "draft" /* new key after each save clears the box */}
        defaultValue={state.success ? "" : state.values?.body}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `note-${reviewId}-error` : undefined}
      />
      {error && (
        <p id={`note-${reviewId}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
      {state.error && <FormAlert state={state} />}
      <div>
        <SubmitButton pending={pending} size="sm" variant="outline">
          Add note
        </SubmitButton>
      </div>
    </form>
  );
}
