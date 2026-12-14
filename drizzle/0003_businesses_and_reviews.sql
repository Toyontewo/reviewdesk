CREATE TYPE "public"."review_status" AS ENUM('new', 'replied', 'flagged');--> statement-breakpoint
CREATE TABLE "businesses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "businesses_slug_unique" UNIQUE("slug"),
	CONSTRAINT "businesses_id_workspace_uniq" UNIQUE("id","workspace_id"),
	CONSTRAINT "businesses_name_len" CHECK (char_length("businesses"."name") between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "businesses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"rating" smallint NOT NULL,
	"comment" text,
	"customer_name" text,
	"customer_email" text,
	"status" "review_status" DEFAULT 'new' NOT NULL,
	"locked" boolean DEFAULT false NOT NULL,
	"ip_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reviews_id_workspace_uniq" UNIQUE("id","workspace_id"),
	CONSTRAINT "reviews_rating_range" CHECK ("reviews"."rating" between 1 and 5),
	CONSTRAINT "reviews_comment_len" CHECK ("reviews"."comment" is null or char_length("reviews"."comment") <= 2000)
);
--> statement-breakpoint
ALTER TABLE "reviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_business_fk" FOREIGN KEY ("business_id","workspace_id") REFERENCES "public"."businesses"("id","workspace_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "businesses_workspace_idx" ON "businesses" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "reviews_workspace_created_idx" ON "reviews" USING btree ("workspace_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "reviews_workspace_status_idx" ON "reviews" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "reviews_business_created_idx" ON "reviews" USING btree ("business_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "reviews_ip_created_idx" ON "reviews" USING btree ("ip_hash","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE POLICY "businesses_select_member" ON "businesses" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_member("businesses"."workspace_id"));--> statement-breakpoint
CREATE POLICY "businesses_insert_member" ON "businesses" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (private.is_member("businesses"."workspace_id"));--> statement-breakpoint
CREATE POLICY "businesses_update_member" ON "businesses" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_member("businesses"."workspace_id")) WITH CHECK (private.is_member("businesses"."workspace_id"));--> statement-breakpoint
CREATE POLICY "businesses_delete_owner" ON "businesses" AS PERMISSIVE FOR DELETE TO "authenticated" USING (private.is_owner("businesses"."workspace_id"));--> statement-breakpoint
CREATE POLICY "reviews_select_member" ON "reviews" AS PERMISSIVE FOR SELECT TO "authenticated" USING (private.is_member("reviews"."workspace_id") and not "reviews"."locked");--> statement-breakpoint
CREATE POLICY "reviews_update_member" ON "reviews" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (private.is_member("reviews"."workspace_id")) WITH CHECK (private.is_member("reviews"."workspace_id"));