import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { FormSkeleton } from "@/components/forms/form-skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/server/auth";

export const metadata: Metadata = { title: "Choose a new password" };

// Reached via the recovery email link, which signs the user in first.
export default function ResetPasswordPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Choose a new password</CardTitle>
      </CardHeader>
      <CardContent>
        <Suspense fallback={<FormSkeleton rows={3} />}>
          <ResetPasswordBody />
        </Suspense>
      </CardContent>
    </Card>
  );
}

async function ResetPasswordBody() {
  const user = await requireUser();
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">For {user.email}</p>
      <ResetPasswordForm />
    </div>
  );
}
