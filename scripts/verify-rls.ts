/**
 * Proves tenant isolation against the real database (RLS + column grants + SQL functions).
 *
 *   npm run db:verify-rls
 *
 * Creates three throwaway confirmed users (no emails sent), runs each scenario as that user
 * exactly the way the app does (verified-claims GUC + `authenticated` role inside a
 * transaction), asserts the result, then deletes everything it created.
 */
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const { DATABASE_URL, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
if (!DATABASE_URL || !NEXT_PUBLIC_SUPABASE_URL || !SUPABASE_SECRET_KEY) {
  console.error("Needs DATABASE_URL, NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local");
  process.exit(1);
}

const sql = postgres(DATABASE_URL, {
  prepare: false,
  max: 1,
  onnotice: () => {},
  // Fail fast instead of hanging if a check ever blocks.
  connection: { statement_timeout: 15_000 },
});
const admin = createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type User = { id: string; email: string };
type Tx = postgres.TransactionSql;

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || detail === undefined ? "" : `  -> ${JSON.stringify(detail)}`}`);
  if (!ok) failures++;
}

/** Run `fn` as `user` with RLS enforced, same as src/db/rls.ts. */
async function as<T>(user: User | "anon", fn: (tx: Tx) => Promise<T>): Promise<T> {
  return sql.begin(async (tx) => {
    if (user === "anon") {
      await tx`select set_config('role', 'anon', true)`;
    } else {
      const claims = JSON.stringify({ sub: user.id, email: user.email, role: "authenticated" });
      await tx`select set_config('request.jwt.claims', ${claims}, true), set_config('role', 'authenticated', true)`;
    }
    return fn(tx);
  }) as Promise<T>;
}

/** Expect the statement to fail; returns the Postgres error code/message. */
async function rejects(user: User | "anon", fn: (tx: Tx) => Promise<unknown>) {
  try {
    await as(user, fn);
    return null;
  } catch (e) {
    const err = e as { code?: string; message?: string };
    return { code: err.code, message: err.message };
  }
}

const hash = (t: string) => createHash("sha256").update(t).digest("hex");

async function createUser(label: string): Promise<User> {
  const email = `rls-test-${label}-${randomBytes(4).toString("hex")}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: randomBytes(24).toString("base64url"),
    email_confirm: true,
    user_metadata: { full_name: `RLS ${label}` },
  });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  return { id: data.user.id, email };
}

async function main() {
  const users: User[] = [];
  const workspaceIds: string[] = [];

  try {
    const [a, b, c] = await Promise.all([createUser("a"), createUser("b"), createUser("c")]);
    users.push(a, b, c);

    // --- setup -------------------------------------------------------------------------
    const [profileCount] = await sql`select count(*)::int as n from profiles where id in ${sql([a.id, b.id, c.id])}`;
    check("trigger created a profile for each new auth user", profileCount.n === 3, profileCount);

    const slugA = (await as(a, (tx) => tx`select private.create_workspace('Alpha Co', 'alpha-co') as slug`))[0].slug;
    const slugB = (await as(b, (tx) => tx`select private.create_workspace('Bravo Co', 'bravo-co') as slug`))[0].slug;
    const [wa] = await sql`select id from workspaces where slug = ${slugA}`;
    const [wb] = await sql`select id from workspaces where slug = ${slugB}`;
    workspaceIds.push(wa.id, wb.id);
    check("create_workspace makes the caller owner", (await sql`select role from workspace_members where workspace_id = ${wa.id} and user_id = ${a.id}`)[0]?.role === "owner");

    // --- read isolation ----------------------------------------------------------------
    const aSees = await as(a, (tx) => tx`select slug from workspaces where id in ${tx([wa.id, wb.id])}`);
    check("A sees only their own workspace", aSees.length === 1 && aSees[0].slug === slugA, aSees);

    const aMembersOfB = await as(a, (tx) => tx`select 1 from workspace_members where workspace_id = ${wb.id}`);
    check("A can't list B's members", aMembersOfB.length === 0, aMembersOfB);

    const aProfileOfB = await as(a, (tx) => tx`select 1 from profiles where id = ${b.id}`);
    check("A can't read B's profile (no shared workspace)", aProfileOfB.length === 0);

    // --- write isolation ---------------------------------------------------------------
    const renameB = await as(a, (tx) => tx`update workspaces set name = 'pwned' where id = ${wb.id} returning id`);
    check("A can't rename B's workspace (0 rows)", renameB.length === 0);

    const selfUpgrade = await rejects(a, (tx) => tx`update workspaces set plan = 'pro' where id = ${wa.id}`);
    check("owner can't self-upgrade plan (column grant)", selfUpgrade?.code === "42501", selfUpgrade);

    const renameOwn = await as(a, (tx) => tx`update workspaces set name = 'Alpha Inc' where id = ${wa.id} returning name`);
    check("owner can rename own workspace", renameOwn[0]?.name === "Alpha Inc", renameOwn);

    const directInsert = await rejects(a, (tx) => tx`insert into workspaces (name, slug, owner_id) values ('x', ${"x-" + a.id.slice(0, 6)}, ${a.id})`);
    check("direct workspace insert is denied (must use create_workspace)", directInsert?.code === "42501", directInsert);

    const truncate = await rejects(a, (tx) => tx`truncate workspaces`);
    check("TRUNCATE is denied (it would bypass RLS)", truncate?.code === "42501", truncate);

    const anonRead = await rejects("anon", (tx) => tx`select * from workspaces`);
    check("anon role can't read workspaces", anonRead?.code === "42501", anonRead);

    // --- invites -----------------------------------------------------------------------
    const token = randomBytes(32).toString("base64url");
    const invite = (tx: Tx, ws: string, email: string, by: string, tokenHash: string) =>
      tx`insert into invitations (workspace_id, email, token_hash, invited_by, expires_at)
         values (${ws}, ${email}, ${tokenHash}, ${by}, now() + interval '7 days')`;

    const bInvitesIntoA = await rejects(b, (tx) => invite(tx, wa.id, "x@example.com", b.id, hash("b")));
    check("non-member can't create invites in A", bInvitesIntoA?.code === "42501", bInvitesIntoA);

    const aInvitesC = await rejects(a, (tx) => invite(tx, wa.id, c.email, a.id, hash(token)));
    check("owner A can invite C", aInvitesC === null, aInvitesC);

    const bSeesInvites = await as(b, (tx) => tx`select 1 from invitations where workspace_id = ${wa.id}`);
    check("B can't see A's invites", bSeesInvites.length === 0);

    const bSteals = await rejects(b, (tx) => tx`select private.accept_invitation(${hash(token)})`);
    check("B can't accept an invite sent to C", bSteals?.message === "invite_email_mismatch", bSteals);

    const cAccepts = await as(c, (tx) => tx`select private.accept_invitation(${hash(token)}) as slug`);
    check("C accepts the invite", cAccepts[0]?.slug === slugA, cAccepts);

    const reuse = await rejects(c, (tx) => tx`select private.accept_invitation(${hash(token)})`);
    check("invite can't be reused", reuse?.message === "invite_invalid", reuse);

    // --- member (non-owner) permissions -------------------------------------------------
    const cSeesA = await as(c, (tx) => tx`select slug from workspaces where id = ${wa.id}`);
    check("member C now sees workspace A", cSeesA.length === 1);

    const cProfileOfA = await as(c, (tx) => tx`select 1 from profiles where id = ${a.id}`);
    check("teammates can read each other's profile", cProfileOfA.length === 1);

    const cInvites = await rejects(c, (tx) => invite(tx, wa.id, "y@example.com", c.id, hash("c")));
    check("member can't create invites", cInvites?.code === "42501", cInvites);

    const cRemovesA = await as(c, (tx) => tx`delete from workspace_members where workspace_id = ${wa.id} and user_id = ${a.id} returning 1`);
    check("member can't remove the owner", cRemovesA.length === 0);

    const cRename = await as(c, (tx) => tx`update workspaces set name = 'mine' where id = ${wa.id} returning 1`);
    check("member can't rename the workspace", cRename.length === 0);

    const aRemovesC = await as(a, (tx) => tx`delete from workspace_members where workspace_id = ${wa.id} and user_id = ${c.id} returning 1`);
    check("owner can remove a member", aRemovesC.length === 1);

    const cAfter = await as(c, (tx) => tx`select 1 from workspaces where id = ${wa.id}`);
    check("removed member loses access immediately", cAfter.length === 0);

    // --- demo workspaces ---------------------------------------------------------------
    await sql`update workspaces set is_demo = true where id = ${wa.id}`;
    const demoInvite = await rejects(a, (tx) => invite(tx, wa.id, "z@example.com", a.id, hash("demo")));
    check("demo workspace blocks invites", demoInvite?.code === "42501", demoInvite);
    await sql`update workspaces set is_demo = false where id = ${wa.id}`;

    // --- businesses + plan limit ----------------------------------------------------------
    const addBiz = (tx: Tx, ws: string, name: string) =>
      tx`insert into businesses (workspace_id, name, slug)
         values (${ws}, ${name}, ${`${name.toLowerCase()}-${randomBytes(3).toString("hex")}`}) returning id`;

    const [bizA] = await as(a, (tx) => addBiz(tx, wa.id, "Alpha"));
    check("member can add a business to own workspace", Boolean(bizA?.id));

    const secondFree = await rejects(a, (tx) => addBiz(tx, wa.id, "Alpha2"));
    check("Free plan blocks a 2nd business (DB trigger)", secondFree?.message === "business_limit", secondFree);

    const bIntoA = await rejects(b, (tx) => addBiz(tx, wa.id, "Intruder"));
    check("can't add a business to someone else's workspace", bIntoA?.code === "42501", bIntoA);

    await sql`update workspaces set plan = 'pro' where id = ${wb.id}`;
    const [bizB] = await as(b, (tx) => addBiz(tx, wb.id, "Bravo"));
    const [bizB2] = await as(b, (tx) => addBiz(tx, wb.id, "Bravo2"));
    check("Pro plan allows multiple businesses", Boolean(bizB?.id && bizB2?.id));

    const reslug = await rejects(a, (tx) => tx`update businesses set slug = 'hijack' where id = ${bizA.id}`);
    check("business slug can't be changed (column grant)", reslug?.code === "42501", reslug);

    const aSeesBBiz = await as(a, (tx) => tx`select 1 from businesses where id = ${bizB.id}`);
    check("A can't see B's businesses", aSeesBBiz.length === 0);

    // --- reviews ---------------------------------------------------------------------------
    const [rOpen] = await sql`insert into reviews (workspace_id, business_id, rating, comment)
      values (${wa.id}, ${bizA.id}, 5, 'great') returning id`;
    const [rLocked] = await sql`insert into reviews (workspace_id, business_id, rating, comment, locked)
      values (${wa.id}, ${bizA.id}, 1, 'secret over-quota text', true) returning id`;
    const [rB] = await sql`insert into reviews (workspace_id, business_id, rating) values (${wb.id}, ${bizB.id}, 3) returning id`;

    const aReviews = await as(a, (tx) => tx`select comment from reviews`);
    check("A sees only own, unlocked reviews", aReviews.length === 1 && aReviews[0].comment === "great", aReviews);

    const lockedCount = await as(a, (tx) => tx`select private.locked_review_count(${wa.id}) as n`);
    check("locked reviews are counted but unreadable", lockedCount[0]?.n === 1, lockedCount);

    const peekB = await as(a, (tx) => tx`select private.locked_review_count(${wb.id}) as n`);
    check("can't count another workspace's locked reviews", peekB[0]?.n === 0, peekB);

    const triage = await as(a, (tx) => tx`update reviews set status = 'flagged' where id = ${rOpen.id} returning status`);
    check("member can change review status", triage[0]?.status === "flagged", triage);

    const editRating = await rejects(a, (tx) => tx`update reviews set rating = 5 where id = ${rOpen.id}`);
    check("review rating/comment can't be edited (column grant)", editRating?.code === "42501", editRating);

    const triageB = await as(a, (tx) => tx`update reviews set status = 'flagged' where id = ${rB.id} returning 1`);
    check("can't change another workspace's review", triageB.length === 0);

    const fakeReview = await rejects(a, (tx) => tx`insert into reviews (workspace_id, business_id, rating) values (${wa.id}, ${bizA.id}, 5)`);
    check("signed-in users can't insert reviews directly", fakeReview?.code === "42501", fakeReview);

    // Admin connection (not `as`): the script has a single connection, so nesting would deadlock.
    const mismatched = await sql`insert into reviews (workspace_id, business_id, rating) values (${wb.id}, ${bizA.id}, 5)`
      .then(() => null)
      .catch((e: { code?: string; message?: string }) => ({ code: e.code, message: e.message }));
    check("composite FK rejects a review filed under the wrong workspace", mismatched?.code === "23503", mismatched);

    const anonReviews = await rejects("anon", (tx) => tx`select * from reviews`);
    check("anon can't read reviews", anonReviews?.code === "42501", anonReviews);

    // --- review notes ----------------------------------------------------------------------
    await sql`insert into workspace_members (workspace_id, user_id, role) values (${wa.id}, ${c.id}, 'member')`;
    const addNote = (tx: Tx, reviewId: string, ws: string, body: string, authorId?: string) =>
      authorId
        ? tx`insert into review_notes (workspace_id, review_id, body, author_id) values (${ws}, ${reviewId}, ${body}, ${authorId}) returning id, author_id`
        : tx`insert into review_notes (workspace_id, review_id, body) values (${ws}, ${reviewId}, ${body}) returning id, author_id`;

    const [noteA] = await as(a, (tx) => addNote(tx, rOpen.id, wa.id, "owner note"));
    check("member can add a note; author defaults to themself", noteA?.author_id === a.id, noteA);

    const [noteC] = await as(c, (tx) => addNote(tx, rOpen.id, wa.id, "member note"));
    const cSees = await as(c, (tx) => tx`select body from review_notes order by created_at`);
    check("teammates see each other's notes", cSees.length === 2, cSees);

    const spoof = await rejects(c, (tx) => addNote(tx, rOpen.id, wa.id, "pretending to be A", a.id));
    check("can't post a note as someone else", spoof?.code === "42501", spoof);

    const onLocked = await rejects(a, (tx) => addNote(tx, rLocked.id, wa.id, "peek"));
    check("can't add a note to a locked review", onLocked?.code === "42501", onLocked);

    const crossNote = await rejects(b, (tx) => addNote(tx, rOpen.id, wa.id, "intrusion"));
    check("can't add a note in another workspace", crossNote?.code === "42501", crossNote);

    const bSees = await as(b, (tx) => tx`select 1 from review_notes`);
    check("other workspaces can't read notes", bSees.length === 0);

    const editNote = await rejects(c, (tx) => tx`update review_notes set body = 'edited' where id = ${noteC.id}`);
    check("notes can't be edited (no UPDATE grant)", editNote?.code === "42501", editNote);

    const cDeletesA = await as(c, (tx) => tx`delete from review_notes where id = ${noteA.id} returning 1`);
    check("member can't delete someone else's note", cDeletesA.length === 0);

    const cDeletesOwn = await as(c, (tx) => tx`delete from review_notes where id = ${noteC.id} returning 1`);
    check("member can delete their own note", cDeletesOwn.length === 1);

    const [noteC2] = await as(c, (tx) => addNote(tx, rOpen.id, wa.id, "another member note"));
    const ownerModerates = await as(a, (tx) => tx`delete from review_notes where id = ${noteC2.id} returning 1`);
    check("owner can delete any note in their workspace", ownerModerates.length === 1);

    // --- billing ---------------------------------------------------------------------------
    const readEvents = await rejects(a, (tx) => tx`select * from stripe_events`);
    check("stripe_events is not readable by users", readEvents?.code === "42501", readEvents);

    const writeEvent = await rejects(a, (tx) => tx`insert into stripe_events (id, type) values ('evt_fake', 'x')`);
    check("stripe_events is not writable by users", writeEvent?.code === "42501", writeEvent);

    const setCustomer = await rejects(a, (tx) => tx`update workspaces set stripe_customer_id = 'cus_x' where id = ${wa.id}`);
    check("owner can't set their Stripe customer id", setCustomer?.code === "42501", setCustomer);

    const setCancel = await rejects(a, (tx) => tx`update workspaces set cancel_at_period_end = true where id = ${wa.id}`);
    check("owner can't change subscription fields", setCancel?.code === "42501", setCancel);
  } finally {
    if (workspaceIds.length) await sql`delete from workspaces where id in ${sql(workspaceIds)}`;
    await Promise.all(users.map((u) => admin.auth.admin.deleteUser(u.id)));
    await sql.end();
  }

  console.log(failures === 0 ? "\nAll RLS checks passed." : `\n${failures} check(s) FAILED.`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(async (e) => {
  console.error(e);
  await sql.end({ timeout: 1 });
  process.exit(1);
});
