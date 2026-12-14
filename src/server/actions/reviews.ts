"use server";

import { and, eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { withRls } from "@/db/rls";
import { reviewNotes, reviews } from "@/db/schema";
import { fieldErrorsFrom, type ActionState } from "@/lib/action-state";
import { addNoteSchema, deleteNoteSchema, setReviewStatusSchema } from "@/lib/validation/reviews";

/** Called from the status dropdown (optimistic UI), so it takes plain values, not FormData. */
export async function setReviewStatus(input: unknown): Promise<{ error?: string }> {
  const parsed = setReviewStatusSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid status." };
  const { workspaceId, reviewId, status } = parsed.data;

  try {
    // RLS + the column grant mean this can only ever touch `status` on a visible review.
    const updated = await withRls((tx) =>
      tx
        .update(reviews)
        .set({ status })
        .where(and(eq(reviews.id, reviewId), eq(reviews.workspaceId, workspaceId)))
        .returning({ id: reviews.id }),
    );
    if (updated.length === 0) return { error: "That review is no longer available." };
  } catch (e) {
    unstable_rethrow(e);
    return { error: "Could not update the status. Try again." };
  }

  refresh();
  return {};
}

export async function addNote(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = addNoteSchema.safeParse(Object.fromEntries(formData));
  const values = { body: String(formData.get("body") ?? "") };
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error), values };
  const { workspaceId, reviewId, body } = parsed.data;

  let noteId: string;
  try {
    // author_id defaults to auth.uid() in the database; the policy rejects anything else.
    const [note] = await withRls((tx) =>
      tx.insert(reviewNotes).values({ workspaceId, reviewId, body }).returning({ id: reviewNotes.id }),
    );
    noteId = note.id;
  } catch (e) {
    unstable_rethrow(e);
    return { error: "Could not save the note. Try again.", values };
  }

  refresh();
  return { success: "Note added.", data: { noteId } };
}

export async function deleteNote(formData: FormData) {
  const parsed = deleteNoteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  // RLS: authors delete their own notes, owners can delete any. Others match 0 rows.
  await withRls((tx) => tx.delete(reviewNotes).where(eq(reviewNotes.id, parsed.data.noteId)));
  refresh();
}
