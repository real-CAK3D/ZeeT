-- v0.50: crash reports, private age check, live-room cards, gamer card anywhere on Discord.

-- 1. CRASH REPORTS: one row per distinct crash; only staff with view_stats can read them.
create table if not exists public.zt_crashes (
  sig text primary key check (char_length(sig) <= 40),
  message text not null check (char_length(message) <= 400),
  stack text check (char_length(stack) <= 4000),
  place text check (char_length(place) <= 60),
  version text check (char_length(version) <= 20),
  device text check (char_length(device) <= 120),
  hits int not null default 1,
  fixed boolean not null default false,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now());
create table if not exists public.zt_crash_hits (
  sig text not null references public.zt_crashes (sig) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  n int not null default 1,
  last_at timestamptz not null default now(),
  primary key (sig, user_id));
create index if not exists zt_crash_hits_user on public.zt_crash_hits (user_id);
alter table public.zt_crashes enable row level security;
alter table public.zt_crash_hits enable row level security;

create or replace function public.zt_crash(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); s text := left(p->>'sig', 40);
begin
  if me is null or coalesce(s, '') !~ '^[a-z0-9]{4,40}$' or coalesce(p->>'message', '') = '' then return; end if;
  -- limits: 20 different crashes a day per person, 50 repeats of one, 2000 rows overall
  if (select count(*) from zt_crash_hits where user_id = me and last_at > now() - interval '1 day') >= 20 then return; end if;
  if (select n from zt_crash_hits where user_id = me and sig = s) >= 50 then return; end if;
  if not exists (select 1 from zt_crashes where sig = s) and (select count(*) from zt_crashes) >= 2000 then return; end if;
  insert into zt_crashes (sig, message, stack, place, version, device)
    values (s, left(p->>'message', 400), left(p->>'stack', 4000), left(p->>'place', 60), left(p->>'version', 20), left(p->>'device', 120))
    on conflict (sig) do update set hits = zt_crashes.hits + 1, last_at = now(), device = excluded.device, place = excluded.place,
      fixed = zt_crashes.fixed and zt_crashes.version = excluded.version, version = excluded.version;
  insert into zt_crash_hits (sig, user_id) values (s, me) on conflict (sig, user_id) do update set n = zt_crash_hits.n + 1, last_at = now();
end $$;

create or replace function public.zt_crash_list() returns table (sig text, message text, stack text, place text, version text, device text, hits int, people bigint, fixed boolean, first_at timestamptz, last_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not zt_has_perm('view_stats') then raise exception 'not allowed'; end if;
  return query select c.sig, c.message, c.stack, c.place, c.version, c.device, c.hits,
    (select count(*) from zt_crash_hits h where h.sig = c.sig), c.fixed, c.first_at, c.last_at
    from zt_crashes c order by c.fixed, c.last_at desc limit 100;
end $$;
create or replace function public.zt_crash_fixed(p_sig text, p_on boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not zt_has_perm('view_stats') then raise exception 'not allowed'; end if;
  update zt_crashes set fixed = p_on where sig = p_sig;
end $$;

-- 2. AGE CHECK: only the age band is kept, never the birth date, and only you can read yours.
create table if not exists public.zt_ages (
  user_id uuid primary key references auth.users (id) on delete cascade,
  band text not null check (band in ('13-17', '18+')),
  checked_at timestamptz not null default now());
alter table public.zt_ages enable row level security;
create policy zt_ages_mine on public.zt_ages for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.zt_ages from authenticated, anon;

create or replace function public.zt_age_check(p_born date) returns text language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); yrs int;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if p_born is null or p_born > current_date or p_born < current_date - interval '120 years' then raise exception 'That birthday doesn''t look right'; end if;
  if exists (select 1 from zt_ages where user_id = me) then return 'ok'; end if;
  yrs := extract(year from age(current_date, p_born));
  if yrs < 13 then
    -- nobody new gets in; an existing account is closed until staff check it (the creators decide about their own team)
    if exists (select 1 from zt_profiles where id = me) and not zt_has_perm('all') then
      update zt_profiles set banned_at = now() where id = me and banned_at is null;
      insert into zt_mod_reasons (user_id, action, reason, by_name, at) values (me, 'ban', 'ZeeT is for people 13 and older. If you typed the wrong birthday, appeal below.', 'Age check', now());
    end if;
    return 'young';
  end if;
  insert into zt_ages (user_id, band) values (me, case when yrs >= 18 then '18+' else '13-17' end) on conflict do nothing;
  return 'ok';
end $$;

-- a new profile needs a passed age check
create or replace function public.zt_age_gate() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not exists (select 1 from zt_ages where user_id = new.id) then
    raise exception 'Add your birthday first. If you don''t see that step, refresh ZeeT.';
  end if;
  return new;
end $$;
create trigger zt_age_gate before insert on public.zt_profiles for each row execute function public.zt_age_gate();

-- birthdays on profiles are month + day only (the year was readable by everyone signed in)
insert into public.zt_ages (user_id, band)
  select id, case when birthday <= current_date - interval '18 years' then '18+' else '13-17' end from public.zt_profiles
  where birthday <= current_date - interval '13 years' and birthday > current_date - interval '120 years' on conflict do nothing;
create or replace function public.zt_birthday_no_year() returns trigger language plpgsql set search_path = public as $$
begin
  if new.birthday is not null then new.birthday := make_date(2000, extract(month from new.birthday)::int, extract(day from new.birthday)::int); end if;
  return new;
end $$;
create trigger zt_birthday_no_year before insert or update of birthday on public.zt_profiles for each row execute function public.zt_birthday_no_year();
update public.zt_profiles set birthday = birthday where birthday is not null;

-- 3. LIVE ROOMS: the owner turns on "Show in ZeeT Chat"; only the name, icon and head count are shared.
alter table public.zt_rooms add column if not exists share_live boolean not null default false;
grant update (share_live) on public.zt_rooms to authenticated;
create table if not exists public.zt_call_now (
  room_id uuid not null references public.zt_rooms (id) on delete cascade,
  user_id uuid not null references public.zt_profiles (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (room_id, user_id));
create index if not exists zt_call_now_user on public.zt_call_now (user_id);
alter table public.zt_call_now enable row level security;
-- in a call: ping every minute. p_room null = left
create or replace function public.zt_call_ping(p_room uuid) returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return; end if;
  delete from zt_call_now where user_id = me and (p_room is null or room_id <> p_room) or at < now() - interval '10 minutes';
  if p_room is not null and zt_my_rank(p_room) > 0 and exists (select 1 from zt_rooms where id = p_room and share_live) then
    insert into zt_call_now (room_id, user_id) values (p_room, me) on conflict (room_id, user_id) do update set at = now();
  end if;
end $$;
create or replace function public.zt_bot_live_rooms(p_key text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  return coalesce((select jsonb_agg(x) from (
    select r.code, r.name, r.emoji, r.mode, count(*)::int n from zt_rooms r join zt_call_now c on c.room_id = r.id and c.at > now() - interval '150 seconds'
    where r.share_live and not r.locked and not r.is_call and r.review_of is null and r.group_id is null
      and (r.join_deadline is null or r.join_deadline > now()) and (r.invite_expires_at is null or r.invite_expires_at > now())
      and (r.invite_max_uses is null or r.invite_uses < r.invite_max_uses)
    group by r.id order by count(*) desc limit 10) x), '[]');
end $$;

-- 4. /card: your own ZeeT gamer card, posted anywhere on Discord. Respects the same "show my…" switches as the app.
create or replace function public.zt_bot_profile(p_key text, p_discord text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  return (select jsonb_build_object('name', display_name, 'handle', handle, 'color', color, 'avatar_url', avatar_url, 'xp', xp,
      'mins_gaming', mins_gaming, 'best_streak', best_streak,
      'badges', (select count(*) from zt_user_badges b where b.user_id = p.id),
      'online', not coalesce(ghost, false) and (last_seen > now() - interval '5 minutes' or presence_at > now() - interval '3 minutes'),
      'game', case when show_game then game end, 'listening', case when show_listening then listening end,
      'streaming', case when show_streaming is not false then streaming end)
    from zt_profiles p where discord_id = p_discord and discord_verified and banned_at is null limit 1);
end $$;

revoke all on function public.zt_crash(jsonb), public.zt_crash_list(), public.zt_crash_fixed(text, boolean), public.zt_age_check(date), public.zt_call_ping(uuid) from public, anon;
grant execute on function public.zt_crash(jsonb), public.zt_crash_list(), public.zt_crash_fixed(text, boolean), public.zt_age_check(date), public.zt_call_ping(uuid) to authenticated;
revoke all on function public.zt_age_gate(), public.zt_birthday_no_year() from public, anon, authenticated;
revoke all on function public.zt_bot_live_rooms(text), public.zt_bot_profile(text, text) from public, authenticated;
grant execute on function public.zt_bot_live_rooms(text), public.zt_bot_profile(text, text) to anon;

select cron.schedule('zt-crash-tidy', '51 4 * * *', $$delete from public.zt_crashes where last_at < now() - interval '60 days'$$);
