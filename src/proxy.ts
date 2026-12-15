import type { NextRequest } from "next/server";
import { redirectWithCookies, updateSession } from "@/lib/supabase/proxy";

// Optimistic checks only. Every protected page and action re-checks the user
// server-side (requireUser), and the database enforces access with RLS.
const PROTECTED_PREFIXES = ["/app", "/w", "/onboarding", "/reset-password"];
const GUEST_ONLY_PREFIXES = ["/login", "/signup", "/forgot-password"];

const matches = (path: string, prefixes: string[]) =>
  prefixes.some((p) => path === p || path.startsWith(`${p}/`));

export async function proxy(request: NextRequest) {
  const { response, user } = await updateSession(request);
  const { pathname, search } = request.nextUrl;

  if (!user && matches(pathname, PROTECTED_PREFIXES)) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", `${pathname}${search}`);
    return redirectWithCookies(url, response);
  }

  if (user && matches(pathname, GUEST_ONLY_PREFIXES)) {
    return redirectWithCookies(new URL("/app", request.url), response);
  }

  return response;
}

export const config = {
  matcher: [
    // Skip static assets, images, the Stripe webhook (needs the raw, untouched request) and
    // the cron route (no user session; authenticated by CRON_SECRET).
    "/((?!_next/static|_next/image|favicon.ico|api/stripe/webhook|api/cron|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
