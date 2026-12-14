-- review_notes privileges (allow-list, same approach as 0002/0004).
-- Table-level INSERT is safe here: the policy pins author_id to auth.uid() and requires the
-- review to be visible. No UPDATE at all: notes are an append-only log (delete and re-add).

REVOKE ALL ON public.review_notes FROM anon, authenticated;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON public.review_notes TO authenticated;
