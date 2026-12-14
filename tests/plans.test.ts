import { describe, expect, it } from "vitest";
import { planForStatus } from "@/lib/billing";
import { canAddBusiness, PLAN_LIMITS, reviewUsage, shouldLockReview, startOfUtcMonth } from "@/lib/plans";

describe("PLAN_LIMITS", () => {
  it("matches the published plans", () => {
    expect(PLAN_LIMITS.free).toEqual({ businesses: 1, reviewsPerMonth: 50 });
    expect(PLAN_LIMITS.pro.businesses).toBe(Number.POSITIVE_INFINITY);
    expect(PLAN_LIMITS.pro.reviewsPerMonth).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("canAddBusiness", () => {
  it("lets a Free workspace create its first business only", () => {
    expect(canAddBusiness("free", 0)).toBe(true);
    expect(canAddBusiness("free", 1)).toBe(false);
    expect(canAddBusiness("free", 5)).toBe(false); // e.g. left over after a downgrade
  });

  it("never limits Pro", () => {
    expect(canAddBusiness("pro", 0)).toBe(true);
    expect(canAddBusiness("pro", 1_000)).toBe(true);
  });
});

describe("shouldLockReview", () => {
  it("accepts reviews up to the Free monthly limit, then locks", () => {
    expect(shouldLockReview("free", 0)).toBe(false);
    expect(shouldLockReview("free", 49)).toBe(false); // the 50th review is accepted
    expect(shouldLockReview("free", 50)).toBe(true); // the 51st is locked
    expect(shouldLockReview("free", 120)).toBe(true);
  });

  it("never locks on Pro", () => {
    expect(shouldLockReview("pro", 50)).toBe(false);
    expect(shouldLockReview("pro", 1_000_000)).toBe(false);
  });
});

describe("startOfUtcMonth", () => {
  it("returns midnight UTC on the 1st", () => {
    expect(startOfUtcMonth(new Date("2026-12-14T15:30:00Z")).toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });

  it("uses the UTC month, not the local one, at month boundaries", () => {
    // 23:30 on Nov 30 in New York is already Dec 1 in UTC.
    expect(startOfUtcMonth(new Date("2026-11-30T23:30:00-05:00")).toISOString()).toBe("2026-12-01T00:00:00.000Z");
    // 00:30 on Jan 1 in Lagos (UTC+1) is still Dec 31 in UTC.
    expect(startOfUtcMonth(new Date("2027-01-01T00:30:00+01:00")).toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });

  it("handles the year rollover", () => {
    expect(startOfUtcMonth(new Date("2027-01-01T00:00:00Z")).toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});

describe("reviewUsage", () => {
  it("reports Free usage against the limit", () => {
    expect(reviewUsage("free", 0)).toEqual({ used: 0, limit: 50, remaining: 50, percent: 0 });
    expect(reviewUsage("free", 25)).toEqual({ used: 25, limit: 50, remaining: 25, percent: 50 });
    expect(reviewUsage("free", 50)).toEqual({ used: 50, limit: 50, remaining: 0, percent: 100 });
  });

  it("clamps when over the limit", () => {
    expect(reviewUsage("free", 70)).toEqual({ used: 70, limit: 50, remaining: 0, percent: 100 });
  });

  it("reports Pro as unlimited", () => {
    expect(reviewUsage("pro", 999)).toEqual({ used: 999, limit: null, remaining: null, percent: 0 });
  });
});

describe("planForStatus", () => {
  it.each(["active", "trialing", "past_due"])("%s keeps Pro", (status) => {
    expect(planForStatus(status)).toBe("pro");
  });

  it.each(["canceled", "unpaid", "incomplete", "incomplete_expired", "paused", "something_new"])(
    "%s is Free",
    (status) => {
      expect(planForStatus(status)).toBe("free");
    },
  );
});
