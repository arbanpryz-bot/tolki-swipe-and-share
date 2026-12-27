-- TOLKI: Original Audio and Owner Mode
alter table public.profiles
  add column if not exists is_verified boolean not null default false,
  add column if not exists is_banned boolean not null default false;

alter table public.videos
  add column if not exists sound_source_video_id uuid references public.videos(id) on delete set null,
  add column if not exists sound_name text,
  add column if not exists removed_at timestamptz;

create index if not exists videos_sound_source_idx on public.videos(sound_source_video_id);
create index if not exists videos_public_created_idx on public.videos(created_at desc) where removed_at is null;

create table if not exists public.owner_sessions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  session_id uuid not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.owner_sessions enable row level security;
revoke all on public.owner_sessions from anon, authenticated;
grant all on public.owner_sessions to service_role;

-- Public feed queries can only see videos that have not been removed.
drop policy if exists "Signed-in users read videos" on public.videos;
create policy "Signed-in users read active videos" on public.videos
  for select to authenticated using (removed_at is null);

-- A banned account cannot upload, even if it still has an old access token.
drop policy if exists "Users post own videos" on public.videos;
create policy "Active users post own videos" on public.videos
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and video_url is null
    and demo_username is null
    and storage_path like (select auth.uid())::text || '/%'
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.is_banned = false
    )
  );

-- Banned users cannot interact with public content.
drop policy if exists "Users write own comments" on public.comments;
create policy "Active users write own comments" on public.comments
  for insert to authenticated with check (
    user_id = (select auth.uid()) and exists (
      select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_banned = false
    )
  );
drop policy if exists "Users add own likes" on public.likes;
create policy "Active users add own likes" on public.likes
  for insert to authenticated with check (
    user_id = (select auth.uid()) and exists (
      select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_banned = false
    )
  );

-- Never allow client-side writes to moderation flags.
revoke update (is_verified, is_banned) on public.profiles from authenticated, anon;
revoke update (removed_at, sound_source_video_id, sound_name) on public.videos from authenticated, anon;
grant select on public.owner_sessions to service_role;

-- Per-account lockout for repeated owner-code guesses.
create table if not exists public.owner_login_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.owner_login_attempts enable row level security;
revoke all on public.owner_login_attempts from anon, authenticated;
grant all on public.owner_login_attempts to service_role;

-- Prevent banned accounts from uploading media into private storage buckets.
drop policy if exists "Users add own uploads" on storage.objects;
create policy "Active users add own uploads" on storage.objects
  for insert to authenticated with check (
    bucket_id in ('videos', 'avatars')
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_banned = false)
  );
