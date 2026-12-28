-- TOLKI: tighten owner permissions and complete comment actions.
-- This migration changes access rules only; it does not modify or remove user records.

-- Remove the broad owner policies created during earlier setup.
drop policy if exists "TOLKI owner profiles access" on public.profiles;
drop policy if exists "TOLKI owner videos access" on public.videos;

-- Remove legacy owner policies that granted permanent row-removal access.
drop policy if exists "tolki owner can delete profiles" on public.profiles;
drop policy if exists "tolki owner can delete videos" on public.videos;
drop policy if exists "arbanpryz owner can delete profiles" on public.profiles;
drop policy if exists "arbanpryz owner can delete videos" on public.videos;

-- Owner can view and update moderation fields, but cannot insert or remove rows.
drop policy if exists "TOLKI owner profiles read" on public.profiles;
create policy "TOLKI owner profiles read"
on public.profiles for select to authenticated
using (public.is_arbanpryz_owner());

drop policy if exists "TOLKI owner profiles update" on public.profiles;
create policy "TOLKI owner profiles update"
on public.profiles for update to authenticated
using (public.is_arbanpryz_owner())
with check (public.is_arbanpryz_owner());

drop policy if exists "TOLKI owner videos read" on public.videos;
create policy "TOLKI owner videos read"
on public.videos for select to authenticated
using (public.is_arbanpryz_owner());

drop policy if exists "TOLKI owner videos update" on public.videos;
create policy "TOLKI owner videos update"
on public.videos for update to authenticated
using (public.is_arbanpryz_owner())
with check (public.is_arbanpryz_owner());

grant select, update on public.profiles, public.videos to authenticated;
grant update (is_verified, is_banned) on public.profiles to authenticated;

-- Comment reads, posting, editing and owner-only removal.
alter table public.comments enable row level security;

drop policy if exists "TOLKI comments read" on public.comments;
create policy "TOLKI comments read"
on public.comments for select to authenticated using (true);

drop policy if exists "TOLKI comments insert" on public.comments;
create policy "TOLKI comments insert"
on public.comments for insert to authenticated
with check (user_id = auth.uid());

drop policy if exists "TOLKI comments update" on public.comments;
create policy "TOLKI comments update"
on public.comments for update to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "TOLKI comments remove own" on public.comments;
create policy "TOLKI comments remove own"
on public.comments for delete to authenticated
using (user_id = auth.uid());

grant select, insert, update, delete on public.comments to authenticated;

-- Comment likes support reading, liking and unliking by the signed-in user.
alter table public.comment_likes enable row level security;

drop policy if exists "TOLKI comment likes read" on public.comment_likes;
create policy "TOLKI comment likes read"
on public.comment_likes for select to authenticated using (true);

drop policy if exists "TOLKI comment likes insert own" on public.comment_likes;
create policy "TOLKI comment likes insert own"
on public.comment_likes for insert to authenticated
with check (user_id = auth.uid());

drop policy if exists "TOLKI comment likes remove own" on public.comment_likes;
create policy "TOLKI comment likes remove own"
on public.comment_likes for delete to authenticated
using (user_id = auth.uid());

grant select, insert, delete on public.comment_likes to authenticated;
