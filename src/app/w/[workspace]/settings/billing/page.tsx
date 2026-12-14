import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Check, CircleCheck, Clock } from "lucide-react";
import { ManageBillingButton, UpgradeButton } from "@/components/billing/billing-buttons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { PLAN_LIMITS, reviewUsage } from "@/lib/plans";
import { isBillingConfigured } from "@/lib/stripe";
import { cn } from "@/lib/utils";
import { getBillingOverview, getProPriceLabel } from "@/server/queries/billing";
import { requireWorkspace } from "@/server/queries/workspaces";

export const metadata: Metadata = { title: "Billing" };

const dateFmt = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" });

export default async function BillingPage({ params, searchParams }: PageProps<"/w/[workspace]/settings/billing">) {
  const ws = await requireWorkspace((await params).workspace);
  const { checkout } = await searchParams;
  const [billing, priceLabel] = await Promise.all([getBillingOverview(ws.id), getProPriceLabel()]);

  const isOwner = ws.role === "owner";
  const isPro = billing.plan === "pro";
  const usage = reviewUsage(billing.plan, billing.reviewsThisMonth);
  const canTransact = isOwner && !ws.isDemo && isBillingConfigured();

  return (
    <div className="grid max-w-4xl gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
        <p className="text-sm text-muted-foreground">
          {isOwner ? "Your plan, usage and payment details." : "Only the workspace owner can change the plan."}
        </p>
      </div>

      {checkout === "success" &&
        (isPro ? (
          <Alert>
            <CircleCheck aria-hidden />
            <AlertTitle>You&apos;re on Pro</AlertTitle>
            <AlertDescription>
              Unlimited businesses and reviews are active
              {billing.locked === 0 ? ", and any reviews held back by the Free limit are now visible." : "."}
            </AlertDescription>
          </Alert>
        ) : (
          // Checkout redirects back before Stripe's webhook has necessarily reached us.
          <Alert>
            <Clock aria-hidden />
            <AlertTitle>Payment received, activating Pro</AlertTitle>
            <AlertDescription>
              This usually takes a few seconds.{" "}
              <Link href={`/w/${ws.slug}/settings/billing?checkout=success`} className="font-medium text-foreground underline underline-offset-4">
                Refresh
              </Link>
            </AlertDescription>
          </Alert>
        ))}
      {checkout === "cancelled" && (
        <Alert>
          <AlertTitle>Checkout cancelled</AlertTitle>
          <AlertDescription>No charge was made. You&apos;re still on the {isPro ? "Pro" : "Free"} plan.</AlertDescription>
        </Alert>
      )}
      {billing.status === "past_due" && (
        <Alert variant="destructive">
          <AlertTriangle aria-hidden />
          <AlertTitle>Your last payment failed</AlertTitle>
          <AlertDescription>
            Pro stays active while we retry the card. Update your payment method to avoid dropping to Free.
          </AlertDescription>
        </Alert>
      )}
      {ws.isDemo && (
        <Alert>
          <AlertTitle>Demo workspace</AlertTitle>
          <AlertDescription>Billing is disabled here. Sign up for your own workspace to try checkout.</AlertDescription>
        </Alert>
      )}

      <section aria-label="Plans" className="grid gap-4 md:grid-cols-2">
        <PlanCard
          name="Free"
          price="$0"
          current={!isPro}
          features={[
            `${PLAN_LIMITS.free.businesses} business`,
            `${PLAN_LIMITS.free.reviewsPerMonth} reviews a month`,
            "Extra reviews saved, unlocked when you upgrade",
            "Team members and internal notes",
          ]}
        />
        <PlanCard
          name="Pro"
          price={priceLabel ?? "Pro"}
          current={isPro}
          highlight
          features={["Unlimited businesses", "Unlimited reviews", "Everything in Free"]}
          footer={
            !canTransact ? null : isPro ? (
              <ManageBillingButton workspaceId={ws.id} />
            ) : (
              <UpgradeButton workspaceId={ws.id} />
            )
          }
          note={
            isPro && billing.currentPeriodEnd
              ? billing.cancelAtPeriodEnd
                ? `Cancels on ${dateFmt.format(billing.currentPeriodEnd)}. You keep Pro until then.`
                : `Renews on ${dateFmt.format(billing.currentPeriodEnd)}.`
              : undefined
          }
        />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Usage</CardTitle>
          <CardDescription>Monthly limits reset on the 1st (UTC).</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <UsageMeter
            label="Reviews this month"
            used={usage.used}
            limit={usage.limit}
            extra={billing.locked > 0 ? `${billing.locked} more held back by the Free limit` : undefined}
          />
          <UsageMeter
            label="Businesses"
            used={billing.businessCount}
            limit={isPro ? null : PLAN_LIMITS.free.businesses}
          />
        </CardContent>
      </Card>

      {isOwner && !ws.isDemo && !isPro && billing.hasCustomer && (
        <div className="max-w-xs">
          <ManageBillingButton workspaceId={ws.id} label="Invoices and payment methods" />
        </div>
      )}
      {isOwner && !ws.isDemo && !isBillingConfigured() && (
        <p className="text-sm text-muted-foreground">Billing isn&apos;t configured on this server (Stripe keys missing).</p>
      )}
    </div>
  );
}

function PlanCard({
  name,
  price,
  features,
  current,
  highlight,
  footer,
  note,
}: {
  name: string;
  price: string;
  features: string[];
  current: boolean;
  highlight?: boolean;
  footer?: React.ReactNode;
  note?: string;
}) {
  return (
    <Card className={cn(highlight && "ring-2 ring-primary")}>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-lg">{name}</CardTitle>
          {current && <Badge>Current plan</Badge>}
        </div>
        <p className="text-2xl font-semibold tracking-tight">{price}</p>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-2 text-sm">
          {features.map((f) => (
            <li key={f} className="flex gap-2">
              <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
              {f}
            </li>
          ))}
        </ul>
        {note && <p className="mt-4 text-sm text-muted-foreground">{note}</p>}
      </CardContent>
      {footer && <CardFooter>{footer}</CardFooter>}
    </Card>
  );
}

function UsageMeter({ label, used, limit, extra }: { label: string; used: number; limit: number | null; extra?: string }) {
  const percent = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between text-sm">
        <span>{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {used}
          {limit != null ? ` / ${limit}` : " (unlimited)"}
        </span>
      </div>
      {limit != null && (
        <div
          className="h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label={label}
          aria-valuenow={used}
          aria-valuemin={0}
          aria-valuemax={limit}
        >
          <div className={cn("h-full rounded-full", percent >= 90 ? "bg-rose-500" : "bg-primary")} style={{ width: `${percent}%` }} />
        </div>
      )}
      {extra && <p className="text-xs text-muted-foreground">{extra}</p>}
    </div>
  );
}
