-- TOLKI owner access through the normal signed-in Supabase key.
-- The SECURITY DEFINER helper avoids recursive profiles RLS checks.
create or replace function public.is_tolki_owner()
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
      and p.username = 'tolki'
  );
$$;

revoke all on function public.is_tolki_owner() from public;
grant execute on function public.is_tolki_owner() to authenticated;

drop policy if exists "tolki owner can read all profiles" on public.profiles;
create policy "tolki owner can read all profiles"
on public.profiles for select to authenticated
using (public.is_tolki_owner());

drop policy if exists "tolki owner can update profiles" on public.profiles;
create policy "tolki owner can update profiles"
on public.profiles for update to authenticated
using (public.is_tolki_owner())
with check (public.is_tolki_owner());

drop policy if exists "tolki owner can delete profiles" on public.profiles;
create policy "tolki owner can delete profiles"
on public.profiles for delete to authenticated
using (public.is_tolki_owner());

drop policy if exists "tolki owner can read all videos" on public.videos;
create policy "tolki owner can read all videos"
on public.videos for select to authenticated
using (public.is_tolki_owner());

drop policy if exists "tolki owner can delete videos" on public.videos;
create policy "tolki owner can delete videos"
on public.videos for delete to authenticated
using (public.is_tolki_owner());
