"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { adminDb } from "@/db/client";
import { withRls } from "@/db/rls";
import { profiles, workspaceMembers, workspaces } from "@/db/schema";
import type { ActionState } from "@/lib/action-state";
import { siteUrl } from "@/lib/env";
import { BillingNotConfiguredError, getStripe } from "@/lib/stripe";

const workspaceIdSchema = z.object({ workspaceId: z.uuid() });

/**
 * Loads the workspace for a billing action and checks the caller owns it. Runs under RLS, so
 * a non-member gets nothing back at all. Members (non-owners) can't manage billing.
 */
async function requireOwnedWorkspace(formData: FormData) {
  const parsed = workspaceIdSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Invalid request." } as const;

  const [row] = await withRls((tx) =>
    tx
      .select({
        id: workspaces.id,
        slug: workspaces.slug,
        name: workspaces.name,
        plan: workspaces.plan,
        isDemo: workspaces.isDemo,
        customerId: workspaces.stripeCustomerId,
        role: workspaceMembers.role,
        ownerEmail: profiles.email,
      })
      .from(workspaces)
      .innerJoin(
        workspaceMembers,
        and(eq(workspaceMembers.workspaceId, workspaces.id), eq(workspaceMembers.userId, sql`(select auth.uid())`)),
      )
      .innerJoin(profiles, eq(profiles.id, workspaceMembers.userId))
      .where(eq(workspaces.id, parsed.data.workspaceId))
      .limit(1),
  );

  if (!row) return { error: "Workspace not found." } as const;
  if (row.role !== "owner") return { error: "Only the workspace owner can manage billing." } as const;
  if (row.isDemo) return { error: "Billing is disabled in the demo workspace." } as const;
  return { workspace: row } as const;
}

function billingError(e: unknown): ActionState {
  unstable_rethrow(e);
  if (e instanceof BillingNotConfiguredError) {
    console.error(e.message);
    return { error: "Billing isn't set up on this server yet." };
  }
  console.error("[billing]", e);
  return { error: "Could not reach the payment provider. Try again in a moment." };
}

/** Creates (once) the Stripe customer for a workspace and stores its id. */
async function ensureCustomer(ws: { id: string; name: string; ownerEmail: string; customerId: string | null }) {
  if (ws.customerId) return ws.customerId;
  const { client } = getStripe();

  // Idempotency key: two concurrent clicks create ONE customer on Stripe's side.
  const customer = await client.customers.create(
    { email: ws.ownerEmail, name: ws.name, metadata: { workspaceId: ws.id } },
    { idempotencyKey: `workspace-customer-${ws.id}` },
  );

  // Admin connection: owners can't write Stripe columns (column grants). Only set if still empty.
  await adminDb
    .update(workspaces)
    .set({ stripeCustomerId: customer.id })
    .where(and(eq(workspaces.id, ws.id), isNull(workspaces.stripeCustomerId)));
  return customer.id;
}

export async function startCheckout(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await requireOwnedWorkspace(formData);
  if ("error" in result) return { error: result.error };
  const ws = result.workspace;

  // Already Pro: changes go through the portal, never a second subscription.
  if (ws.plan === "pro") return openPortal(_prev, formData);

  let url: string | null;
  try {
    const { client, env } = getStripe();
    const customer = await ensureCustomer(ws);
    const session = await client.checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: ws.id,
      line_items: [{ price: env.STRIPE_PRO_PRICE_ID, quantity: 1 }],
      // Lets the webhook map the subscription to the workspace without a lookup.
      subscription_data: { metadata: { workspaceId: ws.id } },
      allow_promotion_codes: true,
      success_url: siteUrl(`/w/${ws.slug}/settings/billing?checkout=success`),
      cancel_url: siteUrl(`/w/${ws.slug}/settings/billing?checkout=cancelled`),
    });
    url = session.url;
  } catch (e) {
    return billingError(e);
  }
  if (!url) return { error: "Could not start checkout. Try again." };
  redirect(url);
}

export async function openPortal(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await requireOwnedWorkspace(formData);
  if ("error" in result) return { error: result.error };
  const ws = result.workspace;
  if (!ws.customerId) return { error: "No billing account yet. Upgrade first." };

  let url: string;
  try {
    const { client } = getStripe();
    const session = await client.billingPortal.sessions.create({
      customer: ws.customerId,
      return_url: siteUrl(`/w/${ws.slug}/settings/billing`),
    });
    url = session.url;
  } catch (e) {
    return billingError(e);
  }
  redirect(url);
}
