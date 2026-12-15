import "server-only";
import { randomBytes } from "node:crypto";
import { eq, inArray, or } from "drizzle-orm";
import { adminDb } from "@/db/client";
import { businesses, invitations, profiles, reviewNotes, reviews, workspaceMembers, workspaces } from "@/db/schema";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  buildDemoReviews,
  DEMO_BUSINESSES,
  DEMO_EMAIL,
  DEMO_OWNER_NAME,
  DEMO_TEAMMATE_EMAIL,
  DEMO_TEAMMATE_NAME,
  DEMO_WORKSPACE,
} from "./data";

/**
 * Rebuilds the demo account from scratch. Used by `npm run db:seed-demo` and the nightly
 * Vercel cron (/api/cron/reset-demo). Idempotent: run it as often as you like.
 *
 * Demo visitors are signed in as the owner, so anything they change (statuses, notes,
 * deleted businesses, renamed workspace, reviews left on the public demo pages) is wiped.
 */
export async function resetDemo(now = new Date()) {
  const ownerId = await ensureAuthUser(DEMO_EMAIL, DEMO_OWNER_NAME);
  const teammateId = await ensureAuthUser(DEMO_TEAMMATE_EMAIL, DEMO_TEAMMATE_NAME);
  const demoUsers = [ownerId, teammateId];
  const data = buildDemoReviews(now);

  return adminDb.transaction(async (tx) => {
    // Clear everything the demo users own or touched. Workspace deletes cascade to
    // members, invitations, businesses, reviews and notes.
    await tx
      .delete(workspaces)
      .where(or(eq(workspaces.isDemo, true), inArray(workspaces.ownerId, demoUsers)));
    await tx.delete(workspaceMembers).where(inArray(workspaceMembers.userId, demoUsers));
    await tx.delete(invitations).where(inArray(invitations.invitedBy, demoUsers));
    await tx.delete(reviewNotes).where(inArray(reviewNotes.authorId, demoUsers));

    // Restore names in case a visitor changed them through the Supabase API.
    await tx.update(profiles).set({ fullName: DEMO_OWNER_NAME }).where(eq(profiles.id, ownerId));
    await tx.update(profiles).set({ fullName: DEMO_TEAMMATE_NAME }).where(eq(profiles.id, teammateId));

    // A real user might own the "demo" slug; fall back to a suffixed one rather than fail.
    const [taken] = await tx
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.slug, DEMO_WORKSPACE.slug))
      .limit(1);
    const slug = taken ? `${DEMO_WORKSPACE.slug}-${randomBytes(2).toString("hex")}` : DEMO_WORKSPACE.slug;

    // Pro, so nothing is locked behind the quota. Billing is disabled for demo workspaces.
    const [ws] = await tx
      .insert(workspaces)
      .values({ name: DEMO_WORKSPACE.name, slug, ownerId, plan: "pro", isDemo: true })
      .returning({ id: workspaces.id });

    await tx.insert(workspaceMembers).values([
      { workspaceId: ws.id, userId: ownerId, role: "owner" },
      { workspaceId: ws.id, userId: teammateId, role: "member" },
    ]);

    const bizRows = await tx
      .insert(businesses)
      .values(
        DEMO_BUSINESSES.map((b, i) => ({
          workspaceId: ws.id,
          name: b.name,
          slug: b.slug,
          createdAt: new Date(now.getTime() - (120 - i * 10) * 86_400_000),
        })),
      )
      .returning({ id: businesses.id, slug: businesses.slug });
    const bizId = Object.fromEntries(
      DEMO_BUSINESSES.map((b) => [b.key, bizRows.find((r) => r.slug === b.slug)!.id]),
    );

    const reviewRows = await tx
      .insert(reviews)
      .values(
        data.map((r) => ({
          workspaceId: ws.id,
          businessId: bizId[r.businessKey],
          rating: r.rating,
          comment: r.comment,
          customerName: r.customerName,
          customerEmail: r.customerEmail,
          status: r.status,
          locked: false,
          createdAt: r.createdAt,
        })),
      )
      .returning({ id: reviews.id });

    const notes = data.flatMap((r, i) =>
      r.notes.map((n) => ({
        workspaceId: ws.id,
        reviewId: reviewRows[i].id,
        authorId: n.author === "owner" ? ownerId : teammateId,
        body: n.body,
        createdAt: n.createdAt,
      })),
    );
    if (notes.length) await tx.insert(reviewNotes).values(notes);

    return { workspace: slug, businesses: bizRows.length, reviews: reviewRows.length, notes: notes.length };
  });
}

/**
 * Creates the auth user if missing (confirmed, no email sent). Nobody signs in with a
 * password: the demo button uses a server-generated magic link. The random password is
 * rotated on every reset so a password a visitor set through the Supabase API never sticks.
 */
async function ensureAuthUser(email: string, fullName: string) {
  const admin = createAdminClient();
  const password = randomBytes(24).toString("base64url");

  const [existing] = await adminDb
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.email, email))
    .limit(1);

  if (existing) {
    const { error } = await admin.auth.admin.updateUserById(existing.id, {
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (error) throw error;
    return existing.id;
  }

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error) throw error;
  return data.user.id;
}
