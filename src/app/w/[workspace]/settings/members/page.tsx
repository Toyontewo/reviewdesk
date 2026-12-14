import type { Metadata } from "next";
import { ConfirmSubmit } from "@/components/forms/confirm-submit";
import { SubmitButton } from "@/components/forms/submit-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InviteForm } from "@/components/workspaces/invite-form";
import { initials } from "@/lib/initials";
import { removeMember, revokeInvite } from "@/server/actions/workspaces";
import { listMembers, listPendingInvites, requireWorkspace } from "@/server/queries/workspaces";

export const metadata: Metadata = { title: "Members" };

const dateFmt = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });

export default async function MembersPage({ params }: PageProps<"/w/[workspace]/settings/members">) {
  const ws = await requireWorkspace((await params).workspace);
  const isOwner = ws.role === "owner";
  const [members, invites] = await Promise.all([
    listMembers(ws.id),
    isOwner ? listPendingInvites(ws.id) : Promise.resolve([]),
  ]);

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Members</h1>
        <p className="text-sm text-muted-foreground">
          {isOwner ? "Invite teammates to work in this inbox." : "Only the owner can invite or remove people."}
        </p>
      </div>

      {isOwner && (
        <Card>
          <CardHeader>
            <CardTitle>Invite a teammate</CardTitle>
            <CardDescription>
              Members can read and triage reviews. They can&apos;t manage billing or invites.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {ws.isDemo ? (
              <p className="text-sm text-muted-foreground">Invites are disabled in the demo workspace.</p>
            ) : (
              <InviteForm workspaceId={ws.id} />
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            {members.length} {members.length === 1 ? "member" : "members"}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <ul className="divide-y">
            {members.map((m) => (
              <li key={m.userId} className="flex flex-wrap items-center gap-3 px-6 py-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium">
                  {initials(m.fullName ?? m.email)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {m.fullName ?? m.email}
                    {m.isMe && <span className="font-normal text-muted-foreground"> (you)</span>}
                  </p>
                  {m.fullName && <p className="truncate text-sm text-muted-foreground">{m.email}</p>}
                </div>
                <Badge variant={m.role === "owner" ? "default" : "secondary"} className="capitalize">
                  {m.role}
                </Badge>
                {isOwner && !m.isMe && (
                  <form action={removeMember}>
                    <input type="hidden" name="workspaceId" value={ws.id} />
                    <input type="hidden" name="userId" value={m.userId} />
                    <ConfirmSubmit variant="ghost" size="sm" message={`Remove ${m.email} from ${ws.name}?`}>
                      Remove
                    </ConfirmSubmit>
                  </form>
                )}
                {!isOwner && m.isMe && (
                  <form action={removeMember}>
                    <input type="hidden" name="workspaceId" value={ws.id} />
                    <input type="hidden" name="userId" value={m.userId} />
                    <ConfirmSubmit variant="ghost" size="sm" message={`Leave ${ws.name}?`}>
                      Leave
                    </ConfirmSubmit>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {isOwner && invites.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Pending invites</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y">
              {invites.map((inv) => (
                <li key={inv.id} className="flex flex-wrap items-center gap-3 px-6 py-3">
                  <p className="min-w-0 flex-1 truncate">{inv.email}</p>
                  <span className="text-sm text-muted-foreground">Expires {dateFmt.format(inv.expiresAt)}</span>
                  <form action={revokeInvite}>
                    <input type="hidden" name="workspaceId" value={ws.id} />
                    <input type="hidden" name="inviteId" value={inv.id} />
                    <SubmitButton variant="ghost" size="sm">
                      Revoke
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
