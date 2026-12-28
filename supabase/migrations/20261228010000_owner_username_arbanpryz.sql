-- Correct TOLKI owner account username to arbanpryz.
-- This new migration supersedes the earlier tolki username policy.
create or replace function public.is_arbanpryz_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.username = 'arbanpryz'
  );
$$;

revoke all on function public.is_arbanpryz_owner() from public;
grant execute on function public.is_arbanpryz_owner() to authenticated;

drop policy if exists "tolki owner can read all profiles" on public.profiles;
drop policy if exists "tolki owner can update profiles" on public.profiles;
drop policy if exists "tolki owner can delete profiles" on public.profiles;
drop policy if exists "tolki owner can read all videos" on public.videos;
drop policy if exists "tolki owner can delete videos" on public.videos;
drop policy if exists "arbanpryz owner can read all profiles" on public.profiles;
drop policy if exists "arbanpryz owner can update profiles" on public.profiles;
drop policy if exists "arbanpryz owner can delete profiles" on public.profiles;
drop policy if exists "arbanpryz owner can read all videos" on public.videos;
drop policy if exists "arbanpryz owner can delete videos" on public.videos;

create policy "arbanpryz owner can read all profiles"
on public.profiles for select to authenticated
using (public.is_arbanpryz_owner());

create policy "arbanpryz owner can update profiles"
on public.profiles for update to authenticated
using (public.is_arbanpryz_owner())
with check (public.is_arbanpryz_owner());

create policy "arbanpryz owner can delete profiles"
on public.profiles for delete to authenticated
using (public.is_arbanpryz_owner());

create policy "arbanpryz owner can read all videos"
on public.videos for select to authenticated
using (public.is_arbanpryz_owner());

create policy "arbanpryz owner can delete videos"
on public.videos for delete to authenticated
using (public.is_arbanpryz_owner());
