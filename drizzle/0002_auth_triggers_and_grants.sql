-- 1. Profiles mirror auth.users ----------------------------------------------------------

CREATE OR REPLACE FUNCTION private.handle_auth_user_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url)
  VALUES (
    NEW.id,
    lower(coalesce(NEW.email, '')),
    coalesce(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name'),
    NEW.raw_user_meta_data ->> 'avatar_url'
  )
  ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
  RETURN NEW;
END $$;--> statement-breakpoint

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;--> statement-breakpoint
CREATE TRIGGER on_auth_user_created
  AFTER INSERT OR UPDATE OF email ON auth.users
  FOR EACH ROW EXECUTE FUNCTION private.handle_auth_user_change();--> statement-breakpoint

-- Backfill anyone who signed up before this migration (e.g. while testing Phase 1).
INSERT INTO public.profiles (id, email, full_name, avatar_url)
SELECT id, lower(coalesce(email, '')),
       coalesce(raw_user_meta_data ->> 'full_name', raw_user_meta_data ->> 'name'),
       raw_user_meta_data ->> 'avatar_url'
FROM auth.users
ON CONFLICT (id) DO NOTHING;--> statement-breakpoint

-- 2. Table privileges: explicit allow-list ----------------------------------------------
-- Supabase grants ALL on new public tables to anon/authenticated by default. RLS filters rows,
-- but not columns, and TRUNCATE bypasses RLS entirely, so start from nothing and grant back
-- only what the app needs. Key line: owners may update a workspace's `name`, never its
-- `plan` / Stripe columns (otherwise anyone could self-upgrade with the public API key).

REVOKE ALL ON public.profiles, public.workspaces, public.workspace_members, public.invitations
  FROM anon, authenticated;--> statement-breakpoint
GRANT SELECT ON public.profiles, public.workspaces, public.workspace_members, public.invitations
  TO authenticated;--> statement-breakpoint
GRANT UPDATE (full_name, avatar_url) ON public.profiles TO authenticated;--> statement-breakpoint
GRANT UPDATE (name) ON public.workspaces TO authenticated;--> statement-breakpoint
GRANT DELETE ON public.workspace_members TO authenticated;--> statement-breakpoint
GRANT INSERT, DELETE ON public.invitations TO authenticated;--> statement-breakpoint

-- 3. Multi-row writes as SECURITY DEFINER functions ------------------------------------

-- Creates a workspace and its owner membership atomically. Returns the final slug
-- (suffixed if the requested one is taken).
CREATE OR REPLACE FUNCTION private.create_workspace(p_name text, p_slug text)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  uid uuid := (SELECT auth.uid());
  final_slug text := p_slug;
  ws_id uuid;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;
  IF length(trim(p_name)) NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'invalid_name'; END IF;
  IF p_slug !~ '^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$' THEN RAISE EXCEPTION 'invalid_slug'; END IF;
  IF (SELECT count(*) FROM public.workspaces WHERE owner_id = uid) >= 5 THEN
    RAISE EXCEPTION 'workspace_limit';
  END IF;

  WHILE EXISTS (SELECT 1 FROM public.workspaces WHERE slug = final_slug) LOOP
    final_slug := p_slug || '-' || substr(md5(random()::text), 1, 4);
  END LOOP;

  INSERT INTO public.workspaces (name, slug, owner_id)
  VALUES (trim(p_name), final_slug, uid)
  RETURNING id INTO ws_id;

  INSERT INTO public.workspace_members (workspace_id, user_id, role)
  VALUES (ws_id, uid, 'owner');

  RETURN final_slug;
END $$;--> statement-breakpoint

-- Accepts an invite for the signed-in user. The invite email must match the JWT email,
-- so a leaked link is useless to anyone else. Returns the workspace slug.
CREATE OR REPLACE FUNCTION private.accept_invitation(p_token_hash text)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  uid uuid := (SELECT auth.uid());
  user_email text := lower((SELECT auth.jwt()) ->> 'email');
  inv public.invitations%ROWTYPE;
  ws_slug text;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'not_authenticated'; END IF;

  SELECT * INTO inv FROM public.invitations WHERE token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND OR inv.accepted_at IS NOT NULL OR inv.expires_at < now() THEN
    RAISE EXCEPTION 'invite_invalid';
  END IF;
  IF inv.email <> user_email THEN RAISE EXCEPTION 'invite_email_mismatch'; END IF;

  INSERT INTO public.workspace_members (workspace_id, user_id, role)
  VALUES (inv.workspace_id, uid, inv.role)
  ON CONFLICT DO NOTHING;

  UPDATE public.invitations SET accepted_at = now() WHERE id = inv.id;

  SELECT slug INTO ws_slug FROM public.workspaces WHERE id = inv.workspace_id;
  RETURN ws_slug;
END $$;--> statement-breakpoint

REVOKE ALL ON FUNCTION private.handle_auth_user_change(), private.create_workspace(text, text),
  private.accept_invitation(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.create_workspace(text, text), private.accept_invitation(text)
  TO authenticated;
