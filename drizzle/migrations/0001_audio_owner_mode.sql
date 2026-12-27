-- TOLKI: additive schema for Original Audio + Owner Mode
-- Target: existing Lovable Cloud public.profiles and public.videos tables.
-- Safe to run repeatedly. Never creates, replaces, or drops profiles/videos.
-- No existing rows or media files are deleted.

-- Owner Mode profile flags expected by src/lib/owner.server.ts and data.ts.
alter table public.profiles
  add column if not exists is_verified boolean not null default false,
  add column if not exists is_banned boolean not null default false;

-- Original Audio attribution and Owner Mode moderation fields expected by data.ts.
alter table public.videos
  add column if not exists sound_source_video_id uuid,
  add column if not exists sound_name text,
  add column if not exists removed_at timestamptz;

-- A remix points to the original video. Add the FK only once.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'videos_sound_source_video_id_fkey'
      and conrelid = 'public.videos'::regclass
  ) then
    alter table public.videos
      add constraint videos_sound_source_video_id_fkey
      foreign key (sound_source_video_id)
      references public.videos(id)
      on delete set null;
  end if;
end
$$;

create index if not exists videos_sound_source_idx
  on public.videos (sound_source_video_id);

create index if not exists videos_public_created_idx
  on public.videos (created_at desc)
  where removed_at is null;

-- Server-only owner sessions. The application accesses these with supabaseAdmin.
create table if not exists public.owner_sessions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  session_id uuid not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.owner_sessions enable row level security;
revoke all on table public.owner_sessions from anon, authenticated;
grant all on table public.owner_sessions to service_role;

-- Server-only failed-code counters and temporary lockouts.
create table if not exists public.owner_login_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.owner_login_attempts enable row level security;
revoke all on table public.owner_login_attempts from anon, authenticated;
grant all on table public.owner_login_attempts to service_role;

-- Keep moderation/audio ownership fields writable only by trusted server code.
revoke update (is_verified, is_banned)
  on table public.profiles from anon, authenticated;

revoke update (removed_at, sound_source_video_id, sound_name)
  on table public.videos from anon, authenticated;
