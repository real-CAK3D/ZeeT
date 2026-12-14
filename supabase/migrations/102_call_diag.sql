-- v0.39.1: call reports. When a call link shows no video after 20 s, the app saves one short technical
-- note (connection states and route types, never IP addresses). Only the owner reads them; kept 14 days.
create table if not exists public.zt_call_diag (
  id bigserial primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  room_id uuid,
  at timestamptz not null default now(),
  info jsonb not null
);
create index if not exists zt_call_diag_at on public.zt_call_diag (at desc);
alter table public.zt_call_diag enable row level security;
-- no policies: users can't read or write the table directly, only through the function below

create or replace function public.zt_call_diag_add(p_room uuid, p_info jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or p_info is null or length(p_info::text) > 4000 then return; end if;
  if (select count(*) from zt_call_diag where user_id = auth.uid() and at > now() - interval '1 day') >= 30 then return; end if;
  insert into zt_call_diag (user_id, room_id, info) values (auth.uid(), p_room, p_info);
end $$;
revoke all on function public.zt_call_diag_add(uuid, jsonb) from public, anon;
grant execute on function public.zt_call_diag_add(uuid, jsonb) to authenticated;

select cron.schedule('zt-call-diag-tidy', '23 4 * * *', $$delete from public.zt_call_diag where at < now() - interval '14 days'$$);
