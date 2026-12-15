# ReviewDesk

A review inbox for small businesses. Each business gets a public link where customers leave a star rating and a comment, no account needed. The team reads, triages and annotates those reviews in a shared dashboard. Workspaces are multi-tenant, isolated in Postgres with Row Level Security, and billed through Stripe.

[![CI](https://github.com/Toyontewo/reviewdesk/actions/workflows/ci.yml/badge.svg)](https://github.com/Toyontewo/reviewdesk/actions/workflows/ci.yml)

**Live:** https://reviewdesk.toyontewo.xyz

**Demo:** click **Try the live demo** on the home page (or **Try the demo workspace** on the sign-in page). You're signed in as `demo@reviewdesk.app`, the owner of a sample workspace with three businesses and about 90 reviews. Change anything you like: the demo resets every night at 03:00 UTC.

Billing runs in Stripe **test mode**. To try an upgrade, create your own account and pay with card `4242 4242 4242 4242`, any future date, any CVC.

## Features

**Accounts and teams**
- Email and password sign-up with email verification and password reset
- Google sign-in, switched on with `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED` once the Google provider is configured in Supabase
- Protected routes, enforced in `proxy.ts` and again in every page and action
- Workspaces with owner and member roles; owners invite teammates by email (7-day, single-use links)

**Collecting reviews**
- A public page per business at `/r/[slug]`: 1 to 5 stars, comment, optional name and email
- Spam protection: honeypot field, per-IP rate limits (3 per business per 10 minutes, 10 per hour overall), IPs stored only as salted hashes

**Dashboard**
- Filter by business, rating, status and date range; paginated
- Statuses (new, replied, flagged) and internal notes visible only to the team
- Stats: average rating and distribution, last 7 days vs the previous 7, open items, monthly usage

**Billing**
- Free: 1 business, 50 reviews a month. Pro: unlimited ($19/month)
- Stripe Checkout to upgrade, Customer Portal to manage or cancel
- Reviews over the Free quota are saved but locked, and unlock on upgrade
- Webhook handling that survives retries, duplicates and out-of-order events

**Email (Resend)**
- New-review notification to the workspace owner, with reply-to set to the customer
- One "quota reached" email per workspace per month
- Team invites; auth emails (verify, reset) go through the same domain via Supabase SMTP

**Engineering**
- Zod validation on every form, action and environment variable
- Loading and error states throughout; mobile-friendly layouts
- Vitest suites for plan limits, the Stripe webhook handler, security helpers and demo data
- GitHub Actions runs lint, typecheck, tests and a production build on every push

## Stack

Next.js 16 (App Router, Cache Components, TypeScript) · Tailwind CSS v4 and shadcn/ui · Supabase (Postgres, Auth) · Drizzle ORM · Stripe · Resend · Vercel · GitHub Actions

## Architecture

```mermaid
flowchart LR
  customer([Customer]) -->|"/r/[slug]"| app
  team([Team member]) -->|dashboard| app

  subgraph vercel["Vercel (fra1)"]
    proxy["proxy.ts<br/>session refresh, route guard"] --> app["Next.js App Router<br/>Server Components + Server Actions"]
    webhook["/api/stripe/webhook"]
    cron["/api/cron/reset-demo<br/>nightly"]
  end

  subgraph supabase["Supabase (Frankfurt)"]
    auth["Auth"]
    db[("Postgres<br/>RLS on every table")]
  end

  app -->|"withRls(): user's JWT claims,<br/>role = authenticated"| db
  app -->|"adminDb: public submit,<br/>notifications"| db
  app <-->|sessions, OAuth| auth
  app -->|Checkout, Portal| stripe["Stripe"]
  stripe -->|signed events| webhook --> db
  app -->|emails| resend["Resend"]
  auth -->|"verify / reset emails (SMTP)"| resend
  cron --> db
```

Two database paths, on purpose:

- **`withRls(fn)`**, used for everything a signed-in user does. It opens a transaction, sets the verified JWT claims and switches to the `authenticated` role, so Postgres RLS decides what the query can see. A bug in a query can't leak another workspace's data.
- **`adminDb`**, the table owner, which bypasses RLS. It's used only where there is no user (the public review endpoint, the Stripe webhook, email notifications, the demo reset) and always scoped explicitly in code.

## Database

```mermaid
erDiagram
  profiles ||--o{ workspace_members : "belongs to"
  workspaces ||--o{ workspace_members : has
  workspaces ||--o{ invitations : has
  workspaces ||--o{ businesses : has
  businesses ||--o{ reviews : receives
  reviews ||--o{ review_notes : has
  profiles ||--o{ review_notes : writes

  workspaces {
    uuid id PK
    text slug UK
    uuid owner_id FK
    plan plan "free | pro"
    text stripe_customer_id UK
    text subscription_status
    bool is_demo
  }
  workspace_members {
    uuid workspace_id PK
    uuid user_id PK
    member_role role "owner | member"
  }
  invitations {
    uuid id PK
    text email
    text token_hash UK "SHA-256, raw token only in the link"
    timestamptz expires_at
  }
  businesses {
    uuid id PK
    uuid workspace_id FK
    text slug UK "public URL"
  }
  reviews {
    uuid id PK
    uuid workspace_id FK "denormalized for RLS"
    uuid business_id FK
    smallint rating "1-5"
    review_status status "new | replied | flagged"
    bool locked "over Free quota"
    text ip_hash
  }
  review_notes {
    uuid id PK
    uuid review_id FK
    uuid author_id FK
    text body
  }
```

`stripe_events` (processed webhook event ids) sits outside the tenant model and has no policies or grants: only the server can touch it.

Every policy calls a small `SECURITY DEFINER` helper in a `private` schema (`is_member`, `is_owner`, `is_demo`) that Supabase's REST API doesn't expose. Multi-row writes that must happen together (create a workspace and its owner membership, accept an invite) are SQL functions rather than broad insert policies. Column-level grants stop members from editing anything but a review's `status`, and stop owners from upgrading their own plan. The schema lives in [`src/db/schema.ts`](src/db/schema.ts); hand-written SQL (helpers, triggers, grants) is in [`drizzle/`](drizzle). `npm run db:verify-rls` checks the isolation against the real database with throwaway users.

## Decisions I made and why

**Tenant isolation in Postgres with RLS, not only in application code.** Every query a user triggers runs as the `authenticated` role with their verified JWT claims, and every tenant table has policies. If I forget a `where workspace_id = ...` somewhere, the database still returns nothing from other workspaces. The cost is more SQL to write and test, which is why `db:verify-rls` exists. Reviews carry a denormalized `workspace_id` (kept honest by a composite foreign key to the business) so each policy check is a single indexed lookup instead of a join.

**Plan limits enforced where races can't beat them.** The Free plan's one-business limit is a trigger, so two simultaneous requests can't both slip under it. Over-quota reviews are stored with `locked = true` and hidden by RLS rather than rejected, so upgrading unlocks them instead of losing customer feedback.

**Drizzle over Prisma or raw SQL.** Drizzle is a thin, typed layer that stays close to SQL, which matters when RLS, `SET LOCAL` and transactions are central. It declares RLS policies next to the table definitions, generates plain SQL migrations I can read and extend, and has no query engine binary, so cold starts stay small on serverless.

**Idempotent, order-safe Stripe webhooks.** Stripe delivers at least once, retries on failure and doesn't guarantee order. The handler:
1. verifies the signature against the raw body;
2. records the event id in `stripe_events` in the **same transaction** as its effects, so a duplicate delivery is a no-op and a failure rolls back both;
3. re-fetches the subscription from Stripe instead of trusting the event payload, so an old event can't overwrite newer state;
4. answers 400 for bad signatures (don't retry), 500 for our own failures (retry later) and 200 for everything else.

The handler takes its store as a parameter, so the tests run it against an in-memory store with real transaction semantics, covering duplicates, rollbacks, ordering and the subscription lifecycle.

**A demo with no password.** "Try the demo" mints a single-use magic-link token with the Supabase admin API on the server and redeems it immediately, which sets a normal session. No demo password exists anywhere, so no visitor can change it and lock others out. The demo account can't create workspaces or send invites (checked in the server actions, and invites are also blocked by RLS for demo workspaces), and password reset emails are never sent to the demo addresses. A Vercel Cron job rebuilds the demo from deterministic seed data every night, with dates relative to the reset so the stats always look current.

**Functions in Frankfurt.** The database is in Supabase's eu-central-1, so `vercel.json` pins functions to `fra1`. Vercel's default (Washington) would add a transatlantic round trip to every query.

**Notifications never block a customer.** Review emails are sent with `after()`, once the response is on its way, and `sendEmail` never throws: a Resend outage means a missed email, not a failed review. Notification emails carry an idempotency key, so a retry can't send the same one twice.

**A known trade-off: soft 404s.** With Cache Components, a page's static shell is streamed before request-time data loads, so `/r/<unknown-slug>` shows the not-found page with HTTP 200 (and a `noindex` tag). Returning a true 404 would mean a database lookup in `proxy.ts` on every review-page request. I chose the faster page for real customers.

## Run it locally

**Requirements:** Node 24 (`.nvmrc`), a Supabase project, and optionally Stripe and Resend accounts. The [Stripe CLI](https://docs.stripe.com/stripe-cli) is needed for local webhooks.

```bash
git clone https://github.com/Toyontewo/reviewdesk.git
cd reviewdesk
npm install
cp .env.example .env.local
```

Fill in `.env.local`. Every variable is described in [`.env.example`](.env.example). At minimum you need the Supabase URL and publishable key, `DATABASE_URL` (transaction pooler, port 6543), `DIRECT_URL` (session pooler, port 5432), `SUPABASE_SECRET_KEY` and `IP_HASH_SALT`. Stripe and Resend are optional: without them billing is disabled in the UI and emails are printed to the console.

Set up the database and the demo account:

```bash
npm run db:migrate
npm run db:verify-rls
npm run db:seed-demo
npm run dev
```

In Supabase, under **Authentication > URL Configuration**, add `http://localhost:3000/**` to the redirect URLs. For the auth emails to land on the app's routes, set the **Confirm sign up** template link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email` and the **Reset password** link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password`.

To test billing, forward Stripe test events to your machine and put the printed `whsec_...` secret in `STRIPE_WEBHOOK_SECRET`:

```bash
stripe listen --forward-to localhost:3000/api/stripe/webhook --events checkout.session.completed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,customer.subscription.paused,customer.subscription.resumed
```

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server on port 3000 |
| `npm run build` | Production build |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |
| `npm test` | Vitest, once (`npm run test:watch` to watch) |
| `npm run db:generate` | Generate a migration from `src/db/schema.ts` |
| `npm run db:migrate` | Apply migrations |
| `npm run db:verify-rls` | Prove tenant isolation against the real database |
| `npm run db:seed-demo` | Create or reset the demo account |

## Deploying

The live site runs on Vercel, connected to this repository: every push to `main` deploys. Set the same variables as `.env.local` on the Vercel project, with these differences:

- `NEXT_PUBLIC_SITE_URL` is the production URL, and the Supabase **Site URL** and redirect URLs point at it too
- `STRIPE_WEBHOOK_SECRET` comes from a webhook endpoint in the Stripe dashboard (`https://<domain>/api/stripe/webhook`, the six events above) rather than from `stripe listen`
- `CRON_SECRET` enables the nightly demo reset in `vercel.json`
- `DIRECT_URL` isn't needed; migrations run from your machine or CI

## Project layout

```
src/
  app/            routes: (auth), onboarding, w/[workspace]/..., r/[slug], api/
  components/     UI, forms, reviews, auth
  db/             Drizzle schema, client, withRls()
  lib/            env validation, plans, Stripe, Supabase clients, validation schemas
  server/
    actions/      Server Actions (auth, workspaces, businesses, reviews, billing)
    queries/      read-side data access
    billing/      Stripe webhook handler and its Postgres store
    email/        Resend sender and templates
    demo/         demo seed data and nightly reset
drizzle/          SQL migrations, including RLS helpers, triggers and grants
scripts/          RLS verification and demo seed
tests/            Vitest suites
```
