CREATE TABLE public.game_overrides (
 owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 console_id text NOT NULL CHECK (console_id IN ('ps2','ps3','ps4','ps5','xbox360')),
 game_key text NOT NULL CHECK (char_length(game_key) BETWEEN 1 AND 250),
 size_gb numeric NOT NULL CHECK (size_gb > 0 AND size_gb <= 10000),
 price_da integer NOT NULL CHECK (price_da >= 0 AND price_da <= 10000000),
 PRIMARY KEY (owner_id, console_id, game_key)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_overrides TO authenticated;
GRANT ALL ON public.game_overrides TO service_role;
ALTER TABLE public.game_overrides ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read own game values" ON public.game_overrides FOR SELECT TO authenticated USING (owner_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admins insert own game values" ON public.game_overrides FOR INSERT TO authenticated WITH CHECK (owner_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admins update own game values" ON public.game_overrides FOR UPDATE TO authenticated USING (owner_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'admin'))) WITH CHECK (owner_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admins delete own game values" ON public.game_overrides FOR DELETE TO authenticated USING (owner_id = (select auth.uid()) AND (select public.has_role((select auth.uid()), 'admin')));
CREATE OR REPLACE FUNCTION public.get_public_catalog(p_catalog_id uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
 SELECT jsonb_build_object(
 'id', c.id, 'title', c.title, 'owner_id', c.owner_id,
 'exclusions', COALESCE((SELECT jsonb_agg(jsonb_build_object('console_id', e.console_id, 'game_key', e.game_key)) FROM public.game_exclusions e WHERE e.owner_id = c.owner_id), '[]'::jsonb),
 'overrides', COALESCE((SELECT jsonb_agg(jsonb_build_object('consoleId', o.console_id, 'gameKey', o.game_key, 'size', o.size_gb, 'price', o.price_da)) FROM public.game_overrides o WHERE o.owner_id = c.owner_id), '[]'::jsonb)
 ) FROM public.shared_catalogs c WHERE c.id = p_catalog_id
$$;