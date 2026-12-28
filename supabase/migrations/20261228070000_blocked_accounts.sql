-- User-managed blocked account list.
create table if not exists public.blocked_accounts (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocked_accounts_no_self_block check (blocker_id <> blocked_id)
);
create index if not exists blocked_accounts_blocked_id_idx on public.blocked_accounts(blocked_id);
alter table public.blocked_accounts enable row level security;

drop policy if exists "Users read own blocked accounts" on public.blocked_accounts;
create policy "Users read own blocked accounts" on public.blocked_accounts
for select to authenticated using (blocker_id = auth.uid());

drop policy if exists "Users block accounts" on public.blocked_accounts;
create policy "Users block accounts" on public.blocked_accounts
for insert to authenticated with check (blocker_id = auth.uid());

drop policy if exists "Users unblock accounts" on public.blocked_accounts;
create policy "Users unblock accounts" on public.blocked_accounts
for delete to authenticated using (blocker_id = auth.uid());

grant select, insert, delete on public.blocked_accounts to authenticated;
