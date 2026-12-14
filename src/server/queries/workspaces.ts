import "server-only";
import { and, asc, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { cache } from "react";
import { withRls } from "@/db/rls";
import { invitations, profiles, workspaceMembers, workspaces, type MemberRole } from "@/db/schema";

const currentUserId = sql`(select auth.uid())`;

export type WorkspaceContext = {
  id: string;
  name: string;
  slug: string;
  plan: "free" | "pro";
  isDemo: boolean;
  role: MemberRole;
};

/** Workspaces the current user belongs to, oldest first. */
export const listMyWorkspaces = cache(async () =>
  withRls((tx) =>
    tx
      .select({ id: workspaces.id, name: workspaces.name, slug: workspaces.slug, role: workspaceMembers.role })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(eq(workspaceMembers.userId, currentUserId))
      .orderBy(asc(workspaceMembers.createdAt)),
  ),
);

/**
 * Loads a workspace by slug with the caller's role, or 404s.
 * RLS hides workspaces you're not in, so a non-member gets exactly the same 404 as a
 * slug that doesn't exist (no leaking which workspace names are taken).
 */
export const requireWorkspace = cache(async (slug: string): Promise<WorkspaceContext> => {
  const [row] = await withRls((tx) =>
    tx
      .select({
        id: workspaces.id,
        name: workspaces.name,
        slug: workspaces.slug,
        plan: workspaces.plan,
        isDemo: workspaces.isDemo,
        role: workspaceMembers.role,
      })
      .from(workspaces)
      .innerJoin(
        workspaceMembers,
        and(eq(workspaceMembers.workspaceId, workspaces.id), eq(workspaceMembers.userId, currentUserId)),
      )
      .where(eq(workspaces.slug, slug))
      .limit(1),
  );
  if (!row) notFound();
  return row;
});

export async function listMembers(workspaceId: string) {
  return withRls((tx) =>
    tx
      .select({
        userId: workspaceMembers.userId,
        role: workspaceMembers.role,
        joinedAt: workspaceMembers.createdAt,
        email: profiles.email,
        fullName: profiles.fullName,
        isMe: sql<boolean>`${workspaceMembers.userId} = ${currentUserId}`,
      })
      .from(workspaceMembers)
      .innerJoin(profiles, eq(profiles.id, workspaceMembers.userId))
      .where(eq(workspaceMembers.workspaceId, workspaceId))
      .orderBy(desc(sql`${workspaceMembers.role} = 'owner'`), asc(workspaceMembers.createdAt)),
  );
}

/** Pending, unexpired invites. RLS returns nothing for non-owners. */
export async function listPendingInvites(workspaceId: string) {
  return withRls((tx) =>
    tx
      .select({ id: invitations.id, email: invitations.email, expiresAt: invitations.expiresAt })
      .from(invitations)
      .where(
        and(
          eq(invitations.workspaceId, workspaceId),
          isNull(invitations.acceptedAt),
          gt(invitations.expiresAt, sql`now()`),
        ),
      )
      .orderBy(desc(invitations.createdAt)),
  );
}
