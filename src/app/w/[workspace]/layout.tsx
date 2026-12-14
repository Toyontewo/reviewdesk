import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { Badge } from "@/components/ui/badge";
import { UserMenu } from "@/components/workspaces/user-menu";
import { WorkspaceNav } from "@/components/workspaces/workspace-nav";
import { WorkspaceSwitcher } from "@/components/workspaces/workspace-switcher";
import { getUser } from "@/server/auth";
import { listMyWorkspaces, requireWorkspace } from "@/server/queries/workspaces";

export default function WorkspaceLayout({ children, params }: LayoutProps<"/w/[workspace]">) {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="border-b bg-background">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <Suspense fallback={<HeaderSkeleton />}>
            <WorkspaceHeader params={params} />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}

async function WorkspaceHeader({ params }: Pick<LayoutProps<"/w/[workspace]">, "params">) {
  const { workspace: slug } = await params;
  const [ws, mine, user] = await Promise.all([requireWorkspace(slug), listMyWorkspaces(), getUser()]);

  return (
    <>
      <div className="flex h-14 items-center gap-2">
        <Logo href="/app" />
        <span className="text-muted-foreground" aria-hidden>
          /
        </span>
        <WorkspaceSwitcher current={ws} workspaces={mine} />
        {ws.isDemo && <Badge variant="secondary">Demo</Badge>}
        <div className="ml-auto">
          <UserMenu
            name={(user?.user_metadata?.full_name as string | undefined) ?? null}
            email={user?.email ?? ""}
          />
        </div>
      </div>
      <WorkspaceNav slug={ws.slug} />
    </>
  );
}

function HeaderSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="flex h-14 items-center gap-3">
        <div className="h-8 w-32 animate-pulse rounded bg-muted" />
        <div className="h-6 w-40 animate-pulse rounded bg-muted" />
        <div className="ml-auto size-8 animate-pulse rounded-full bg-muted" />
      </div>
      <div className="h-10" />
    </div>
  );
}
