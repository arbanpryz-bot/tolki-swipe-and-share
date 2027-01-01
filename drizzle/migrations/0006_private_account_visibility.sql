ALTER TABLE public.profiles ADD COLUMN private_account boolean NOT NULL DEFAULT false;
GRANT UPDATE (private_account) ON public.profiles TO authenticated;
CREATE OR REPLACE FUNCTION public.can_view_tolki_creator(p_creator uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT auth.uid() IS NOT NULL AND (p_creator IS NULL OR p_creator = auth.uid() OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_creator AND (NOT p.private_account OR EXISTS (SELECT 1 FROM public.follows f WHERE f.following_id = p.id AND f.follower_id = auth.uid()))));
$$;
REVOKE ALL ON FUNCTION public.can_view_tolki_creator(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_tolki_creator(uuid) TO authenticated, service_role;
CREATE POLICY "Account privacy restricts videos" ON public.videos AS RESTRICTIVE FOR SELECT TO authenticated USING (public.can_view_tolki_creator(user_id));
CREATE OR REPLACE FUNCTION public.can_view_tolki_media(p_name text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT auth.uid() IS NOT NULL AND (split_part(p_name, '/', 1) = auth.uid()::text OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id::text = split_part(p_name, '/', 1) AND public.can_view_tolki_creator(p.id)));
$$;
REVOKE ALL ON FUNCTION public.can_view_tolki_media(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_tolki_media(text) TO authenticated, service_role;
CREATE POLICY "Account privacy restricts video files" ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated USING (bucket_id <> 'videos' OR public.can_view_tolki_media(name));
CREATE OR REPLACE FUNCTION public.increment_video_views(p_video_id uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$ UPDATE public.videos SET views = views + 1 WHERE id = p_video_id AND public.can_view_tolki_creator(user_id); $$;