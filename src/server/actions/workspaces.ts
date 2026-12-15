"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { raisedCode } from "@/db/errors";
import { withRls } from "@/db/rls";
import { invitations, profiles, workspaceMembers, workspaces } from "@/db/schema";
import { fieldErrorsFrom, type ActionState } from "@/lib/action-state";
import { siteUrl } from "@/lib/env";
import { slugify } from "@/lib/slug";
import { requireUser } from "@/server/auth";
import { isDemoEmail } from "@/server/demo/data";
import { generateToken, hashToken } from "@/lib/tokens";
import { sendEmail } from "@/server/email/send";
import { inviteEmail } from "@/server/email/templates";
import {
  acceptInviteSchema,
  createWorkspaceSchema,
  inviteSchema,
  removeMemberSchema,
  revokeInviteSchema,
} from "@/lib/validation/workspaces";

const INVITE_TTL_DAYS = 7;

const WORKSPACE_ERRORS: Record<string, string> = {
  workspace_limit: "You can own up to 5 workspaces.",
  invalid_name: "Give your workspace a name under 60 characters.",
};

export async function createWorkspace(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = createWorkspaceSchema.safeParse(Object.fromEntries(formData));
  const values = { name: String(formData.get("name") ?? "") };
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error), values };

  // Demo visitors share one account; a workspace of their own could send real invite emails.
  if (isDemoEmail((await requireUser()).email)) {
    return { error: "Creating workspaces is disabled in the demo. Sign up to make your own.", values };
  }

  let slug: string;
  try {
    const rows = await withRls((tx) =>
      tx.execute<{ slug: string }>(
        sql`select private.create_workspace(${parsed.data.name}, ${slugify(parsed.data.name)}) as slug`,
      ),
    );
    slug = rows[0].slug;
  } catch (e) {
    unstable_rethrow(e);
    const code = raisedCode(e);
    return { error: (code && WORKSPACE_ERRORS[code]) ?? "Could not create the workspace. Try again.", values };
  }

  redirect(`/w/${slug}/reviews`);
}

/**
 * Creates (or re-issues) an invite and returns the link. Phase 6 also emails it.
 * Authorization is enforced by RLS: the insert policy requires owner role and a non-demo
 * workspace, so a member calling this action directly just gets the generic error.
 */
export async function createInvite(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = inviteSchema.safeParse(Object.fromEntries(formData));
  const values = { email: String(formData.get("email") ?? "") };
  if (!parsed.success) return { fieldErrors: fieldErrorsFrom(parsed.error), values };
  const { workspaceId, email } = parsed.data;

  // RLS already blocks invites from demo workspaces; this also covers any other workspace
  // the shared demo account might end up in, so it can never be used to send email.
  if (isDemoEmail((await requireUser()).email)) {
    return { error: "Invites are disabled in the demo.", values };
  }

  const token = generateToken();
  let invite: { workspaceName: string; inviterName: string | null; inviterEmail: string };

  try {
    const result = await withRls(async (tx) => {
      const [existing] = await tx
        .select({ userId: workspaceMembers.userId })
        .from(workspaceMembers)
        .innerJoin(profiles, eq(profiles.id, workspaceMembers.userId))
        .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(profiles.email, email)))
        .limit(1);
      if (existing) return "already_member" as const;

      // Re-inviting replaces the old pending invite (and invalidates its link).
      await tx
        .delete(invitations)
        .where(
          and(
            eq(invitations.workspaceId, workspaceId),
            eq(invitations.email, email),
            isNull(invitations.acceptedAt),
          ),
        );

      await tx.insert(invitations).values({
        workspaceId,
        email,
        tokenHash: hashToken(token),
        invitedBy: sql`(select auth.uid())`,
        expiresAt: sql`now() + make_interval(days => ${INVITE_TTL_DAYS})`,
      });

      // For the email. Both readable under RLS: own workspace, own profile.
      const [details] = await tx
        .select({ workspaceName: workspaces.name, inviterName: profiles.fullName, inviterEmail: profiles.email })
        .from(workspaces)
        .innerJoin(profiles, eq(profiles.id, sql`(select auth.uid())`))
        .where(eq(workspaces.id, workspaceId))
        .limit(1);
      if (!details) throw new Error("invite: workspace or inviter not readable");
      return details;
    });

    if (result === "already_member") {
      return { fieldErrors: { email: ["That person is already a member."] }, values };
    }
    invite = result;
  } catch (e) {
    unstable_rethrow(e);
    return { error: "Only the workspace owner can invite people (and not in the demo).", values };
  }

  const inviteUrl = siteUrl(`/invite/${token}`);
  // Awaited (not after()): the owner should know whether the email actually went out.
  // The invite exists either way; the copyable link is the fallback.
  const sent = await sendEmail({
    ...inviteEmail({
      workspaceName: invite.workspaceName,
      inviterName: invite.inviterName ?? invite.inviterEmail,
      inviteUrl,
      expiresInDays: INVITE_TTL_DAYS,
    }),
    to: email,
    replyTo: invite.inviterEmail,
    tag: "invite",
  });

  revalidatePath("/w/[workspace]/settings/members", "page");
  return {
    success: sent.ok
      ? `Invite emailed to ${email}. You can also share the link below; it works once and expires in ${INVITE_TTL_DAYS} days.`
      : `Invite created for ${email}, but the email couldn't be sent. Share the link below instead; it works once and expires in ${INVITE_TTL_DAYS} days.`,
    data: { inviteUrl },
  };
}

export async function revokeInvite(formData: FormData) {
  const parsed = revokeInviteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  await withRls((tx) =>
    tx
      .delete(invitations)
      .where(and(eq(invitations.id, parsed.data.inviteId), eq(invitations.workspaceId, parsed.data.workspaceId))),
  );
  revalidatePath("/w/[workspace]/settings/members", "page");
}

/** Owner removes a member, or a member removes themselves. RLS decides which is allowed. */
export async function removeMember(formData: FormData) {
  const parsed = removeMemberSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const removed = await withRls((tx) =>
    tx
      .delete(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspaceId, parsed.data.workspaceId),
          eq(workspaceMembers.userId, parsed.data.userId),
        ),
      )
      .returning({ userId: workspaceMembers.userId, isMe: sql<boolean>`${workspaceMembers.userId} = (select auth.uid())` }),
  );

  if (removed[0]?.isMe) redirect("/app");
  revalidatePath("/w/[workspace]/settings/members", "page");
}

const INVITE_ERRORS: Record<string, string> = {
  invite_invalid: "This invite has expired, was revoked, or was already used.",
  invite_email_mismatch: "This invite was sent to a different email address. Sign in with that address to accept it.",
};

export async function acceptInvite(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = acceptInviteSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: INVITE_ERRORS.invite_invalid };

  let slug: string;
  try {
    const rows = await withRls((tx) =>
      tx.execute<{ slug: string }>(
        sql`select private.accept_invitation(${hashToken(parsed.data.token)}) as slug`,
      ),
    );
    slug = rows[0].slug;
  } catch (e) {
    unstable_rethrow(e);
    const code = raisedCode(e);
    return { error: (code && INVITE_ERRORS[code]) ?? "Could not accept the invite. Try again." };
  }

  redirect(`/w/${slug}/reviews`);
}
