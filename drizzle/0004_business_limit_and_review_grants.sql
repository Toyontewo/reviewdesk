-- 1. Table privileges (allow-list, same approach as 0002) ------------------------------
-- businesses: members create and rename; only `name` is updatable (not slug/workspace_id,
--             which would let a member of two workspaces move a business between them).
-- reviews:    members can only change `status`. No INSERT: public submissions are written
--             server-side after validation, rate limiting and the quota check.

REVOKE ALL ON public.businesses, public.reviews FROM anon, authenticated;--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON public.businesses TO authenticated;--> statement-breakpoint
GRANT UPDATE (name) ON public.businesses TO authenticated;--> statement-breakpoint
GRANT SELECT ON public.reviews TO authenticated;--> statement-breakpoint
GRANT UPDATE (status) ON public.reviews TO authenticated;--> statement-breakpoint

-- 2. Free plan: 1 business ------------------------------------------------------------
-- Enforced in the database so it holds no matter which code path inserts, and under races:
-- locking the workspace row serialises concurrent inserts for the same workspace.
-- Keep in sync with PLAN_LIMITS in src/lib/plans.ts.

CREATE OR REPLACE FUNCTION private.enforce_business_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  ws_plan public.plan;
BEGIN
  SELECT plan INTO ws_plan FROM public.workspaces WHERE id = NEW.workspace_id FOR UPDATE;
  IF ws_plan = 'free'
     AND (SELECT count(*) FROM public.businesses WHERE workspace_id = NEW.workspace_id) >= 1 THEN
    RAISE EXCEPTION 'business_limit';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint

DROP TRIGGER IF EXISTS businesses_enforce_limit ON public.businesses;--> statement-breakpoint
CREATE TRIGGER businesses_enforce_limit
  BEFORE INSERT ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION private.enforce_business_limit();--> statement-breakpoint

-- 3. Locked review count ---------------------------------------------------------------
-- Locked reviews are invisible under RLS; members may still see how many are waiting.

CREATE OR REPLACE FUNCTION private.locked_review_count(ws uuid)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.is_member(ws) THEN RETURN 0; END IF;
  RETURN (SELECT count(*)::int FROM public.reviews WHERE workspace_id = ws AND locked);
END $$;--> statement-breakpoint

REVOKE ALL ON FUNCTION private.enforce_business_limit(), private.locked_review_count(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.locked_review_count(uuid) TO authenticated;
