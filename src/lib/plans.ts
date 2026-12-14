/**
 * Plan limits and the rules that apply them. Pure functions, no I/O, so they're unit-tested
 * directly. The business limit is also enforced by a DB trigger (drizzle/0004): keep in sync.
 */
export type Plan = "free" | "pro";

export const PLAN_LIMITS = {
  free: { businesses: 1, reviewsPerMonth: 50 },
  pro: { businesses: Number.POSITIVE_INFINITY, reviewsPerMonth: Number.POSITIVE_INFINITY },
} as const satisfies Record<Plan, { businesses: number; reviewsPerMonth: number }>;

export function canAddBusiness(plan: Plan, currentBusinessCount: number) {
  return currentBusinessCount < PLAN_LIMITS[plan].businesses;
}

/**
 * Whether a new review should be stored as locked. `acceptedThisMonth` counts the workspace's
 * unlocked reviews since the start of the current UTC month. Over-quota reviews are kept
 * (never lose a customer's feedback) but hidden until the workspace upgrades.
 */
export function shouldLockReview(plan: Plan, acceptedThisMonth: number) {
  return acceptedThisMonth >= PLAN_LIMITS[plan].reviewsPerMonth;
}

/** Quota windows are calendar months in UTC, so every server instance agrees. */
export function startOfUtcMonth(now: Date = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export function reviewUsage(plan: Plan, acceptedThisMonth: number) {
  const limit = PLAN_LIMITS[plan].reviewsPerMonth;
  const unlimited = !Number.isFinite(limit);
  return {
    used: acceptedThisMonth,
    limit: unlimited ? null : limit,
    remaining: unlimited ? null : Math.max(0, limit - acceptedThisMonth),
    percent: unlimited ? 0 : Math.min(100, Math.round((acceptedThisMonth / limit) * 100)),
  };
}
