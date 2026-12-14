import type { Metadata } from "next";
import { Inbox } from "lucide-react";
import { requireWorkspace } from "@/server/queries/workspaces";

export const metadata: Metadata = { title: "Reviews" };

// Placeholder until Phase 4 (dashboard). loading.tsx provides the Suspense boundary.
export default async function ReviewsPage({ params }: PageProps<"/w/[workspace]/reviews">) {
  const ws = await requireWorkspace((await params).workspace);

  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Reviews</h1>
      <div className="grid place-items-center gap-2 rounded-xl border border-dashed px-6 py-16 text-center">
        <Inbox className="size-8 text-muted-foreground" aria-hidden />
        <p className="font-medium">No reviews in {ws.name} yet</p>
        <p className="max-w-sm text-sm text-muted-foreground">
          Add a business to get its public review link. New reviews will land here.
        </p>
      </div>
    </div>
  );
}
