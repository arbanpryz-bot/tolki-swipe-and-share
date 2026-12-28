-- Enforce private creator video visibility while keeping profile and
-- follower/following lists discoverable as requested.
drop policy if exists "Signed-in users read videos" on public.videos;
create policy "Signed-in users read videos"
on public.videos for select to authenticated
using (
  user_id is null
  or user_id = auth.uid()
  or exists (
    select 1
    from public.profiles p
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
);
