import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, Store } from "lucide-react";
import { CreateBusinessForm } from "@/components/businesses/create-business-form";
import { ConfirmSubmit } from "@/components/forms/confirm-submit";
import { CopyButton } from "@/components/forms/copy-button";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { siteUrl } from "@/lib/env";
import { canAddBusiness, PLAN_LIMITS } from "@/lib/plans";
import { deleteBusiness } from "@/server/actions/businesses";
import { listBusinesses } from "@/server/queries/businesses";
import { requireWorkspace } from "@/server/queries/workspaces";

export const metadata: Metadata = { title: "Businesses" };

export default async function BusinessesPage({ params }: PageProps<"/w/[workspace]/businesses">) {
  const ws = await requireWorkspace((await params).workspace);
  const list = await listBusinesses(ws.id);
  const canAdd = canAddBusiness(ws.plan, list.length);

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Businesses</h1>
        <p className="text-sm text-muted-foreground">
          Each business gets a public link customers use to leave a review. No account needed.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Add a business</CardTitle>
          {ws.plan === "free" && (
            <CardDescription>
              Free plan: {list.length} of {PLAN_LIMITS.free.businesses} business used.
            </CardDescription>
          )}
        </CardHeader>
        <CardContent>
          {canAdd ? (
            <CreateBusinessForm workspaceId={ws.id} />
          ) : (
            <p className="text-sm text-muted-foreground">
              You&apos;ve reached the Free plan&apos;s limit.{" "}
              {ws.role === "owner" ? (
                <Link href={`/w/${ws.slug}/settings/billing`} className="font-medium text-foreground underline underline-offset-4">
                  Upgrade to Pro
                </Link>
              ) : (
                "Ask the workspace owner to upgrade to Pro"
              )}{" "}
              for unlimited businesses.
            </p>
          )}
        </CardContent>
      </Card>

      {list.length === 0 ? (
        <div className="grid place-items-center gap-2 rounded-xl border border-dashed px-6 py-16 text-center">
          <Store className="size-8 text-muted-foreground" aria-hidden />
          <p className="font-medium">No businesses yet</p>
          <p className="max-w-sm text-sm text-muted-foreground">Add one above to get its review link.</p>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {list.map((b) => {
            const link = siteUrl(`/r/${b.slug}`);
            return (
              <li key={b.id}>
                <Card>
                  <CardHeader>
                    <CardTitle className="truncate">{b.name}</CardTitle>
                    <CardDescription>
                      {b.reviewCount} {b.reviewCount === 1 ? "review" : "reviews"}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-3">
                    <code className="truncate rounded-md bg-muted px-2 py-1.5 text-xs">{link}</code>
                    <div className="flex flex-wrap gap-2">
                      <CopyButton value={link} label="Copy link" />
                      <a
                        href={`/r/${b.slug}`}
                        target="_blank"
                        rel="noreferrer"
                        className={buttonVariants({ variant: "outline", size: "sm" })}
                      >
                        <ExternalLink aria-hidden />
                        Open
                      </a>
                      {ws.role === "owner" && (
                        <form action={deleteBusiness} className="ml-auto">
                          <input type="hidden" name="workspaceId" value={ws.id} />
                          <input type="hidden" name="businessId" value={b.id} />
                          <ConfirmSubmit
                            variant="ghost"
                            size="sm"
                            message={`Delete ${b.name}? Its ${b.reviewCount} reviews will be deleted too. This can't be undone.`}
                          >
                            Delete
                          </ConfirmSubmit>
                        </form>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
