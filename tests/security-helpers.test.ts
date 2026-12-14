import { describe, expect, it } from "vitest";
import { clientIp, hashIp, isRateLimited, RATE_LIMITS } from "@/lib/spam";
import { safeNext } from "@/lib/validation/auth";
import { escapeHtml, inviteEmail, newReviewEmail } from "@/server/email/templates";

describe("email templates", () => {
  const hostile = {
    businessName: "Corner <b>Bakery</b>",
    rating: 4,
    comment: `Great <script>alert(1)</script> & "fresh" bread`,
    customerName: `<img src=x onerror=alert(1)>`,
    customerEmail: "ada@example.com",
    dashboardUrl: "https://app.example.com/w/acme/reviews",
  };

  it("escapes every HTML-special character", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });

  it("never puts customer-written markup into the HTML", () => {
    const { html } = newReviewEmail(hostile);
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>Bakery");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;fresh&quot;");
  });

  it("keeps customer-written text out of the subject", () => {
    const { subject } = newReviewEmail(hostile);
    expect(subject).toBe("New 4★ review for Corner <b>Bakery</b>");
    expect(subject).not.toContain("alert");
  });

  it("includes a plain-text part with the comment and link", () => {
    const { text } = newReviewEmail(hostile);
    expect(text).toContain(hostile.comment);
    expect(text).toContain(hostile.dashboardUrl);
    expect(text).toContain("Reply to this email");
  });

  it("handles a rating-only review with no contact details", () => {
    const email = newReviewEmail({ ...hostile, comment: null, customerName: null, customerEmail: null });
    expect(email.html).toContain("No comment, rating only.");
    expect(email.text).not.toContain("Reply to this email");
    expect(email.text.startsWith("A customer reviewed")).toBe(true);
  });

  it("puts the invite link in the button and the text part", () => {
    const url = "https://app.example.com/invite/abc123";
    const email = inviteEmail({ workspaceName: "Acme", inviterName: "Toyo", inviteUrl: url, expiresInDays: 7 });
    expect(email.html).toContain(`href="${url}"`);
    expect(email.text).toContain(url);
    expect(email.text).toContain("7 days");
  });
});

describe("rate limiting", () => {
  it("allows requests under both limits", () => {
    expect(isRateLimited({ perBusiness: 0, global: 0 })).toBe(false);
    expect(isRateLimited({ perBusiness: RATE_LIMITS.perBusiness.max - 1, global: RATE_LIMITS.global.max - 1 })).toBe(
      false,
    );
  });

  it("blocks at either limit", () => {
    expect(isRateLimited({ perBusiness: RATE_LIMITS.perBusiness.max, global: 0 })).toBe(true);
    expect(isRateLimited({ perBusiness: 0, global: RATE_LIMITS.global.max })).toBe(true);
  });
});

describe("clientIp", () => {
  it("takes the first x-forwarded-for entry", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
  });

  it("falls back to x-real-ip, then a shared bucket", () => {
    expect(clientIp(new Headers({ "x-real-ip": " 198.51.100.2 " }))).toBe("198.51.100.2");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});

describe("hashIp", () => {
  it("is stable for the same salt and different across salts", () => {
    expect(hashIp("203.0.113.7", "salt-a")).toBe(hashIp("203.0.113.7", "salt-a"));
    expect(hashIp("203.0.113.7", "salt-a")).not.toBe(hashIp("203.0.113.7", "salt-b"));
    expect(hashIp("203.0.113.7", "salt-a")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("safeNext (post-login redirect)", () => {
  it.each(["/app", "/w/acme/reviews?status=new", "/reset-password"])("allows same-site path %s", (path) => {
    expect(safeNext(path)).toBe(path);
  });

  it.each(["https://evil.com", "//evil.com", "/\\evil.com", "javascript:alert(1)", "", undefined, 42])(
    "rejects %s",
    (value) => {
      expect(safeNext(value)).toBe("/app");
    },
  );

  it("uses the given fallback", () => {
    expect(safeNext("//evil.com", "/reset-password")).toBe("/reset-password");
  });
});
