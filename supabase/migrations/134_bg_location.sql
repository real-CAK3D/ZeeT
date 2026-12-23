-- Gang map in the background (Android app): the phone keeps your spot fresh even when ZeeT is closed or locked.
-- The web app links the phone once (one-time code, like ZeeT Net). The phone gets its own key; only its sha256 is stored.
-- It only ever updates a spot you already share: ghost mode (no row) stops it, and "nearby" stays rounded to ~1 km.
create table if not exists public.zt_loc_devices (
  key_hash text primary key,
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_at timestamptz
);
alter table public.zt_loc_devices enable row level security;

create table if not exists public.zt_loc_codes (
  code text primary key,
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '2 minutes'
);
alter table public.zt_loc_codes enable row level security;

create or replace function public.zt_loc_handoff() returns text
language plpgsql security definer set search_path = public as $$
declare c text := encode(extensions.gen_random_bytes(18), 'hex');
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from zt_loc_codes where expires_at < now() or user_id = auth.uid();
  insert into zt_loc_codes (code, user_id) values (c, auth.uid());
  return c;
end $$;

-- the phone trades the code for its own key (shown once, never stored)
create or replace function public.zt_loc_redeem(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid; k text := encode(extensions.gen_random_bytes(32), 'hex'); m text;
begin
  delete from zt_loc_codes where code = p_code and expires_at > now() returning user_id into uid;
  if uid is null then raise exception 'code expired, turn it on from the Gang map again'; end if;
  delete from zt_loc_devices where user_id = uid; -- one phone at a time
  insert into zt_loc_devices (key_hash, user_id) values (encode(extensions.digest(k, 'sha256'), 'hex'), uid);
  select case when precise then 'precise' else 'nearby' end into m from zt_locations where user_id = uid;
  return jsonb_build_object('key', k, 'mode', coalesce(m, 'off'));
end $$;

-- the phone sends its spot; answers the mode to use next time ('off' = stop, you went ghost)
create or replace function public.zt_loc_push(p_key text, p_lat double precision, p_lng double precision) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid; pr boolean;
begin
  update zt_loc_devices set last_at = now() where key_hash = encode(extensions.digest(p_key, 'sha256'), 'hex') returning user_id into uid;
  if uid is null then return 'off'; end if;
  select precise into pr from zt_locations where user_id = uid;
  if pr is null then return 'off'; end if;
  if p_lat not between -90 and 90 or p_lng not between -180 and 180 then raise exception 'bad spot'; end if;
  update zt_locations set
    lat = case when pr then round(p_lat::numeric, 5) else round(p_lat::numeric, 2) end,
    lng = case when pr then round(p_lng::numeric, 5) else round(p_lng::numeric, 2) end
    where user_id = uid;
  return case when pr then 'precise' else 'nearby' end;
end $$;

create or replace function public.zt_loc_unlink(p_key text) returns void
language sql security definer set search_path = public as $$
  delete from zt_loc_devices where key_hash = encode(extensions.digest(p_key, 'sha256'), 'hex') $$;

-- does my phone keep my spot fresh in the background?
create or replace function public.zt_loc_bg() returns timestamptz
language sql stable security definer set search_path = public as $$
  select max(coalesce(last_at, created_at)) from zt_loc_devices where user_id = auth.uid() $$;

revoke all on function public.zt_loc_handoff(), public.zt_loc_redeem(text), public.zt_loc_push(text, double precision, double precision), public.zt_loc_unlink(text), public.zt_loc_bg() from public;
grant execute on function public.zt_loc_handoff(), public.zt_loc_bg() to authenticated;
grant execute on function public.zt_loc_redeem(text), public.zt_loc_push(text, double precision, double precision), public.zt_loc_unlink(text) to anon, authenticated;
select cron.schedule('zt-loc-codes', '19 * * * *', $$delete from public.zt_loc_codes where expires_at < now()$$);
