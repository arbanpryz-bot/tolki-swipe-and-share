CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9]+([._][a-z0-9]+)*$' AND char_length(username) BETWEEN 3 AND 20),
  display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 40),
  bio text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 160),
  avatar_path text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (display_name, bio, avatar_path) ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in users read profiles" ON public.profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users update own profile" ON public.profiles FOR UPDATE TO authenticated
  USING (id = (select auth.uid()))
  WITH CHECK (id = (select auth.uid()) AND (avatar_path IS NULL OR avatar_path LIKE id::text || '/%'));

CREATE TABLE public.videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  storage_path text,
  video_url text,
  demo_username text,
  caption text NOT NULL DEFAULT '' CHECK (char_length(caption) <= 300),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX videos_user_id_created_idx ON public.videos (user_id, created_at DESC);
GRANT SELECT, INSERT, DELETE ON public.videos TO authenticated;
GRANT UPDATE (caption) ON public.videos TO authenticated;
GRANT ALL ON public.videos TO service_role;
ALTER TABLE public.videos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in users read videos" ON public.videos FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users post own videos" ON public.videos FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid()) AND video_url IS NULL AND demo_username IS NULL
    AND storage_path LIKE (select auth.uid())::text || '/%');
CREATE POLICY "Users edit own videos" ON public.videos FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Users delete own videos" ON public.videos FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()));

CREATE TABLE public.likes (
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (video_id, user_id)
);
CREATE INDEX likes_user_id_idx ON public.likes (user_id);
GRANT SELECT, INSERT, DELETE ON public.likes TO authenticated;
GRANT ALL ON public.likes TO service_role;
ALTER TABLE public.likes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in users read likes" ON public.likes FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users add own likes" ON public.likes FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Users remove own likes" ON public.likes FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

CREATE TABLE public.comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz
);
CREATE INDEX comments_video_id_created_idx ON public.comments (video_id, created_at);
CREATE INDEX comments_user_id_idx ON public.comments (user_id);
GRANT SELECT, INSERT, DELETE ON public.comments TO authenticated;
GRANT UPDATE (body, updated_at) ON public.comments TO authenticated;
GRANT ALL ON public.comments TO service_role;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in users read comments" ON public.comments FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users write own comments" ON public.comments FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Users edit own comments" ON public.comments FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Users delete own comments" ON public.comments FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

CREATE TABLE public.comment_likes (
  comment_id uuid NOT NULL REFERENCES public.comments(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, user_id)
);
CREATE INDEX comment_likes_user_id_idx ON public.comment_likes (user_id);
GRANT SELECT, INSERT, DELETE ON public.comment_likes TO authenticated;
GRANT ALL ON public.comment_likes TO service_role;
ALTER TABLE public.comment_likes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in users read comment likes" ON public.comment_likes FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users add own comment likes" ON public.comment_likes FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Users remove own comment likes" ON public.comment_likes FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

CREATE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uname text := lower(split_part(NEW.email, '@', 1));
  dname text := left(btrim(coalesce(NEW.raw_user_meta_data->>'display_name', '')), 40);
BEGIN
  IF dname = '' THEN dname := uname; END IF;
  INSERT INTO public.profiles (id, username, display_name) VALUES (NEW.id, uname, dname);
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM public, anon, authenticated;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE POLICY "Users read own uploads" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id IN ('videos', 'avatars') AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "Users add own uploads" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('videos', 'avatars') AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "Users delete own uploads" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id IN ('videos', 'avatars') AND (storage.foldername(name))[1] = (select auth.uid())::text);

INSERT INTO public.videos (video_url, demo_username, caption, created_at) VALUES
  ('https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4', 'tolki.official', 'Welcome to TOLKI #tolki', '2026-01-03T00:00:00Z'),
  ('https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4', 'kampala.vibes', 'Kampala vibes #uganda', '2026-01-02T00:00:00Z'),
  ('https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4', 'speed.king', 'Joyride mode #cars', '2026-01-01T00:00:00Z');