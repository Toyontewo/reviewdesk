import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FormSkeleton } from "@/components/forms/form-skeleton";
import { PublicReviewForm } from "@/components/reviews/public-review-form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getPublicBusiness } from "@/server/queries/businesses";

export async function generateMetadata({ params }: PageProps<"/r/[slug]">): Promise<Metadata> {
  const business = await getPublicBusiness((await params).slug);
  return {
    title: business ? `Review ${business.name}` : "Review",
    robots: { index: false }, // per-business feedback links shouldn't be indexed
  };
}

export default function PublicReviewPage({ params }: PageProps<"/r/[slug]">) {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-muted/40 px-4 py-10">
      <Card className="w-full max-w-lg">
        <Suspense
          fallback={
            <CardContent>
              <FormSkeleton rows={5} />
            </CardContent>
          }
        >
          <ReviewBody params={params} />
        </Suspense>
      </Card>
      <p className="text-xs text-muted-foreground">
        Powered by{" "}
        <Link href="/" className="underline underline-offset-4">
          ReviewDesk
        </Link>
      </p>
    </main>
  );
}

async function ReviewBody({ params }: Pick<PageProps<"/r/[slug]">, "params">) {
  const business = await getPublicBusiness((await params).slug);
  if (!business) notFound();

  return (
    <>
      <CardHeader>
        <CardTitle className="text-xl">Review {business.name}</CardTitle>
        <CardDescription>Your feedback goes straight to the team. It takes 30 seconds.</CardDescription>
      </CardHeader>
      <CardContent>
        <PublicReviewForm businessSlug={business.slug} businessName={business.name} />
      </CardContent>
    </>
  );
}
