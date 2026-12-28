-- TOLKI post composer metadata and discovery tables.
ALTER TABLE public.videos
  ADD COLUMN IF NOT EXISTS filter_name text NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS original_volume numeric NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS music_volume numeric NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS public.video_tags (
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  tagged_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tagged_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (video_id, tagged_user_id)
);
CREATE INDEX IF NOT EXISTS video_tags_tagged_user_idx ON public.video_tags(tagged_user_id, created_at DESC);
ALTER TABLE public.video_tags ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON public.video_tags TO authenticated;
DROP POLICY IF EXISTS "Users read video tags" ON public.video_tags;
CREATE POLICY "Users read video tags" ON public.video_tags FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Creators tag users on own videos" ON public.video_tags;
CREATE POLICY "Creators tag users on own videos" ON public.video_tags FOR INSERT TO authenticated
  WITH CHECK (tagged_by = (select auth.uid()) AND EXISTS (
    SELECT 1 FROM public.videos WHERE videos.id = video_id AND videos.user_id = (select auth.uid())
  ));
DROP POLICY IF EXISTS "Creators remove tags on own videos" ON public.video_tags;
CREATE POLICY "Creators remove tags on own videos" ON public.video_tags FOR DELETE TO authenticated
  USING (tagged_by = (select auth.uid()));

CREATE TABLE IF NOT EXISTS public.video_hashtags (
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  hashtag text NOT NULL CHECK (hashtag ~ '^[a-zA-Z0-9_]{1,50}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (video_id, hashtag)
);
CREATE INDEX IF NOT EXISTS video_hashtags_tag_idx ON public.video_hashtags(lower(hashtag));
ALTER TABLE public.video_hashtags ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON public.video_hashtags TO authenticated;
DROP POLICY IF EXISTS "Users read video hashtags" ON public.video_hashtags;
CREATE POLICY "Users read video hashtags" ON public.video_hashtags FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Creators add hashtags to own videos" ON public.video_hashtags;
CREATE POLICY "Creators add hashtags to own videos" ON public.video_hashtags FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.videos WHERE videos.id = video_id AND videos.user_id = (select auth.uid())));
DROP POLICY IF EXISTS "Creators remove hashtags from own videos" ON public.video_hashtags;
CREATE POLICY "Creators remove hashtags from own videos" ON public.video_hashtags FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.videos WHERE videos.id = video_id AND videos.user_id = (select auth.uid())));
