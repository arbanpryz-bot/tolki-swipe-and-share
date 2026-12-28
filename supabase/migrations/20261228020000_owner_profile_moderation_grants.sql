-- Allow the authenticated TOLKI owner to change moderation flags.
-- The RLS policy still limits these updates to the arbanpryz owner account.
-- Column names are the existing Owner Mode columns from 0001_audio_owner_mode.sql.

grant update (is_verified, is_banned)
on table public.profiles
to authenticated;

drop policy if exists "arbanpryz owner can update profiles" on public.profiles;

create policy "arbanpryz owner can update profiles"
on public.profiles
for update
to authenticated
using (public.is_arbanpryz_owner())
with check (public.is_arbanpryz_owner());
