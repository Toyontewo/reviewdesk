-- Fix: BEFORE INSERT triggers run before RLS WITH CHECK. The limit trigger therefore answered
-- non-members with 'business_limit' (leaking another tenant's plan/usage) and took a row lock
-- on their workspace. Now non-members fall straight through to RLS, which rejects them.
-- Admin inserts (no auth.uid(), e.g. the seed script) still get the limit enforced.

CREATE OR REPLACE FUNCTION private.enforce_business_limit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  ws_plan public.plan;
BEGIN
  IF (SELECT auth.uid()) IS NOT NULL AND NOT private.is_member(NEW.workspace_id) THEN
    RETURN NEW;
  END IF;

  SELECT plan INTO ws_plan FROM public.workspaces WHERE id = NEW.workspace_id FOR UPDATE;
  IF ws_plan = 'free'
     AND (SELECT count(*) FROM public.businesses WHERE workspace_id = NEW.workspace_id) >= 1 THEN
    RAISE EXCEPTION 'business_limit';
  END IF;
  RETURN NEW;
END $$;
