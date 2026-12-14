import type { Metadata } from "next";
import { Suspense } from "react";
import { Logo } from "@/components/brand/logo";
import { FormSkeleton } from "@/components/forms/form-skeleton";
import { SubmitButton } from "@/components/forms/submit-button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { signOut } from "@/server/actions/auth";
import { requireUser } from "@/server/auth";

export const metadata: Metadata = { title: "Your workspace" };

/**
 * Post-login landing route. Phase 2 turns this into a resolver that sends the
 * user to /onboarding (no workspace yet) or /w/[slug]/reviews.
 */
export default function AppHomePage() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-muted/40 px-4">
      <Logo href="/app" />
      <Suspense
        fallback={
          <Card className="w-full max-w-sm">
            <CardContent>
              <FormSkeleton rows={2} />
            </CardContent>
          </Card>
        }
      >
        <SignedInCard />
      </Suspense>
    </main>
  );
}

async function SignedInCard() {
  const user = await requireUser();
  const name = (user.user_metadata?.full_name as string | undefined) ?? user.email;

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="text-xl">Signed in as {name}</CardTitle>
        <CardDescription>Workspaces arrive in the next phase.</CardDescription>
      </CardHeader>
      <CardFooter>
        <form action={signOut}>
          <SubmitButton variant="outline">Sign out</SubmitButton>
        </form>
      </CardFooter>
    </Card>
  );
}
