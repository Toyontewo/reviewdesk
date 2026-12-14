import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Plan } from "@/lib/plans";
import {
  type BillingGateway,
  type BillingStore,
  handleStripeEvent,
  type SubscriptionSnapshot,
} from "@/server/billing/handle-stripe-event";

/*
 * In-memory fakes for the two boundaries of the handler. The fake transaction copies state
 * before running and restores it if the callback throws, like a real Postgres rollback.
 */

type WorkspaceRow = {
  plan: Plan;
  customerId: string | null;
  subscriptionId: string | null;
  status: string | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  lockedReviews: number;
};

type State = { workspaces: Map<string, WorkspaceRow>; events: Set<string> };

const WS = "ws_1";
const CUSTOMER = "cus_1";
const SUB = "sub_1";
const PERIOD_END = 1_798_000_000; // unix seconds

function freshState(overrides: Partial<WorkspaceRow> = {}): State {
  return {
    workspaces: new Map([
      [
        WS,
        {
          plan: "free",
          customerId: CUSTOMER,
          subscriptionId: null,
          status: null,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
          lockedReviews: 3,
          ...overrides,
        },
      ],
    ]),
    events: new Set(),
  };
}

function cloneState(s: State): State {
  return {
    workspaces: new Map([...s.workspaces].map(([k, v]) => [k, { ...v }])),
    events: new Set(s.events),
  };
}

function storeFor(state: State, hooks: { failOnSave?: boolean } = {}): BillingStore {
  return {
    async recordEvent(id) {
      if (state.events.has(id)) return false;
      state.events.add(id);
      return true;
    },
    async findWorkspaceIdByCustomer(customerId) {
      for (const [id, ws] of state.workspaces) if (ws.customerId === customerId) return id;
      return null;
    },
    async getWorkspaceBilling(workspaceId) {
      const ws = state.workspaces.get(workspaceId);
      return ws ? { plan: ws.plan, subscriptionId: ws.subscriptionId } : null;
    },
    async saveSubscription(s: SubscriptionSnapshot) {
      if (hooks.failOnSave) throw new Error("db down");
      const ws = state.workspaces.get(s.workspaceId)!;
      Object.assign(ws, {
        plan: s.plan,
        customerId: s.customerId,
        subscriptionId: s.subscriptionId,
        status: s.status,
        currentPeriodEnd: s.currentPeriodEnd,
        cancelAtPeriodEnd: s.cancelAtPeriodEnd,
      });
    },
    async unlockReviews(workspaceId) {
      const ws = state.workspaces.get(workspaceId)!;
      const n = ws.lockedReviews;
      ws.lockedReviews = 0;
      return n;
    },
  };
}

function makeDeps(ctx: { state: State; stripe: Map<string, Stripe.Subscription>; failOnSave?: boolean }) {
  const gateway: BillingGateway = {
    retrieveSubscription: vi.fn(async (id: string) => {
      const sub = ctx.stripe.get(id);
      if (!sub) throw new Error(`no such subscription ${id}`);
      return sub;
    }),
  };
  const transaction = async <T>(fn: (store: BillingStore) => Promise<T>): Promise<T> => {
    const draft = cloneState(ctx.state);
    const result = await fn(storeFor(draft, { failOnSave: ctx.failOnSave }));
    ctx.state.workspaces = draft.workspaces; // commit
    ctx.state.events = draft.events;
    return result;
  };
  return { gateway, transaction };
}

function subscription(over: {
  id?: string;
  status?: string;
  customer?: string | null;
  workspaceId?: string;
  cancelAtPeriodEnd?: boolean;
  periodEnds?: number[];
}): Stripe.Subscription {
  return {
    id: over.id ?? SUB,
    object: "subscription",
    status: over.status ?? "active",
    customer: over.customer === undefined ? CUSTOMER : over.customer,
    metadata: over.workspaceId ? { workspaceId: over.workspaceId } : {},
    cancel_at_period_end: over.cancelAtPeriodEnd ?? false,
    items: {
      object: "list",
      data: (over.periodEnds ?? [PERIOD_END]).map((end, i) => ({ id: `si_${i}`, current_period_end: end })),
    },
  } as unknown as Stripe.Subscription;
}

let seq = 0;
function event(type: string, object: Record<string, unknown>, id = `evt_${++seq}`): Stripe.Event {
  return { id, object: "event", type, data: { object } } as unknown as Stripe.Event;
}

function checkoutCompleted(over: { subscription?: unknown; mode?: string; clientReferenceId?: string | null } = {}) {
  return event("checkout.session.completed", {
    object: "checkout.session",
    mode: over.mode ?? "subscription",
    subscription: over.subscription === undefined ? SUB : over.subscription,
    client_reference_id: over.clientReferenceId === undefined ? WS : over.clientReferenceId,
  });
}

const subEvent = (type: string, sub: Stripe.Subscription, id?: string) =>
  event(type, sub as unknown as Record<string, unknown>, id);

describe("handleStripeEvent", () => {
  let ctx: { state: State; stripe: Map<string, Stripe.Subscription>; failOnSave?: boolean };

  beforeEach(() => {
    ctx = { state: freshState(), stripe: new Map([[SUB, subscription({ workspaceId: WS })]]) };
  });

  describe("filtering", () => {
    it("ignores event types it doesn't handle, without touching Stripe or the DB", async () => {
      const deps = makeDeps(ctx);
      const result = await handleStripeEvent(event("invoice.paid", {}), deps);
      expect(result).toEqual({ status: "ignored", reason: "unhandled type invoice.paid" });
      expect(deps.gateway.retrieveSubscription).not.toHaveBeenCalled();
      expect(ctx.state.events.size).toBe(0);
    });

    it("ignores one-off payment checkouts", async () => {
      const result = await handleStripeEvent(checkoutCompleted({ mode: "payment" }), makeDeps(ctx));
      expect(result.status).toBe("ignored");
    });

    it("ignores a checkout with no subscription", async () => {
      const result = await handleStripeEvent(checkoutCompleted({ subscription: null }), makeDeps(ctx));
      expect(result).toEqual({ status: "ignored", reason: "no subscription on event" });
    });
  });

  describe("upgrade", () => {
    it("checkout.session.completed upgrades to Pro, stores the subscription and unlocks held reviews", async () => {
      const result = await handleStripeEvent(checkoutCompleted(), makeDeps(ctx));

      expect(result).toEqual({ status: "applied", workspaceId: WS, plan: "pro", unlocked: 3 });
      expect(ctx.state.workspaces.get(WS)).toEqual({
        plan: "pro",
        customerId: CUSTOMER,
        subscriptionId: SUB,
        status: "active",
        currentPeriodEnd: new Date(PERIOD_END * 1000),
        cancelAtPeriodEnd: false,
        lockedReviews: 0,
      });
    });

    it("accepts an expanded subscription object on the checkout session", async () => {
      const result = await handleStripeEvent(checkoutCompleted({ subscription: { id: SUB } }), makeDeps(ctx));
      expect(result).toMatchObject({ status: "applied", plan: "pro" });
    });

    it("uses the latest period end across subscription items", async () => {
      ctx.stripe.set(SUB, subscription({ workspaceId: WS, periodEnds: [PERIOD_END - 100, PERIOD_END, 1] }));
      await handleStripeEvent(subEvent("customer.subscription.updated", ctx.stripe.get(SUB)!), makeDeps(ctx));
      expect(ctx.state.workspaces.get(WS)!.currentPeriodEnd).toEqual(new Date(PERIOD_END * 1000));
    });
  });

  describe("idempotency", () => {
    it("treats a redelivered event as a no-op", async () => {
      const evt = checkoutCompleted();
      await handleStripeEvent(evt, makeDeps(ctx));
      ctx.state.workspaces.get(WS)!.lockedReviews = 2; // new reviews held since

      const again = await handleStripeEvent(evt, makeDeps(ctx));

      expect(again).toEqual({ status: "duplicate" });
      expect(ctx.state.workspaces.get(WS)!.lockedReviews).toBe(2);
      expect(ctx.state.events.size).toBe(1);
    });

    it("rolls back the event record when processing fails, so Stripe's retry is processed", async () => {
      const evt = checkoutCompleted();
      await expect(handleStripeEvent(evt, makeDeps({ ...ctx, failOnSave: true }))).rejects.toThrow("db down");
      expect(ctx.state.events.size).toBe(0);
      expect(ctx.state.workspaces.get(WS)!.plan).toBe("free");

      const retry = await handleStripeEvent(evt, makeDeps(ctx));
      expect(retry).toMatchObject({ status: "applied", plan: "pro" });
    });
  });

  describe("ordering", () => {
    it("applies Stripe's current state, not the event payload's", async () => {
      // An old `updated` event says active, but the subscription has since been cancelled.
      const stalePayload = subscription({ workspaceId: WS, status: "active" });
      ctx.stripe.set(SUB, subscription({ workspaceId: WS, status: "canceled" }));

      const result = await handleStripeEvent(subEvent("customer.subscription.updated", stalePayload), makeDeps(ctx));

      expect(result).toMatchObject({ status: "applied", plan: "free" });
      expect(ctx.state.workspaces.get(WS)!.status).toBe("canceled");
    });

    it("ends in the same state whichever order created/checkout arrive in", async () => {
      const a = { state: freshState(), stripe: ctx.stripe };
      await handleStripeEvent(checkoutCompleted(), makeDeps(a));
      await handleStripeEvent(subEvent("customer.subscription.created", ctx.stripe.get(SUB)!), makeDeps(a));

      const b = { state: freshState(), stripe: ctx.stripe };
      await handleStripeEvent(subEvent("customer.subscription.created", ctx.stripe.get(SUB)!), makeDeps(b));
      await handleStripeEvent(checkoutCompleted(), makeDeps(b));

      expect(a.state.workspaces).toEqual(b.state.workspaces);
    });

    it("skips a late event about a replaced subscription instead of downgrading", async () => {
      ctx.state = freshState({ plan: "pro", subscriptionId: "sub_new", status: "active", lockedReviews: 0 });
      ctx.stripe.set("sub_old", subscription({ id: "sub_old", workspaceId: WS, status: "canceled" }));

      const result = await handleStripeEvent(
        subEvent("customer.subscription.deleted", ctx.stripe.get("sub_old")!),
        makeDeps(ctx),
      );

      expect(result).toEqual({ status: "skipped", reason: "stale event for replaced subscription sub_old" });
      expect(ctx.state.workspaces.get(WS)).toMatchObject({ plan: "pro", subscriptionId: "sub_new" });
    });

    it("lets a new Pro subscription replace an old one", async () => {
      ctx.state = freshState({ plan: "free", subscriptionId: "sub_old", status: "canceled" });
      const result = await handleStripeEvent(checkoutCompleted(), makeDeps(ctx));
      expect(result).toMatchObject({ status: "applied", plan: "pro" });
      expect(ctx.state.workspaces.get(WS)!.subscriptionId).toBe(SUB);
    });
  });

  describe("lifecycle", () => {
    beforeEach(async () => {
      await handleStripeEvent(checkoutCompleted(), makeDeps(ctx));
    });

    it("records cancel-at-period-end while keeping Pro", async () => {
      ctx.stripe.set(SUB, subscription({ workspaceId: WS, cancelAtPeriodEnd: true }));
      const result = await handleStripeEvent(subEvent("customer.subscription.updated", ctx.stripe.get(SUB)!), makeDeps(ctx));
      expect(result).toMatchObject({ plan: "pro" });
      expect(ctx.state.workspaces.get(WS)!.cancelAtPeriodEnd).toBe(true);
    });

    it("keeps Pro while a renewal payment is being retried (past_due)", async () => {
      ctx.stripe.set(SUB, subscription({ workspaceId: WS, status: "past_due" }));
      await handleStripeEvent(subEvent("customer.subscription.updated", ctx.stripe.get(SUB)!), makeDeps(ctx));
      expect(ctx.state.workspaces.get(WS)).toMatchObject({ plan: "pro", status: "past_due" });
    });

    it("downgrades to Free when the subscription is deleted, without unlocking anything", async () => {
      ctx.state.workspaces.get(WS)!.lockedReviews = 0;
      ctx.stripe.set(SUB, subscription({ workspaceId: WS, status: "canceled" }));
      const result = await handleStripeEvent(subEvent("customer.subscription.deleted", ctx.stripe.get(SUB)!), makeDeps(ctx));
      expect(result).toEqual({ status: "applied", workspaceId: WS, plan: "free", unlocked: 0 });
    });

    it("downgrades when paused and restores Pro when resumed", async () => {
      ctx.stripe.set(SUB, subscription({ workspaceId: WS, status: "paused" }));
      await handleStripeEvent(subEvent("customer.subscription.paused", ctx.stripe.get(SUB)!), makeDeps(ctx));
      expect(ctx.state.workspaces.get(WS)!.plan).toBe("free");

      ctx.stripe.set(SUB, subscription({ workspaceId: WS, status: "active" }));
      await handleStripeEvent(subEvent("customer.subscription.resumed", ctx.stripe.get(SUB)!), makeDeps(ctx));
      expect(ctx.state.workspaces.get(WS)!.plan).toBe("pro");
    });
  });

  describe("finding the workspace", () => {
    it("prefers subscription metadata", async () => {
      ctx.state.workspaces.set("ws_other", { ...ctx.state.workspaces.get(WS)!, customerId: null });
      ctx.stripe.set(SUB, subscription({ workspaceId: "ws_other" }));
      const result = await handleStripeEvent(checkoutCompleted({ clientReferenceId: WS }), makeDeps(ctx));
      expect(result).toMatchObject({ workspaceId: "ws_other" });
    });

    it("falls back to the checkout's client_reference_id", async () => {
      ctx.stripe.set(SUB, subscription({}));
      ctx.state.workspaces.get(WS)!.customerId = null;
      const result = await handleStripeEvent(checkoutCompleted({ clientReferenceId: WS }), makeDeps(ctx));
      expect(result).toMatchObject({ status: "applied", workspaceId: WS });
    });

    it("falls back to the Stripe customer id", async () => {
      ctx.stripe.set(SUB, subscription({}));
      const result = await handleStripeEvent(subEvent("customer.subscription.updated", ctx.stripe.get(SUB)!), makeDeps(ctx));
      expect(result).toMatchObject({ status: "applied", workspaceId: WS });
    });

    it("skips (and records, so Stripe stops retrying) when no workspace matches", async () => {
      ctx.stripe.set(SUB, subscription({ customer: "cus_unknown" }));
      const result = await handleStripeEvent(subEvent("customer.subscription.updated", ctx.stripe.get(SUB)!), makeDeps(ctx));
      expect(result).toEqual({ status: "skipped", reason: "no workspace for customer cus_unknown" });
      expect(ctx.state.events.size).toBe(1);
    });

    it("skips when the workspace no longer exists", async () => {
      ctx.stripe.set(SUB, subscription({ workspaceId: "ws_deleted" }));
      const result = await handleStripeEvent(subEvent("customer.subscription.updated", ctx.stripe.get(SUB)!), makeDeps(ctx));
      expect(result).toEqual({ status: "skipped", reason: "workspace ws_deleted not found" });
    });

    it("skips a subscription with no customer", async () => {
      ctx.stripe.set(SUB, subscription({ customer: null, workspaceId: WS }));
      const result = await handleStripeEvent(checkoutCompleted(), makeDeps(ctx));
      expect(result).toEqual({ status: "skipped", reason: "subscription has no customer" });
    });
  });
});
