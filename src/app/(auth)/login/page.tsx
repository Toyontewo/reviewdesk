import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DemoButton } from "@/components/auth/demo-button";
import { GoogleButton } from "@/components/auth/google-button";
import { LoginForm } from "@/components/auth/login-form";
import { OrDivider } from "@/components/auth/or-divider";
import { FormSkeleton } from "@/components/forms/form-skeleton";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { googleAuthEnabled } from "@/lib/env";
import { safeNext } from "@/lib/validation/auth";

export const metadata: Metadata = { title: "Sign in" };

// The card shell prerenders; only the part that reads ?next= waits for the request.
export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Welcome back</CardTitle>
        <CardDescription>Sign in to your ReviewDesk workspace.</CardDescription>
      </CardHeader>
      <CardContent>
        <Suspense fallback={<FormSkeleton rows={4} />}>
          <LoginOptions searchParams={searchParams} />
        </Suspense>
      </CardContent>
      <CardFooter className="justify-center text-sm text-muted-foreground">
        No account?&nbsp;
        <Link href="/signup" className="font-medium text-foreground underline-offset-4 hover:underline">
          Create one
        </Link>
      </CardFooter>
    </Card>
  );
}

async function LoginOptions({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const next = safeNext((await searchParams).next);
  return (
    <div className="grid gap-4">
      {googleAuthEnabled && (
        <>
          <GoogleButton next={next} />
          <OrDivider />
        </>
      )}
      <LoginForm next={next} />
      <OrDivider label="Just looking?" />
      <DemoButton className="w-full" label="Try the demo workspace" />
    </div>
  );
}
