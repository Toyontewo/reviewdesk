CREATE TABLE "review_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"review_id" uuid NOT NULL,
	"author_id" uuid DEFAULT auth.uid() NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "review_notes_body_len" CHECK (char_length("review_notes"."body") between 1 and 2000)
);
--> statement-breakpoint
ALTER TABLE "review_notes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "review_notes" ADD CONSTRAINT "review_notes_author_id_profiles_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_notes" ADD CONSTRAINT "review_notes_review_fk" FOREIGN KEY ("review_id","workspace_id") REFERENCES "public"."reviews"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "review_notes_review_created_idx" ON "review_notes" USING btree ("review_id","created_at");--> statement-breakpoint
CREATE POLICY "review_notes_select_member" ON "review_notes" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_member("review_notes"."workspace_id") and exists (select 1 from public.reviews r where r.id = "review_notes"."review_id"));--> statement-breakpoint
CREATE POLICY "review_notes_insert_author" ON "review_notes" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_member("review_notes"."workspace_id") and "review_notes"."author_id" = (select auth.uid())
                     and exists (select 1 from public.reviews r where r.id = "review_notes"."review_id"));--> statement-breakpoint
CREATE POLICY "review_notes_delete_author_or_owner" ON "review_notes" AS PERMISSIVE FOR DELETE TO "authenticated" USING (("review_notes"."author_id" = (select auth.uid()) and private.is_member("review_notes"."workspace_id")) or private.is_owner("review_notes"."workspace_id"));