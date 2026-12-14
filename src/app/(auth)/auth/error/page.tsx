import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { TriangleAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Sign-in problem" };

const DEFAULT_MESSAGE = "Something went wrong while signing you in.";
const MESSAGES: Record<string, string> = {
  link: "This link is invalid or has expired. Links work once and expire after an hour.",
  oauth: "We couldn't start Google sign-in. Please try again.",
};

export default function AuthErrorPage({ searchParams }: PageProps<"/auth/error">) {
  return (
    <Card>
      <CardHeader className="text-center">
        <TriangleAlert className="mx-auto mb-2 size-10 text-destructive" aria-hidden />
        <CardTitle className="text-xl">That didn&apos;t work</CardTitle>
        <CardDescription>
          <Suspense fallback={DEFAULT_MESSAGE}>
            <ErrorMessage searchParams={searchParams} />
          </Suspense>
        </CardDescription>
      </CardHeader>
      <CardFooter className="justify-center gap-2">
        <Link href="/login" className={buttonVariants()}>
          Back to sign in
        </Link>
        <Link href="/forgot-password" className={buttonVariants({ variant: "outline" })}>
          Reset password
        </Link>
      </CardFooter>
    </Card>
  );
}

async function ErrorMessage({ searchParams }: Pick<PageProps<"/auth/error">, "searchParams">) {
  const { reason } = await searchParams;
  return MESSAGES[typeof reason === "string" ? reason : ""] ?? DEFAULT_MESSAGE;
}
