-- ZeeT Net (Android only): Bluetooth messages between nearby gang members, passed phone to phone with no internet.
-- The server only holds each phone's PUBLIC key and hands a phone its gang list. Messages never touch the server.

create table if not exists public.zt_net_keys (
  user_id uuid primary key references public.zt_profiles(id) on delete cascade,
  pub text not null check (pub ~ '^[A-Za-z0-9+/=_-]{40,64}$'),
  updated_at timestamptz not null default now()
);
alter table public.zt_net_keys enable row level security; -- no direct access: only the functions below

-- one-time setup code: the web app makes it, the Android app trades it in (good for 2 minutes, once)
create table if not exists public.zt_net_codes (
  code text primary key,
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '2 minutes'
);
alter table public.zt_net_codes enable row level security;

create or replace function public.zt_net_handoff() returns text
language plpgsql security definer set search_path = public as $$
declare c text := encode(extensions.gen_random_bytes(18), 'hex');
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from zt_net_codes where expires_at < now() or user_id = auth.uid();
  insert into zt_net_codes (code, user_id) values (c, auth.uid());
  return c;
end $$;

-- the Android app: trade the code + this phone's public key for "who am I" and my gang's public keys
create or replace function public.zt_net_redeem(p_code text, p_pub text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  delete from zt_net_codes where code = p_code and expires_at > now() returning user_id into uid;
  if uid is null then raise exception 'code expired, open ZeeT Net from the app again'; end if;
  insert into zt_net_keys (user_id, pub) values (uid, p_pub)
    on conflict (user_id) do update set pub = excluded.pub, updated_at = now();
  return jsonb_build_object(
    'me', (select jsonb_build_object('id', p.id, 'name', p.display_name) from zt_profiles p where p.id = uid),
    'gang', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name, 'avatar', p.avatar, 'pub', k.pub) order by p.display_name)
      from zt_friends f
      join zt_profiles p on p.id = case when f.from_id = uid then f.to_id else f.from_id end
      join zt_net_keys k on k.user_id = p.id
      where f.status = 'accepted' and uid in (f.from_id, f.to_id) and not zt_is_blocked(uid, p.id)), '[]'));
end $$;

-- how many of my gang have set up ZeeT Net (for the card in the app)
create or replace function public.zt_net_gang_count() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from zt_friends f join zt_net_keys k on k.user_id = case when f.from_id = auth.uid() then f.to_id else f.from_id end
  where f.status = 'accepted' and auth.uid() in (f.from_id, f.to_id) $$;

revoke all on function public.zt_net_handoff(), public.zt_net_redeem(text, text), public.zt_net_gang_count() from public;
grant execute on function public.zt_net_handoff(), public.zt_net_gang_count() to authenticated;
grant execute on function public.zt_net_redeem(text, text) to anon, authenticated;
select cron.schedule('zt-net-codes', '17 * * * *', $$delete from public.zt_net_codes where expires_at < now()$$);
