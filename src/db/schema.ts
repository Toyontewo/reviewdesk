import { sql } from "drizzle-orm";
import {
  index,
  pgEnum,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  boolean,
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

export type Workspace = typeof workspaces.$inferSelect;
export type MemberRole = (typeof memberRole.enumValues)[number];
