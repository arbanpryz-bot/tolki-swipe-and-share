-- Explicit grants required for the authenticated client to use the new chat tables.
grant select on public.direct_conversations to authenticated;
grant select, insert on public.messages to authenticated;
grant update (seen_at) on public.messages to authenticated;
grant select, insert, update on public.inbox_reads to authenticated;
