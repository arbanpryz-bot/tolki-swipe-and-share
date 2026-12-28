-- Security-definer helper lets the video policy check both directions
-- without exposing another user's private block list.
create or replace function public.is_blocked_pair(p_other_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.blocked_accounts b
    where (b.blocker_id = (select auth.uid()) and b.blocked_id = p_other_user)
       or (b.blocker_id = p_other_user and b.blocked_id = (select auth.uid()))
  );
$$;
revoke all on function public.is_blocked_pair(uuid) from public;
grant execute on function public.is_blocked_pair(uuid) to authenticated;

drop policy if exists "Signed-in users read videos" on public.videos;
create policy "Signed-in users read videos"
on public.videos for select to authenticated
using (
  user_id is null
  or user_id = auth.uid()
  or (
    not public.is_blocked_pair(user_id)
    and exists (
      select 1 from public.profiles p
      where p.id = videos.user_id
        and (
          coalesce(p.private_account, false) = false
          or exists (
            select 1 from public.follows f
            where f.follower_id = auth.uid()
              and f.following_id = p.id
          )
        )
    )
  )
);
