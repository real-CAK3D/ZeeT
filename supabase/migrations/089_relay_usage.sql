-- Call relay (TURN) budget: phones report how many bytes went through the relay, summed per month (UTC).
-- zt-turn stops handing out relay passwords at 900 GB, so the free 1,000 GB Cloudflare allowance is never passed.
create table if not exists public.zt_relay_usage (
  month date primary key,
  bytes bigint not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.zt_relay_usage enable row level security;

create or replace function public.zt_relay_add(p_bytes bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or p_bytes is null or p_bytes <= 0 then return; end if;
  insert into zt_relay_usage (month, bytes) values (date_trunc('month', now() at time zone 'utc')::date, least(p_bytes, 500000000))
  on conflict (month) do update set bytes = zt_relay_usage.bytes + excluded.bytes, updated_at = now();
end $$;

create or replace function public.zt_relay_month() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('bytes', coalesce((select bytes from zt_relay_usage where month = date_trunc('month', now() at time zone 'utc')::date), 0), 'cap', 900000000000)
$$;

revoke all on function public.zt_relay_add(bigint), public.zt_relay_month() from public, anon;
grant execute on function public.zt_relay_add(bigint), public.zt_relay_month() to authenticated;

grant execute on function public.zt_relay_month() to service_role;
