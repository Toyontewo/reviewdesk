import "server-only";
import { Resend } from "resend";
import { z } from "zod";

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  /** Resend tags: show up in the dashboard and webhooks, handy for filtering. */
  tag: string;
  /** Same key within 24h = Resend sends once. Protects against retries double-sending. */
  idempotencyKey?: string;
};

export type SendResult = { ok: true; id: string | null } | { ok: false; error: string };

const emailEnvSchema = z.object({
  RESEND_API_KEY: z.string().startsWith("re_").optional(),
  // Must be on a domain verified in Resend. onboarding@resend.dev works without a domain,
  // but Resend then only delivers to the address that owns the Resend account.
  EMAIL_FROM: z.string().min(3).default("ReviewDesk <onboarding@resend.dev>"),
});

let client: Resend | null | undefined;

function config() {
  const env = emailEnvSchema.parse({
    RESEND_API_KEY: process.env.RESEND_API_KEY || undefined,
    EMAIL_FROM: process.env.EMAIL_FROM || undefined,
  });
  if (client === undefined) client = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;
  return { client, from: env.EMAIL_FROM };
}

/**
 * Sends one email. Never throws: email is a side effect, and a provider outage must not fail
 * the action that triggered it (a review submission, an invite). Callers decide what to tell
 * the user from the result.
 *
 * Without RESEND_API_KEY: in development the email is printed to the server log so the flows
 * can be tried locally; in production it's an error (logged, returned).
 */
export async function sendEmail(message: EmailMessage): Promise<SendResult> {
  let cfg: ReturnType<typeof config>;
  try {
    cfg = config();
  } catch (e) {
    console.error("[email] invalid email config", e);
    return { ok: false, error: "Email is misconfigured." };
  }

  if (!cfg.client) {
    if (process.env.NODE_ENV !== "production") {
      console.info(`[email:dev] to=${message.to} subject="${message.subject}"\n${message.text}`);
      return { ok: true, id: null };
    }
    console.error("[email] RESEND_API_KEY is not set; email not sent:", message.tag);
    return { ok: false, error: "Email is not configured." };
  }

  try {
    const { data, error } = await cfg.client.emails.send(
      {
        from: cfg.from,
        to: message.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        replyTo: message.replyTo,
        tags: [{ name: "type", value: message.tag }],
      },
      message.idempotencyKey ? { idempotencyKey: message.idempotencyKey } : undefined,
    );
    if (error) {
      console.error(`[email] ${message.tag} failed: ${error.name}: ${error.message}`);
      return { ok: false, error: error.message };
    }
    return { ok: true, id: data.id };
  } catch (e) {
    console.error(`[email] ${message.tag} failed`, e);
    return { ok: false, error: "Could not reach the email provider." };
  }
}
