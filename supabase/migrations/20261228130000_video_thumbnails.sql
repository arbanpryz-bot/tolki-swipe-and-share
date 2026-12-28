-- Persist a poster image for every newly uploaded video.
-- Older uploads are backfilled by the owner's Home player when their frame is available.
ALTER TABLE public.videos
  ADD COLUMN IF NOT EXISTS thumbnail_path text;

-- The existing "Users edit own videos" RLS policy restricts this column update to the owner.
GRANT UPDATE (thumbnail_path) ON public.videos TO authenticated;

CREATE INDEX IF NOT EXISTS videos_thumbnail_path_idx
  ON public.videos (thumbnail_path)
  WHERE thumbnail_path IS NOT NULL;
