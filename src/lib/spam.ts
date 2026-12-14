import { createHash } from "node:crypto";

export { HONEYPOT_FIELD } from "./honeypot";

/** Per IP: a few reviews per business, and a cap across all businesses. */
export const RATE_LIMITS = {
  perBusiness: { max: 3, windowMinutes: 10 },
  global: { max: 10, windowMinutes: 60 },
} as const;

export function isRateLimited(recent: { perBusiness: number; global: number }) {
  return recent.perBusiness >= RATE_LIMITS.perBusiness.max || recent.global >= RATE_LIMITS.global.max;
}

/**
 * Client IP from proxy headers. On Vercel, x-forwarded-for is set by the platform
 * (first entry is the client). Falls back to a constant so rate limiting still groups
 * header-less requests together rather than letting them through unlimited.
 */
export function clientIp(headers: Headers) {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}

/** Salted so the stored hash can't be reversed by hashing every IPv4 address. */
export function hashIp(ip: string, salt: string) {
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}
