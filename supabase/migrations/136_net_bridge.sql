-- ZeeT Net bridge: a ZeeT Net phone that has internet also passes the locked message packets it carries through here,
-- so a message can jump from one Bluetooth group to another far away. Packets are end-to-end locked; we can't read them
-- or tell who they're for. Each phone gets a relay key at setup (only its sha256 is stored). Packets are kept 24 hours.
alter table public.zt_net_keys add column if not exists relay_hash text unique;

create table if not exists public.zt_net_relay (
  id text primary key check (length(id) between 16 and 32),
  pkt text not null check (length(pkt) <= 8000 and pkt ~ '^[A-Za-z0-9_-]+$'),
  by_user uuid references public.zt_profiles(id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists zt_net_relay_at on public.zt_net_relay (at);
alter table public.zt_net_relay enable row level security; -- no direct access

create or replace function public.zt_net_redeem(p_code text, p_pub text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid; rk text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  delete from zt_net_codes where code = p_code and expires_at > now() returning user_id into uid;
  if uid is null then raise exception 'code expired, open ZeeT Net from the app again'; end if;
  insert into zt_net_keys (user_id, pub, relay_hash) values (uid, p_pub, encode(extensions.digest(rk, 'sha256'), 'hex'))
    on conflict (user_id) do update set pub = excluded.pub, relay_hash = excluded.relay_hash, updated_at = now();
  return jsonb_build_object(
    'relay', rk,
    'me', (select jsonb_build_object('id', p.id, 'name', p.display_name) from zt_profiles p where p.id = uid),
    'gang', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name, 'avatar', p.avatar, 'pub', k.pub) order by p.display_name)
      from zt_friends f
      join zt_profiles p on p.id = case when f.from_id = uid then f.to_id else f.from_id end
      join zt_net_keys k on k.user_id = p.id
      where f.status = 'accepted' and uid in (f.from_id, f.to_id) and not zt_is_blocked(uid, p.id)), '[]'));
end $$;

create or replace function public.zt_net_up(p_key text, p_ids text[], p_pkts text[]) returns int
language plpgsql security definer set search_path = public as $$
declare uid uuid; n int := 0; i int;
begin
  select user_id into uid from zt_net_keys where relay_hash = encode(extensions.digest(p_key, 'sha256'), 'hex');
  if uid is null then raise exception 'open ZeeT Net from the app again'; end if;
  if coalesce(array_length(p_ids, 1), 0) <> coalesce(array_length(p_pkts, 1), 0) or coalesce(array_length(p_ids, 1), 0) > 100 then raise exception 'bad batch'; end if;
  if (select count(*) from zt_net_relay where by_user = uid and at > now() - interval '1 hour') > 400 then return 0; end if;
  for i in 1 .. coalesce(array_length(p_ids, 1), 0) loop
    insert into zt_net_relay (id, pkt, by_user) values (p_ids[i], p_pkts[i], uid) on conflict (id) do nothing;
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;

create or replace function public.zt_net_down(p_key text, p_after timestamptz) returns table (pkt text, at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from zt_net_keys where relay_hash = encode(extensions.digest(p_key, 'sha256'), 'hex')) then raise exception 'open ZeeT Net from the app again'; end if;
  return query select r.pkt, r.at from zt_net_relay r
    where r.at > greatest(coalesce(p_after, now() - interval '24 hours'), now() - interval '24 hours') order by r.at limit 300;
end $$;

revoke all on function public.zt_net_up(text, text[], text[]), public.zt_net_down(text, timestamptz) from public;
grant execute on function public.zt_net_up(text, text[], text[]), public.zt_net_down(text, timestamptz) to anon, authenticated;
select cron.schedule('zt-net-relay', '*/30 * * * *', $$delete from public.zt_net_relay where at < now() - interval '24 hours'$$);
