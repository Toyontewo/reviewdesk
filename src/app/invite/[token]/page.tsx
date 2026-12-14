import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { eq } from "drizzle-orm";
import { Logo } from "@/components/brand/logo";
import { FormSkeleton } from "@/components/forms/form-skeleton";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AcceptInviteForm } from "@/components/workspaces/accept-invite-form";
import { adminDb } from "@/db/client";
import { invitations, workspaces } from "@/db/schema";
import { hashToken } from "@/lib/tokens";
import { getUser } from "@/server/auth";

export const metadata: Metadata = { title: "Join workspace", robots: { index: false } };

export default function InvitePage({ params }: PageProps<"/invite/[token]">) {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-muted/40 px-4 py-10">
      <Logo />
      <Card className="w-full max-w-sm">
        <Suspense
          fallback={
            <CardContent>
              <FormSkeleton rows={3} />
            </CardContent>
          }
        >
          <InviteBody params={params} />
        </Suspense>
      </Card>
    </main>
  );
}

/**
 * Preview uses the admin connection because the visitor isn't a member yet (often not even
 * signed in). That's safe: the lookup is keyed by the hash of a 256-bit secret token, and it
 * only reveals the workspace name and invited email to whoever holds that token.
 * Accepting goes through RLS (private.accept_invitation), which also checks the email matches.
 */
async function InviteBody({ params }: Pick<PageProps<"/invite/[token]">, "params">) {
  const { token } = await params;
  const [invite] = await adminDb
    .select({
      email: invitations.email,
      expiresAt: invitations.expiresAt,
      acceptedAt: invitations.acceptedAt,
      workspaceName: workspaces.name,
    })
    .from(invitations)
    .innerJoin(workspaces, eq(workspaces.id, invitations.workspaceId))
    .where(eq(invitations.tokenHash, hashToken(token)))
    .limit(1);

  if (!invite || invite.acceptedAt || invite.expiresAt < new Date()) {
    return (
      <CardHeader className="text-center">
        <CardTitle className="text-xl">Invite not valid</CardTitle>
        <CardDescription>
          This invite has expired, was revoked, or was already used. Ask the workspace owner for a new one.
        </CardDescription>
      </CardHeader>
    );
  }

  const user = await getUser();
  const next = encodeURIComponent(`/invite/${token}`);
  const wrongAccount = user && user.email?.toLowerCase() !== invite.email;

  return (
    <>
      <CardHeader>
        <CardTitle className="text-xl">Join {invite.workspaceName}</CardTitle>
        <CardDescription>
          You&apos;ve been invited as a member. This invite is for <strong>{invite.email}</strong>.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {!user && (
          <>
            <Link href={`/signup?next=${next}`} className={buttonVariants({ className: "w-full" })}>
              Create an account
            </Link>
            <Link href={`/login?next=${next}`} className={buttonVariants({ variant: "outline", className: "w-full" })}>
              I already have an account
            </Link>
          </>
        )}
        {wrongAccount && (
          <p className="text-sm text-muted-foreground">
            You&apos;re signed in as {user.email}. Sign out and sign in as {invite.email} to accept.
          </p>
        )}
        {user && !wrongAccount && <AcceptInviteForm token={token} />}
      </CardContent>
    </>
  );
}
