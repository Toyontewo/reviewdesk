-- RLS helper functions, referenced by every policy.
--
-- * Live in `private`, which Supabase's Data API does not expose, so they can't be called over REST.
-- * SECURITY DEFINER so a policy on workspace_members can read workspace_members
--   without recursing into its own policy.
-- * plpgsql (not sql) so the bodies aren't validated before the tables exist in 0001.
-- * search_path = '' forces fully-qualified names (blocks search_path hijacking).

CREATE SCHEMA IF NOT EXISTS private;--> statement-breakpoint
GRANT USAGE ON SCHEMA private TO authenticated;--> statement-breakpoint

CREATE OR REPLACE FUNCTION private.is_member(ws uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = ws AND m.user_id = (SELECT auth.uid())
  );
END $$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION private.is_owner(ws uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = ws AND m.user_id = (SELECT auth.uid()) AND m.role = 'owner'
  );
END $$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION private.is_demo(ws uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN COALESCE((SELECT w.is_demo FROM public.workspaces w WHERE w.id = ws), false);
END $$;--> statement-breakpoint

-- True when the current user and `other` are members of at least one common workspace.
CREATE OR REPLACE FUNCTION private.shares_workspace_with(other uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.workspace_members me
    JOIN public.workspace_members them ON them.workspace_id = me.workspace_id
    WHERE me.user_id = (SELECT auth.uid()) AND them.user_id = other
  );
END $$;--> statement-breakpoint

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION
  private.is_member(uuid), private.is_owner(uuid),
  private.is_demo(uuid), private.shares_workspace_with(uuid)
TO authenticated;
