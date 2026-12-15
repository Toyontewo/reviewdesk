import { describe, expect, it } from "vitest";
import {
  buildDemoReviews,
  DEMO_BUSINESSES,
  DEMO_DAYS,
  DEMO_EMAIL,
  DEMO_TEAMMATE_EMAIL,
  isDemoEmail,
} from "@/server/demo/data";

const NOW = new Date("2026-12-15T03:00:00Z");
const DAY = 86_400_000;

describe("buildDemoReviews", () => {
  const reviews = buildDemoReviews(NOW);

  it("is deterministic for the same date", () => {
    expect(buildDemoReviews(NOW)).toEqual(reviews);
  });

  it("creates the configured reviews per business, plus 2 open complaints and 1 spam review", () => {
    const total = DEMO_BUSINESSES.reduce((n, b) => n + b.count, 0);
    expect(reviews).toHaveLength(total + 3);
    const extra = { coffee: 1, bistro: 1, bikes: 1 } as const;
    for (const b of DEMO_BUSINESSES) {
      const count = reviews.filter((r) => r.businessKey === b.key).length;
      expect(count).toBe(b.count + extra[b.key]);
    }
  });

  it("only produces values the database accepts", () => {
    for (const r of reviews) {
      expect([1, 2, 3, 4, 5]).toContain(r.rating);
      expect(["new", "replied", "flagged"]).toContain(r.status);
      expect(r.comment === null || r.comment.length <= 2000).toBe(true);
      for (const n of r.notes) expect(n.body.length).toBeGreaterThan(0);
    }
  });

  it("keeps every review and note inside the window and never in the future", () => {
    for (const r of reviews) {
      expect(r.createdAt.getTime()).toBeLessThanOrEqual(NOW.getTime());
      expect(r.createdAt.getTime()).toBeGreaterThan(NOW.getTime() - (DEMO_DAYS + 1) * DAY);
      for (const n of r.notes) {
        expect(n.createdAt.getTime()).toBeGreaterThanOrEqual(r.createdAt.getTime());
        expect(n.createdAt.getTime()).toBeLessThanOrEqual(NOW.getTime());
      }
    }
  });

  it("looks like a live inbox: recent reviews, open items, a spread of ratings", () => {
    const lastWeek = reviews.filter((r) => r.createdAt.getTime() > NOW.getTime() - 7 * DAY);
    expect(lastWeek.length).toBeGreaterThanOrEqual(5);
    expect(reviews.some((r) => r.status === "new" && r.rating <= 2)).toBe(true);
    expect(reviews.some((r) => r.status === "flagged")).toBe(true);
    expect(new Set(reviews.map((r) => r.rating)).size).toBe(5);
    expect(reviews.some((r) => r.notes.length > 0)).toBe(true);
  });

  it("only uses example.com addresses for customers", () => {
    for (const r of reviews) if (r.customerEmail) expect(r.customerEmail).toMatch(/@example\.com$/);
  });
});

describe("isDemoEmail", () => {
  it("matches both demo accounts, case- and whitespace-insensitively", () => {
    expect(isDemoEmail(DEMO_EMAIL)).toBe(true);
    expect(isDemoEmail(` ${DEMO_TEAMMATE_EMAIL.toUpperCase()} `)).toBe(true);
  });

  it("does not match other addresses or empty values", () => {
    expect(isDemoEmail("demo@reviewdesk.app.evil.com")).toBe(false);
    expect(isDemoEmail("someone@example.com")).toBe(false);
    expect(isDemoEmail(null)).toBe(false);
    expect(isDemoEmail(undefined)).toBe(false);
  });
});
