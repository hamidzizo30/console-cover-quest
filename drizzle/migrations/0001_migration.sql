DROP POLICY IF EXISTS "Shared catalogs are readable by link" ON public.shared_catalogs;
DROP POLICY IF EXISTS "Public catalogs read exclusions" ON public.game_exclusions;
REVOKE SELECT ON public.shared_catalogs FROM anon;
REVOKE SELECT ON public.game_exclusions FROM anon;

CREATE OR REPLACE FUNCTION public.get_public_catalog(p_catalog_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'id', c.id,
    'title', c.title,
    'owner_id', c.owner_id,
    'exclusions', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('console_id', e.console_id, 'game_key', e.game_key))
      FROM public.game_exclusions e WHERE e.owner_id = c.owner_id
    ), '[]'::jsonb)
  )
  FROM public.shared_catalogs c
  WHERE c.id = p_catalog_id
$$;

REVOKE EXECUTE ON FUNCTION public.get_public_catalog(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.get_public_catalog(uuid) TO anon, authenticated, service_role;