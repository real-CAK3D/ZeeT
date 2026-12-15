-- ZeeT Chat (Discord) rewards. Called only by ZeeT Bot with its key.
-- Discord gives a little Aura (capped at 100 a day, verified links only) and never XP or levels:
-- leveling up happens in the app. W's (wins) are a Discord-only score for the server leaderboard.

create table if not exists public.zt_discord_aura (
  discord_id text not null, day date not null, amount int not null default 0,
  primary key (discord_id, day));
alter table public.zt_discord_aura enable row level security;

create table if not exists public.zt_discord_stats (
  discord_id text primary key,
  name text check (char_length(name) <= 64),
  ws int not null default 0,
  games int not null default 0,
  streak int not null default 0,
  last_daily date,
  aura bigint not null default 0,
  updated_at timestamptz not null default now());
alter table public.zt_discord_stats enable row level security;

-- kind: 'win' | 'play' | 'daily' | 'event'. Returns what happened.
create or replace function public.zt_bot_stat(p_key text, p_discord text, p_name text, p_kind text, p_aura int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'utc')::date; uid uuid; got int; give int := 0; s zt_discord_stats;
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  if p_discord !~ '^\d{15,22}$' or p_kind not in ('win','play','daily','event') then raise exception 'bad input'; end if;
  insert into zt_discord_stats (discord_id, name) values (p_discord, left(p_name, 64))
    on conflict (discord_id) do update set name = excluded.name;
  select * into s from zt_discord_stats where discord_id = p_discord for update;
  if p_kind = 'daily' then
    if s.last_daily = d then return jsonb_build_object('already', true, 'streak', s.streak); end if;
    s.streak := case when s.last_daily = d - 1 then s.streak + 1 else 1 end;
    update zt_discord_stats set streak = s.streak, last_daily = d where discord_id = p_discord;
  end if;
  update zt_discord_stats set
    ws = ws + (p_kind = 'win')::int,
    games = games + (p_kind in ('win','play'))::int,
    updated_at = now()
  where discord_id = p_discord;
  select id into uid from zt_profiles where discord_id = p_discord and discord_verified limit 1;
  if uid is not null and p_aura > 0 then
    insert into zt_discord_aura (discord_id, day) values (p_discord, d) on conflict do nothing;
    select amount into got from zt_discord_aura where discord_id = p_discord and day = d for update;
    give := least(p_aura, 50, greatest(0, 100 - got));
    if give > 0 then
      update zt_discord_aura set amount = amount + give where discord_id = p_discord and day = d;
      update zt_profiles set points = points + give where id = uid;  -- Aura only: no XP, no level
      update zt_discord_stats set aura = aura + give where discord_id = p_discord;
    end if;
  end if;
  select * into s from zt_discord_stats where discord_id = p_discord;
  return jsonb_build_object('linked', uid is not null, 'aura', give, 'ws', s.ws, 'games', s.games,
    'streak', s.streak, 'today', coalesce((select amount from zt_discord_aura where discord_id = p_discord and day = d), 0));
end $$;

create or replace function public.zt_bot_board(p_key text)
returns table (discord_id text, name text, ws int, games int, streak int)
language plpgsql security definer set search_path = public as $$
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  return query select s.discord_id, s.name, s.ws, s.games, s.streak from zt_discord_stats s
    where s.ws > 0 or s.streak > 0 order by s.ws desc, s.streak desc, s.updated_at limit 10;
end $$;

create or replace function public.zt_bot_rank(p_key text, p_discord text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s zt_discord_stats; d date := (now() at time zone 'utc')::date;
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  select * into s from zt_discord_stats where discord_id = p_discord;
  return jsonb_build_object('ws', coalesce(s.ws, 0), 'games', coalesce(s.games, 0), 'streak', coalesce(s.streak, 0),
    'aura', coalesce(s.aura, 0),
    'today', coalesce((select amount from zt_discord_aura where discord_id = p_discord and day = d), 0),
    'linked', exists (select 1 from zt_profiles where discord_id = p_discord and discord_verified),
    'place', case when s.ws > 0 then (select count(*) + 1 from zt_discord_stats x where x.ws > s.ws) end);
end $$;

-- Server Booster badge: a thank-you in the app. Cosmetic, can't be traded, no Aura, no level.
insert into public.zt_badges (key, name, art, description, votable, tradable, active, sort)
values ('zeet-booster', 'Server Booster', '/badges/c/booster.svg', 'Boosted the ZeeT Chat Discord server', false, false, true, 5)
on conflict (key) do update set art = excluded.art, description = excluded.description;

create or replace function public.zt_bot_boosters(p_key text, p_ids text[])
returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  for r in select id from zt_profiles where discord_verified and discord_id = any (p_ids) loop
    if zt_award_badge(r.id, 'zeet-booster', 'auto', null) = 'awarded' then n := n + 1; end if;
  end loop;
  return n;
end $$;

revoke all on function public.zt_bot_stat(text, text, text, text, int) from public, authenticated;
revoke all on function public.zt_bot_board(text) from public, authenticated;
revoke all on function public.zt_bot_rank(text, text) from public, authenticated;
revoke all on function public.zt_bot_boosters(text, text[]) from public, authenticated;
grant execute on function public.zt_bot_stat(text, text, text, text, int) to anon;
grant execute on function public.zt_bot_board(text) to anon;
grant execute on function public.zt_bot_rank(text, text) to anon;
grant execute on function public.zt_bot_boosters(text, text[]) to anon;
