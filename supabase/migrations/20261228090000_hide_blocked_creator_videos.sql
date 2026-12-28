-- A block hides the blocked creator's videos from either side of the block.
drop policy if exists "Signed-in users read videos" on public.videos;
create policy "Signed-in users read videos"
on public.videos for select to authenticated
using (
  user_id is null
  or user_id = auth.uid()
  or (
    not exists (
      select 1 from public.blocked_accounts b
      where (b.blocker_id = auth.uid() and b.blocked_id = videos.user_id)
         or (b.blocker_id = videos.user_id and b.blocked_id = auth.uid())
    )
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
