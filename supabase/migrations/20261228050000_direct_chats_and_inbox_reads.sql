-- Private one-to-one chats and per-tab inbox read state.
create table if not exists public.direct_conversations (
  id uuid primary key default gen_random_uuid(),
  user_low uuid not null references public.profiles(id) on delete cascade,
  user_high uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint direct_conversations_distinct_users check (user_low <> user_high),
  constraint direct_conversations_ordered_users check (user_low < user_high),
  constraint direct_conversations_unique_pair unique (user_low, user_high)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.direct_conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
create index if not exists messages_conversation_created_idx
  on public.messages (conversation_id, created_at desc);
create index if not exists messages_unseen_idx
  on public.messages (sender_id, seen_at) where seen_at is null;

create table if not exists public.inbox_reads (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  followers_read_at timestamptz not null default 'epoch',
  activities_read_at timestamptz not null default 'epoch',
  updated_at timestamptz not null default now()
);

alter table public.direct_conversations enable row level security;
alter table public.messages enable row level security;
alter table public.inbox_reads enable row level security;

drop policy if exists "Conversation members read conversations" on public.direct_conversations;
create policy "Conversation members read conversations"
on public.direct_conversations for select to authenticated
using (auth.uid() in (user_low, user_high));

drop policy if exists "Conversation members read messages" on public.messages;
create policy "Conversation members read messages"
on public.messages for select to authenticated
using (exists (
  select 1 from public.direct_conversations c
  where c.id = conversation_id and auth.uid() in (c.user_low, c.user_high)
));

drop policy if exists "Members send own messages" on public.messages;
create policy "Members send own messages"
on public.messages for insert to authenticated
with check (
  sender_id = auth.uid()
  and exists (
    select 1 from public.direct_conversations c
    where c.id = conversation_id and auth.uid() in (c.user_low, c.user_high)
  )
);

drop policy if exists "Recipients mark messages seen" on public.messages;
create policy "Recipients mark messages seen"
on public.messages for update to authenticated
using (
  sender_id <> auth.uid()
  and exists (
    select 1 from public.direct_conversations c
    where c.id = conversation_id and auth.uid() in (c.user_low, c.user_high)
  )
)
with check (
  sender_id <> auth.uid()
  and exists (
    select 1 from public.direct_conversations c
    where c.id = conversation_id and auth.uid() in (c.user_low, c.user_high)
  )
);

drop policy if exists "Users read own inbox read state" on public.inbox_reads;
create policy "Users read own inbox read state"
on public.inbox_reads for select to authenticated using (user_id = auth.uid());

drop policy if exists "Users create own inbox read state" on public.inbox_reads;
create policy "Users create own inbox read state"
on public.inbox_reads for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "Users update own inbox read state" on public.inbox_reads;
create policy "Users update own inbox read state"
on public.inbox_reads for update to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.get_or_create_direct_conversation(p_other_user uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_low uuid;
  v_high uuid;
  v_id uuid;
begin
  if v_user is null then raise exception 'Sign in required'; end if;
  if p_other_user is null or p_other_user = v_user then raise exception 'Choose another user'; end if;
  if not exists (select 1 from public.profiles where id = p_other_user) then
    raise exception 'User not found';
  end if;
  v_low := least(v_user, p_other_user);
  v_high := greatest(v_user, p_other_user);
  insert into public.direct_conversations (user_low, user_high)
  values (v_low, v_high)
  on conflict (user_low, user_high) do update set updated_at = now()
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.get_or_create_direct_conversation(uuid) from public;
grant execute on function public.get_or_create_direct_conversation(uuid) to authenticated;

create or replace function public.touch_direct_conversation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.direct_conversations set updated_at = now() where id = new.conversation_id;
  return new;
end;
$$;
drop trigger if exists messages_touch_conversation on public.messages;
create trigger messages_touch_conversation
after insert on public.messages
for each row execute function public.touch_direct_conversation();
