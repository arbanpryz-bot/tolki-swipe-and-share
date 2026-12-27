-- TOLKI: Original Audio + Owner Mode schema additions
-- Safe to run repeatedly. This migration does not create, replace, or drop
-- the existing public.profiles or public.videos tables, and does not delete data.

-- Existing Lovable Cloud profiles table: add only Owner Mode flags.
alter table public.profiles
  add column if not exists is_verified boolean not null default false,
  add column if not exists is_banned boolean not null default false;

-- Existing Lovable Cloud videos table: add only Original Audio / moderation fields.
alter table public.videos
  add column if not exists sound_source_video_id uuid,
  add column if not exists sound_name text,
  add column if not exists removed_at timestamptz;

-- Add the self-reference only if it is not already present.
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
  on public.videos(sound_source_video_id);

create index if not exists videos_public_created_idx
  on public.videos(created_at desc)
  where removed_at is null;

-- Owner sessions are server-managed and inaccessible to browser roles.
create table if not exists public.owner_sessions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  session_id uuid not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.owner_sessions enable row level security;
revoke all on public.owner_sessions from anon, authenticated;
grant all on public.owner_sessions to service_role;

-- Failed owner-code attempts and temporary lockouts are server-managed.
create table if not exists public.owner_login_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.owner_login_attempts enable row level security;
revoke all on public.owner_login_attempts from anon, authenticated;
grant all on public.owner_login_attempts to service_role;

-- Prevent browser clients from changing moderation/audio ownership fields.
revoke update (is_verified, is_banned)
  on public.profiles from anon, authenticated;

revoke update (removed_at, sound_source_video_id, sound_name)
  on public.videos from anon, authenticated;
