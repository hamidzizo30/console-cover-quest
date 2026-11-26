CREATE TYPE public.app_role AS ENUM ('admin');

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL UNIQUE,
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_username_format CHECK (username ~ '^[a-z0-9][a-z0-9._-]{1,31}$'),
  CONSTRAINT profiles_display_name_length CHECK (char_length(display_name) BETWEEN 2 AND 100)
);
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view their own profile" ON public.profiles FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY "Users can update their own profile" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  )
$$;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;

CREATE POLICY "Users can view their own roles" ON public.user_roles FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Admins can view all roles" ON public.user_roles FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can view all profiles" ON public.profiles FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, username, display_name)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(lower(NEW.raw_user_meta_data->>'username'), ''), 'user_' || substr(replace(NEW.id::text, '-', ''), 1, 12)),
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'display_name', ''), NULLIF(NEW.raw_user_meta_data->>'username', ''), 'Admin')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE TABLE public.shared_catalogs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Game Shelf',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT shared_catalogs_title_length CHECK (char_length(title) BETWEEN 2 AND 100)
);
GRANT SELECT ON public.shared_catalogs TO anon;
GRANT SELECT, INSERT, UPDATE ON public.shared_catalogs TO authenticated;
GRANT ALL ON public.shared_catalogs TO service_role;
ALTER TABLE public.shared_catalogs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Shared catalogs are readable by link" ON public.shared_catalogs FOR SELECT TO anon USING (true);
CREATE POLICY "Admins can view their own catalog" ON public.shared_catalogs FOR SELECT TO authenticated USING (owner_id = auth.uid());
CREATE POLICY "Admins can create their own catalog" ON public.shared_catalogs FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid() AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can update their own catalog" ON public.shared_catalogs FOR UPDATE TO authenticated USING (owner_id = auth.uid() AND public.has_role(auth.uid(), 'admin')) WITH CHECK (owner_id = auth.uid() AND public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.game_exclusions (
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  console_id text NOT NULL,
  game_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, console_id, game_key),
  CONSTRAINT game_exclusions_console CHECK (console_id IN ('ps5', 'ps4', 'ps3', 'ps2', 'xbox360')),
  CONSTRAINT game_exclusions_key_length CHECK (char_length(game_key) BETWEEN 1 AND 250)
);
GRANT SELECT ON public.game_exclusions TO anon;
GRANT SELECT, INSERT, DELETE ON public.game_exclusions TO authenticated;
GRANT ALL ON public.game_exclusions TO service_role;
ALTER TABLE public.game_exclusions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public catalogs read exclusions" ON public.game_exclusions FOR SELECT TO anon USING (true);
CREATE POLICY "Admins view their own exclusions" ON public.game_exclusions FOR SELECT TO authenticated USING (owner_id = auth.uid());
CREATE POLICY "Admins hide their own games" ON public.game_exclusions FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid() AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins restore their own games" ON public.game_exclusions FOR DELETE TO authenticated USING (owner_id = auth.uid() AND public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.game_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  catalog_id uuid NOT NULL REFERENCES public.shared_catalogs(id) ON DELETE CASCADE,
  customer_name text NOT NULL,
  customer_phone text NOT NULL,
  status text NOT NULL DEFAULT 'new',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT game_requests_name_length CHECK (char_length(customer_name) BETWEEN 2 AND 100),
  CONSTRAINT game_requests_phone_length CHECK (char_length(customer_phone) BETWEEN 5 AND 30),
  CONSTRAINT game_requests_status CHECK (status IN ('new', 'read'))
);
GRANT SELECT, UPDATE ON public.game_requests TO authenticated;
GRANT ALL ON public.game_requests TO service_role;
ALTER TABLE public.game_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins view requests for their catalogs" ON public.game_requests FOR SELECT TO authenticated USING (
  public.has_role(auth.uid(), 'admin') AND EXISTS (
    SELECT 1 FROM public.shared_catalogs c WHERE c.id = catalog_id AND c.owner_id = auth.uid()
  )
);
CREATE POLICY "Admins update requests for their catalogs" ON public.game_requests FOR UPDATE TO authenticated USING (
  public.has_role(auth.uid(), 'admin') AND EXISTS (
    SELECT 1 FROM public.shared_catalogs c WHERE c.id = catalog_id AND c.owner_id = auth.uid()
  )
) WITH CHECK (
  public.has_role(auth.uid(), 'admin') AND EXISTS (
    SELECT 1 FROM public.shared_catalogs c WHERE c.id = catalog_id AND c.owner_id = auth.uid()
  )
);

CREATE TABLE public.request_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.game_requests(id) ON DELETE CASCADE,
  console_id text NOT NULL,
  game_title text NOT NULL,
  cover text,
  year integer,
  CONSTRAINT request_items_console CHECK (console_id IN ('ps5', 'ps4', 'ps3', 'ps2', 'xbox360')),
  CONSTRAINT request_items_title_length CHECK (char_length(game_title) BETWEEN 1 AND 250)
);
GRANT SELECT ON public.request_items TO authenticated;
GRANT ALL ON public.request_items TO service_role;
ALTER TABLE public.request_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins view items for their requests" ON public.request_items FOR SELECT TO authenticated USING (
  public.has_role(auth.uid(), 'admin') AND EXISTS (
    SELECT 1 FROM public.game_requests r
    JOIN public.shared_catalogs c ON c.id = r.catalog_id
    WHERE r.id = request_id AND c.owner_id = auth.uid()
  )
);

CREATE OR REPLACE FUNCTION public.submit_game_request(
  p_catalog_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_games jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_owner_id uuid;
  v_request_id uuid;
BEGIN
  SELECT owner_id INTO v_owner_id FROM public.shared_catalogs WHERE id = p_catalog_id;
  IF v_owner_id IS NULL THEN
    RAISE EXCEPTION 'This catalog is not available';
  END IF;
  IF char_length(trim(p_customer_name)) NOT BETWEEN 2 AND 100 THEN
    RAISE EXCEPTION 'Enter a name between 2 and 100 characters';
  END IF;
  IF char_length(trim(p_customer_phone)) NOT BETWEEN 5 AND 30 OR trim(p_customer_phone) !~ '^[0-9+() .-]+$' THEN
    RAISE EXCEPTION 'Enter a valid phone number';
  END IF;
  IF p_games IS NULL OR jsonb_typeof(p_games) <> 'array' OR jsonb_array_length(p_games) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Select between 1 and 50 games';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_games) AS g
    WHERE jsonb_typeof(g) <> 'object'
      OR char_length(COALESCE(g->>'title', '')) NOT BETWEEN 1 AND 250
      OR COALESCE(g->>'console_id', '') NOT IN ('ps5', 'ps4', 'ps3', 'ps2', 'xbox360')
      OR char_length(COALESCE(g->>'cover', '')) > 200
      OR (COALESCE(g->>'year', '') <> '' AND COALESCE(g->>'year', '') !~ '^[0-9]{4}$')
  ) THEN
    RAISE EXCEPTION 'One or more selected games are invalid';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_games) AS g
    JOIN public.game_exclusions e
      ON e.owner_id = v_owner_id
      AND e.console_id = g->>'console_id'
      AND e.game_key = g->>'title'
  ) THEN
    RAISE EXCEPTION 'A selected game is no longer available';
  END IF;

  INSERT INTO public.game_requests (catalog_id, customer_name, customer_phone)
  VALUES (p_catalog_id, trim(p_customer_name), trim(p_customer_phone))
  RETURNING id INTO v_request_id;

  INSERT INTO public.request_items (request_id, console_id, game_title, cover, year)
  SELECT v_request_id, g->>'console_id', g->>'title', NULLIF(g->>'cover', ''), NULLIF(g->>'year', '')::integer
  FROM jsonb_array_elements(p_games) AS g;

  RETURN v_request_id;
END;
$$;
REVOKE ALL ON FUNCTION public.submit_game_request(uuid, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_game_request(uuid, text, text, jsonb) TO anon, authenticated;

ALTER PUBLICATION supabase_realtime ADD TABLE public.game_requests;
