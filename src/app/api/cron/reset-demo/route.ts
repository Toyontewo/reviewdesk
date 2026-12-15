import { timingSafeEqual } from "node:crypto";
import { resetDemo } from "@/server/demo/reset";

/**
 * Nightly demo reset, called by Vercel Cron (schedule in vercel.json). Vercel sends
 * `Authorization: Bearer $CRON_SECRET` when CRON_SECRET is set on the project, so anyone
 * else hitting this URL gets a 401.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("[cron reset-demo] CRON_SECRET is not set");
    return Response.json({ error: "not configured" }, { status: 500 });
  }

  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const result = await resetDemo();
    console.log("[cron reset-demo]", JSON.stringify(result));
    return Response.json({ ok: true, ...result });
  } catch (e) {
    console.error("[cron reset-demo] failed", e);
    return Response.json({ error: "reset failed" }, { status: 500 });
  }
}
