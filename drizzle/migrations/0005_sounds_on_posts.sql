GRANT INSERT (sound_source_video_id) ON public.videos TO authenticated;

ALTER TABLE public.videos DROP CONSTRAINT IF EXISTS videos_sound_source_video_id_fkey;
ALTER TABLE public.videos
  ADD CONSTRAINT videos_sound_source_video_id_fkey
  FOREIGN KEY (sound_source_video_id) REFERENCES public.videos(id) ON DELETE SET NULL;