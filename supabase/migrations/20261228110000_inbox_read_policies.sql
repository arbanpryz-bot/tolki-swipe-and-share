-- Inbox and username search require authenticated read access to public
-- profile cards and social activity rows. Existing write policies remain unchanged.
grant select on public.profiles, public.follows, public.likes, public.comments, public.saves to authenticated;

drop policy if exists "Signed-in users can discover profiles" on public.profiles;
create policy "Signed-in users can discover profiles"
on public.profiles for select to authenticated
using (true);

drop policy if exists "Signed-in users can read follower relationships" on public.follows;
create policy "Signed-in users can read follower relationships"
on public.follows for select to authenticated
using (true);

drop policy if exists "Signed-in users can read video likes" on public.likes;
create policy "Signed-in users can read video likes"
on public.likes for select to authenticated
using (true);

drop policy if exists "Signed-in users can read video comments" on public.comments;
create policy "Signed-in users can read video comments"
on public.comments for select to authenticated
using (true);

drop policy if exists "Signed-in users can read video saves" on public.saves;
create policy "Signed-in users can read video saves"
on public.saves for select to authenticated
using (true);
