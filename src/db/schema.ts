import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  pgEnum,
  pgPolicy,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authenticatedRole, authUid, authUsers } from "drizzle-orm/supabase";

/*
 * RLS model
 * ---------
 * Every tenant table carries workspace_id and every policy is one call to a helper in the
 * `private` schema (see drizzle/0000_rls_helpers.sql). `private` isn't exposed through
 * Supabase's Data API, so these SECURITY DEFINER helpers can't be called over REST.
 * Writes that need several rows to change together (create workspace + owner membership,
 * accept invite) go through SECURITY DEFINER functions instead of broad INSERT policies.
 */

const isMember = (col: unknown) => sql`private.is_member(${col})`;
const isOwner = (col: unknown) => sql`private.is_owner(${col})`;

export const memberRole = pgEnum("member_role", ["owner", "member"]);
export const plan = pgEnum("plan", ["free", "pro"]);

const createdAt = timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const profiles = pgTable(
  "profiles",
  {
    id: uuid("id")
      .primaryKey()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    fullName: text("full_name"),
    avatarUrl: text("avatar_url"),
    createdAt,
  },
  (t) => [
    pgPolicy("profiles_select_self_or_teammate", {
      for: "select",
      to: authenticatedRole,
      using: sql`${t.id} = ${authUid} or private.shares_workspace_with(${t.id})`,
    }),
    pgPolicy("profiles_update_self", {
      for: "update",
      to: authenticatedRole,
      using: sql`${t.id} = ${authUid}`,
      withCheck: sql`${t.id} = ${authUid}`,
    }),
  ],
);

export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    plan: plan("plan").notNull().default("free"),
    stripeCustomerId: text("stripe_customer_id").unique(),
    stripeSubscriptionId: text("stripe_subscription_id").unique(),
    subscriptionStatus: text("subscription_status"),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt,
  },
  (t) => [
    pgPolicy("workspaces_select_member", {
      for: "select",
      to: authenticatedRole,
      using: isMember(t.id),
    }),
    // Column grants (0002) limit this to `name`: owners can't upgrade their own plan.
    pgPolicy("workspaces_update_owner", {
      for: "update",
      to: authenticatedRole,
      using: isOwner(t.id),
      withCheck: isOwner(t.id),
    }),
  ],
);

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    role: memberRole("role").notNull().default("member"),
    createdAt,
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.userId] }),
    index("workspace_members_user_idx").on(t.userId),
    pgPolicy("members_select_member", {
      for: "select",
      to: authenticatedRole,
      using: isMember(t.workspaceId),
    }),
    // Owners remove other members; members can remove themselves (leave). Owners can't leave.
    pgPolicy("members_delete_owner_or_self", {
      for: "delete",
      to: authenticatedRole,
      using: sql`(${isOwner(t.workspaceId)} and ${t.userId} <> ${authUid})
                 or (${t.userId} = ${authUid} and ${t.role} = 'member')`,
    }),
  ],
);

export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: memberRole("role").notNull().default("member"),
    /** SHA-256 of the token. The raw token only ever exists in the invite link. */
    tokenHash: text("token_hash").notNull().unique(),
    invitedBy: uuid("invited_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdAt,
  },
  (t) => [
    uniqueIndex("invitations_pending_email_uniq")
      .on(t.workspaceId, t.email)
      .where(sql`${t.acceptedAt} is null`),
    pgPolicy("invitations_select_owner", {
      for: "select",
      to: authenticatedRole,
      using: isOwner(t.workspaceId),
    }),
    // Demo workspaces can't send invites (would let anyone email arbitrary addresses).
    pgPolicy("invitations_insert_owner", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`${isOwner(t.workspaceId)}
                     and ${t.invitedBy} = ${authUid}
                     and ${t.role} = 'member'
                     and not private.is_demo(${t.workspaceId})`,
    }),
    pgPolicy("invitations_delete_owner", {
      for: "delete",
      to: authenticatedRole,
      using: isOwner(t.workspaceId),
    }),
  ],
);

export const reviewStatus = pgEnum("review_status", ["new", "replied", "flagged"]);

export const businesses = pgTable(
  "businesses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Global: it's the public URL /r/[slug]. */
    slug: text("slug").notNull().unique(),
    createdAt,
  },
  (t) => [
    index("businesses_workspace_idx").on(t.workspaceId),
    // Target for the composite FK from reviews (keeps reviews.workspace_id honest).
    unique("businesses_id_workspace_uniq").on(t.id, t.workspaceId),
    check("businesses_name_len", sql`char_length(${t.name}) between 1 and 80`),
    pgPolicy("businesses_select_member", { for: "select", to: authenticatedRole, using: isMember(t.workspaceId) }),
    // Plan limit (Free = 1 business) is enforced by a trigger, so it holds even under races.
    pgPolicy("businesses_insert_member", {
      for: "insert",
      to: authenticatedRole,
      withCheck: isMember(t.workspaceId),
    }),
    pgPolicy("businesses_update_member", {
      for: "update",
      to: authenticatedRole,
      using: isMember(t.workspaceId),
      withCheck: isMember(t.workspaceId),
    }),
    pgPolicy("businesses_delete_owner", { for: "delete", to: authenticatedRole, using: isOwner(t.workspaceId) }),
  ],
);

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Denormalized from the business so every RLS check is a single indexed lookup. */
    workspaceId: uuid("workspace_id").notNull(),
    businessId: uuid("business_id").notNull(),
    rating: smallint("rating").notNull(),
    comment: text("comment"),
    customerName: text("customer_name"),
    customerEmail: text("customer_email"),
    status: reviewStatus("status").notNull().default("new"),
    /** Over the Free plan's monthly quota: stored, but hidden until the workspace upgrades. */
    locked: boolean("locked").notNull().default(false),
    /** SHA-256(salt + IP). Used only for rate limiting; the raw IP is never stored. */
    ipHash: text("ip_hash"),
    createdAt,
  },
  (t) => [
    foreignKey({
      name: "reviews_business_fk",
      columns: [t.businessId, t.workspaceId],
      foreignColumns: [businesses.id, businesses.workspaceId],
    }).onDelete("cascade"),
    unique("reviews_id_workspace_uniq").on(t.id, t.workspaceId),
    index("reviews_workspace_created_idx").on(t.workspaceId, t.createdAt.desc()),
    index("reviews_workspace_status_idx").on(t.workspaceId, t.status),
    index("reviews_business_created_idx").on(t.businessId, t.createdAt.desc()),
    index("reviews_ip_created_idx").on(t.ipHash, t.createdAt.desc()),
    check("reviews_rating_range", sql`${t.rating} between 1 and 5`),
    check("reviews_comment_len", sql`${t.comment} is null or char_length(${t.comment}) <= 2000`),
    // Locked (over-quota) reviews are invisible, not just hidden in the UI; the dashboard
    // gets only their count via private.locked_review_count(). Upgrading unlocks them.
    pgPolicy("reviews_select_member", {
      for: "select",
      to: authenticatedRole,
      using: sql`${isMember(t.workspaceId)} and not ${t.locked}`,
    }),
    // Column grant (0004) limits members to changing `status`. Inserts only come from the
    // public endpoint (server-side, after validation, rate limiting and quota checks).
    pgPolicy("reviews_update_member", {
      for: "update",
      to: authenticatedRole,
      using: isMember(t.workspaceId),
      withCheck: isMember(t.workspaceId),
    }),
  ],
);

export const reviewNotes = pgTable(
  "review_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").notNull(),
    reviewId: uuid("review_id").notNull(),
    authorId: uuid("author_id")
      .notNull()
      .default(sql`auth.uid()`)
      .references(() => profiles.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt,
  },
  (t) => [
    foreignKey({
      name: "review_notes_review_fk",
      columns: [t.reviewId, t.workspaceId],
      foreignColumns: [reviews.id, reviews.workspaceId],
    }).onDelete("cascade"),
    index("review_notes_review_created_idx").on(t.reviewId, t.createdAt),
    check("review_notes_body_len", sql`char_length(${t.body}) between 1 and 2000`),
    // Internal notes: teammates only. The EXISTS subquery runs under the caller's RLS on
    // reviews, so a note on a locked (hidden) review can't be read or added either.
    pgPolicy("review_notes_select_member", {
      for: "select",
      to: authenticatedRole,
      using: sql`${isMember(t.workspaceId)} and exists (select 1 from public.reviews r where r.id = ${t.reviewId})`,
    }),
    pgPolicy("review_notes_insert_author", {
      for: "insert",
      to: authenticatedRole,
      withCheck: sql`${isMember(t.workspaceId)} and ${t.authorId} = ${authUid}
                     and exists (select 1 from public.reviews r where r.id = ${t.reviewId})`,
    }),
    // Authors delete their own notes; owners can moderate any. No UPDATE: notes are a log.
    pgPolicy("review_notes_delete_author_or_owner", {
      for: "delete",
      to: authenticatedRole,
      using: sql`(${t.authorId} = ${authUid} and ${isMember(t.workspaceId)}) or ${isOwner(t.workspaceId)}`,
    }),
  ],
);

/**
 * Stripe webhook events already processed (idempotency). Stripe delivers at least once and
 * retries on failure, so the handler records the event id in the same transaction as its
 * effects: a duplicate delivery finds the id and does nothing. No policies + no grants:
 * only the server's admin connection touches this table.
 */
export const stripeEvents = pgTable("stripe_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

export type Workspace = typeof workspaces.$inferSelect;
export type ReviewNote = typeof reviewNotes.$inferSelect;
export type Business = typeof businesses.$inferSelect;
export type Review = typeof reviews.$inferSelect;
export type ReviewStatus = (typeof reviewStatus.enumValues)[number];
export type MemberRole = (typeof memberRole.enumValues)[number];
