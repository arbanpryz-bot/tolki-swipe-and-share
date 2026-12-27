-- Tolki: shared creator settings, download counter and reports
-- Own settings are stored on each user's Supabase auth profile; the columns below
-- expose the public switches (downloads, privacy, comment permission) to viewers,
-- plus verified badge, per-video download counts and video reports.

alter table public.profiles add column if not exists verified boolean not null default false;
alter table public.profiles add column if not exists private_account boolean not null default false;
alter table public.profiles add column if not exists allow_downloads boolean not null default true;
alter table public.profiles add column if not exists comment_permission text not null default 'everyone'
  check (comment_permission in ('everyone', 'followers', 'nobody'));

grant update (private_account, allow_downloads, comment_permission) on public.profiles to authenticated;

alter table public.videos add column if not exists downloads integer not null default 0;

create or replace function public.increment_video_downloads(p_video_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.videos set downloads = downloads + 1 where id = p_video_id;
$$;

grant execute on function public.increment_video_downloads(uuid) to authenticated, anon;

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  video_id uuid references public.videos(id) on delete cascade,
  reporter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 200),
  created_at timestamptz not null default now()
);

grant select, insert on public.reports to authenticated;

alter table public.reports enable row level security;

create policy "Users can report videos as themselves"
  on public.reports for insert to authenticated
  with check (auth.uid() = reporter_id);

create policy "Users can see their own reports"
  on public.reports for select to authenticated
  using (auth.uid() = reporter_id);

-- Comments follow the creator's "Who can comment" setting.
drop policy if exists "Users write own comments" on public.comments;
create policy "Users write own comments"
  on public.comments for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.videos v
      left join public.profiles p on p.id = v.user_id
      where v.id = video_id
        and (
          v.user_id is null
          or p.comment_permission = 'everyone'
          or (p.comment_permission = 'followers' and exists (
            select 1 from public.follows f
            where f.follower_id = (select auth.uid()) and f.following_id = v.user_id
          ))
        )
    )
  );
