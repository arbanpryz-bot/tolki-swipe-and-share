-- TOLKI threaded comment replies. Existing comments remain top-level.
alter table public.comments
  add column if not exists parent_comment_id uuid
  references public.comments(id) on delete cascade;

create index if not exists comments_parent_created_idx
  on public.comments (parent_comment_id, created_at, id);

-- A reply must belong to the same video as its parent.
create or replace function public.validate_comment_parent_video()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.parent_comment_id is not null and not exists (
    select 1 from public.comments parent
    where parent.id = new.parent_comment_id
      and parent.video_id = new.video_id
  ) then
    raise exception 'Reply must belong to the same video as its parent comment';
  end if;
  return new;
end;
$$;

drop trigger if exists comments_validate_parent_video on public.comments;
create trigger comments_validate_parent_video
before insert or update of parent_comment_id, video_id
on public.comments
for each row execute function public.validate_comment_parent_video();

-- Keep public comment reading and signed-in own-comment insert policies intact.
