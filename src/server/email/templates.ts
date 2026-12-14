/*
 * Email templates as plain functions returning { subject, html, text }. No templating
 * dependency: three short emails don't need one. Every interpolated value goes through
 * escapeHtml, since review comments and names are written by the public.
 * Always ship a text part too: better deliverability, and some clients show only text.
 */

export function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

type Rendered = { subject: string; html: string; text: string };

function layout({ preheader, body, cta }: { preheader: string; body: string; cta?: { label: string; url: string } }) {
  const button = cta
    ? `<p style="margin:28px 0 8px"><a href="${escapeHtml(cta.url)}" style="background:#18181b;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;display:inline-block">${escapeHtml(cta.label)}</a></p>`
    : "";
  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b">
    <span style="display:none;max-height:0;overflow:hidden">${escapeHtml(preheader)}</span>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px">
      <tr><td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;padding:32px">
          <tr><td style="font-size:15px;line-height:1.6">
            <p style="margin:0 0 24px;font-weight:700;font-size:16px">ReviewDesk</p>
            ${body}
            ${button}
          </td></tr>
        </table>
        <p style="font-size:12px;color:#71717a;margin:16px 0 0">You're receiving this because of your ReviewDesk workspace.</p>
      </td></tr>
    </table>
  </body>
</html>`;
}

const stars = (rating: number) => "★".repeat(rating) + "☆".repeat(5 - rating);

export function newReviewEmail(p: {
  businessName: string;
  rating: number;
  comment: string | null;
  customerName: string | null;
  customerEmail: string | null;
  dashboardUrl: string;
}): Rendered {
  const from = p.customerName ?? "A customer";
  const quote = p.comment
    ? `<blockquote style="margin:16px 0;padding:12px 16px;background:#f4f4f5;border-radius:8px;white-space:pre-wrap">${escapeHtml(p.comment)}</blockquote>`
    : `<p style="color:#71717a;font-style:italic">No comment, rating only.</p>`;
  const replyHint = p.customerEmail
    ? `<p style="color:#71717a;font-size:13px">Reply to this email to answer ${escapeHtml(from)} directly.</p>`
    : "";

  return {
    // Customer-written text never goes in the subject (phishing / spoofing vector).
    subject: `New ${p.rating}★ review for ${p.businessName}`,
    html: layout({
      preheader: `${from} left a ${p.rating}-star review.`,
      body: `<p style="margin:0 0 8px"><strong>${escapeHtml(from)}</strong> reviewed <strong>${escapeHtml(p.businessName)}</strong></p>
             <p style="margin:0;font-size:20px;color:#f59e0b;letter-spacing:2px" aria-label="${p.rating} out of 5 stars">${stars(p.rating)}</p>
             ${quote}${replyHint}`,
      cta: { label: "Open in ReviewDesk", url: p.dashboardUrl },
    }),
    text: [
      `${from} reviewed ${p.businessName}: ${p.rating}/5`,
      "",
      p.comment ?? "(No comment, rating only.)",
      "",
      p.customerEmail ? `Reply to this email to answer ${from} directly.` : null,
      `Open in ReviewDesk: ${p.dashboardUrl}`,
    ]
      .filter((l) => l !== null)
      .join("\n"),
  };
}

export function quotaReachedEmail(p: { workspaceName: string; limit: number; billingUrl: string }): Rendered {
  return {
    subject: `You've reached ${p.limit} reviews this month`,
    html: layout({
      preheader: "New reviews are being saved, but you can't read them until you upgrade.",
      body: `<p style="margin:0 0 12px"><strong>${escapeHtml(p.workspaceName)}</strong> has reached the Free plan's ${p.limit} reviews for this month.</p>
             <p style="margin:0">Customers can still leave reviews and none are lost: new ones are saved and unlock as soon as you upgrade to Pro. Otherwise they become readable again from the 1st.</p>`,
      cta: { label: "Upgrade to Pro", url: p.billingUrl },
    }),
    text: `${p.workspaceName} has reached the Free plan's ${p.limit} reviews for this month.\n\nNew reviews are saved and unlock as soon as you upgrade to Pro.\n\nUpgrade: ${p.billingUrl}`,
  };
}

export function inviteEmail(p: { workspaceName: string; inviterName: string; inviteUrl: string; expiresInDays: number }): Rendered {
  return {
    subject: `${p.inviterName} invited you to ${p.workspaceName} on ReviewDesk`,
    html: layout({
      preheader: `Join ${p.workspaceName} to see and answer its customer reviews.`,
      body: `<p style="margin:0 0 12px"><strong>${escapeHtml(p.inviterName)}</strong> invited you to join <strong>${escapeHtml(p.workspaceName)}</strong> on ReviewDesk, where the team reads and answers customer reviews.</p>
             <p style="margin:0;color:#71717a;font-size:13px">The link works once and expires in ${p.expiresInDays} days. If you weren't expecting this, you can ignore it.</p>`,
      cta: { label: "Accept invite", url: p.inviteUrl },
    }),
    text: `${p.inviterName} invited you to join ${p.workspaceName} on ReviewDesk.\n\nAccept: ${p.inviteUrl}\n\nThe link works once and expires in ${p.expiresInDays} days. If you weren't expecting this, ignore this email.`,
  };
}
