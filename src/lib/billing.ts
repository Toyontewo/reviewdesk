import type { Plan } from "./plans";

/**
 * Pure billing rules (no I/O), shared by the webhook handler and the UI, and unit-tested.
 *
 * Which Stripe subscription statuses grant Pro:
 * - active, trialing: paid up.
 * - past_due: a renewal payment failed and Stripe is retrying (Smart Retries). We keep Pro
 *   during the retry window instead of cutting the customer off on the first failed charge;
 *   when retries run out Stripe moves the subscription to unpaid or canceled.
 * Everything else (incomplete, incomplete_expired, unpaid, canceled, paused) is Free.
 */
const PRO_STATUSES = new Set(["active", "trialing", "past_due"]);

export function planForStatus(status: string): Plan {
  return PRO_STATUSES.has(status) ? "pro" : "free";
}

/** Stripe timestamps are unix seconds. */
export function fromUnix(seconds: number | null | undefined): Date | null {
  return seconds ? new Date(seconds * 1000) : null;
}
