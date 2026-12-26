ALTER TABLE public.videos ADD COLUMN views bigint NOT NULL DEFAULT 0;
CREATE INDEX videos_views_idx ON public.videos (views DESC, id);

-- People may set only these fields when posting; the view count is never theirs to set.
REVOKE INSERT ON public.videos FROM authenticated;
GRANT INSERT (user_id, storage_path, caption) ON public.videos TO authenticated;

CREATE TABLE public.saves (
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (video_id, user_id)
);
CREATE INDEX saves_user_id_idx ON public.saves (user_id, created_at DESC);

GRANT SELECT, INSERT, DELETE ON public.saves TO authenticated;
GRANT ALL ON public.saves TO service_role;

ALTER TABLE public.saves ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Signed-in users read saves" ON public.saves
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users add own saves" ON public.saves
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Users remove own saves" ON public.saves
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE FUNCTION public.increment_video_views(p_video_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.videos SET views = views + 1 WHERE id = p_video_id;
$$;
REVOKE EXECUTE ON FUNCTION public.increment_video_views(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.increment_video_views(uuid) TO authenticated, service_role;