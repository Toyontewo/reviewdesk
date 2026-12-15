import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { GoogleButton } from "@/components/auth/google-button";
import { OrDivider } from "@/components/auth/or-divider";
import { SignupForm } from "@/components/auth/signup-form";
import { FormSkeleton } from "@/components/forms/form-skeleton";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { googleAuthEnabled } from "@/lib/env";
import { safeNext } from "@/lib/validation/auth";

export const metadata: Metadata = { title: "Create account" };

export default function SignupPage({ searchParams }: PageProps<"/signup">) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Create your account</CardTitle>
        <CardDescription>Free plan includes 1 business and 50 reviews a month.</CardDescription>
      </CardHeader>
      <CardContent>
        <Suspense fallback={<FormSkeleton rows={5} />}>
          <SignupOptions searchParams={searchParams} />
        </Suspense>
      </CardContent>
      <CardFooter className="justify-center text-sm text-muted-foreground">
        Already have an account?&nbsp;
        <Link href="/login" className="font-medium text-foreground underline-offset-4 hover:underline">
          Sign in
        </Link>
      </CardFooter>
    </Card>
  );
}

async function SignupOptions({ searchParams }: Pick<PageProps<"/signup">, "searchParams">) {
  const next = safeNext((await searchParams).next);
  return (
    <div className="grid gap-4">
      {googleAuthEnabled && (
        <>
          <GoogleButton next={next} />
          <OrDivider />
        </>
      )}
      <SignupForm next={next} />
    </div>
  );
}
