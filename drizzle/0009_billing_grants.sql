-- stripe_events is server-only (webhook idempotency). RLS is on with no policies, and the
-- Data API roles get no privileges at all, so it can't be read or written over REST.
-- workspaces.cancel_at_period_end needs nothing: 0002 granted UPDATE on `name` only, so new
-- columns are read-only for owners by default.

REVOKE ALL ON public.stripe_events FROM anon, authenticated;
