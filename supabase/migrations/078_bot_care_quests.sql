-- Bot care side quests: once your bot is unlocked, 5 small care jobs a day (oil it + 4 picked from what's in your room),
-- a bonus for doing them all, and big one-time rewards as your lifetime count grows.
-- Oiling is checked here; the other jobs are reported by the app (they're small and capped at one claim each a day).
create table if not exists public.zt_bot_care (
  owner_id uuid not null references public.zt_profiles(id) on delete cascade,
  day date not null default current_date,
  claimed text[] not null default '{}',
  primary key (owner_id, day)
);
alter table public.zt_bot_care enable row level security;
drop policy if exists zt_bot_care_own on public.zt_bot_care;
create policy zt_bot_care_own on public.zt_bot_care for select to authenticated using (owner_id = auth.uid());
revoke insert, update, delete on public.zt_bot_care from anon, authenticated;

create table if not exists public.zt_bot_care_ms (
  owner_id uuid not null references public.zt_profiles(id) on delete cascade,
  n int not null,
  at timestamptz not null default now(),
  primary key (owner_id, n)
);
alter table public.zt_bot_care_ms enable row level security;
drop policy if exists zt_bot_care_ms_own on public.zt_bot_care_ms;
create policy zt_bot_care_ms_own on public.zt_bot_care_ms for select to authenticated using (owner_id = auth.uid());
revoke insert, update, delete on public.zt_bot_care_ms from anon, authenticated;

-- every job: id, reward, and the room things it needs (any one of them; empty = always possible)
create or replace function public.zt_bot_care_pool() returns table (id text, reward int, needs text[])
language sql immutable as $$
  values ('oil', 100, '{}'::text[]),
    ('feed_fish', 80, array['fish_tank','fish_bowl','reef_tank']),
    ('feed_snake', 80, array['snake_tank']),
    ('feed_cham', 80, array['chameleon_tank']),
    ('feed_bird', 80, array['bird_cage']),
    ('feed_cat', 80, array['robo_cat']),
    ('feed_dog', 80, array['robo_dog']),
    ('pet_cat', 60, array['robo_cat']),
    ('pet_dog', 60, array['robo_dog']),
    ('emote', 60, '{}'::text[]),
    ('fpv', 60, '{}'::text[]),
    ('visit', 100, '{}'::text[]),
    ('decorate', 60, '{}'::text[]),
    ('tv', 50, array['tv'])
$$;

-- today's 5 jobs for you: oil, then 4 others shuffled by (you, today), only ones your room can do
create or replace function public.zt_bot_care_jobs(p_uid uuid) returns text[]
language sql stable security definer set search_path = public as $$
  with have as (
    select coalesce(array_agg(distinct i->>'type'), '{}') t
    from zt_bot_home h, jsonb_array_elements(coalesce(h.layout->'items', '[]'::jsonb)) i where h.owner_id = p_uid
  ), pick as (
    select p.id from zt_bot_care_pool() p, have
    where p.id <> 'oil' and (cardinality(p.needs) = 0 or p.needs && have.t)
    order by md5(p_uid::text || current_date::text || p.id) limit 4
  )
  select array['oil'] || coalesce((select array_agg(id) from pick), '{}')
$$;
revoke all on function public.zt_bot_care_jobs(uuid) from public, anon, authenticated;

create or replace function public.zt_bot_care_total(p_uid uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(cardinality(array_remove(claimed, 'all'))), 0)::int from zt_bot_care where owner_id = p_uid
$$;
revoke all on function public.zt_bot_care_total(uuid) from public, anon, authenticated;

-- what the care panel shows
create or replace function public.zt_bot_care_today() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare jobs text[]; cl text[]; total int;
begin
  perform zt_need_bot();
  jobs := zt_bot_care_jobs(auth.uid());
  select claimed into cl from zt_bot_care where owner_id = auth.uid() and day = current_date;
  total := zt_bot_care_total(auth.uid());
  return jsonb_build_object(
    'day', current_date,
    'jobs', (select jsonb_agg(jsonb_build_object('id', p.id, 'reward', p.reward) order by array_position(jobs, p.id)) from zt_bot_care_pool() p where p.id = any(jobs)),
    'claimed', to_jsonb(coalesce(cl, '{}')),
    'bonus', 200,
    'total', total,
    'milestones', (select jsonb_agg(jsonb_build_object('n', m.n, 'reward', m.r, 'got', exists (select 1 from zt_bot_care_ms x where x.owner_id = auth.uid() and x.n = m.n)) order by m.n)
                   from (values (10, 300), (30, 800), (75, 2000), (150, 4000)) m(n, r))
  );
end $$;

-- claim a job (or 'all' once every job today is claimed)
create or replace function public.zt_bot_care_claim(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare jobs text[]; cl text[]; reward int; b zt_bots;
begin
  perform zt_need_bot();
  jobs := zt_bot_care_jobs(auth.uid());
  insert into zt_bot_care (owner_id, day) values (auth.uid(), current_date) on conflict do nothing;
  select claimed into cl from zt_bot_care where owner_id = auth.uid() and day = current_date for update;
  if p_id = any(cl) then return jsonb_build_object('ok', false, 'reason', 'Already claimed'); end if;
  if p_id = 'all' then
    if not (jobs <@ cl) then return jsonb_build_object('ok', false, 'reason', 'Finish every job first'); end if;
    reward := 200;
  else
    if not (p_id = any(jobs)) then return jsonb_build_object('ok', false, 'reason', 'Not one of today’s jobs'); end if;
    select p.reward into reward from zt_bot_care_pool() p where p.id = p_id;
    if p_id = 'oil' then
      select * into b from zt_bots where owner_id = auth.uid();
      if b.oiled_at is null or b.oiled_at < now() - interval '20 hours' then return jsonb_build_object('ok', false, 'reason', 'Oil your bot first'); end if;
    end if;
  end if;
  update zt_bot_care set claimed = claimed || p_id where owner_id = auth.uid() and day = current_date;
  update zt_profiles set points = points + reward, points_earned = points_earned + reward, xp = xp + reward / 20 where id = auth.uid();
  update zt_bots set xp = xp + 1 where owner_id = auth.uid();
  return jsonb_build_object('ok', true, 'reward', reward, 'total', zt_bot_care_total(auth.uid()));
end $$;

-- the big one-time rewards
create or replace function public.zt_bot_care_milestone(p_n int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r int;
begin
  perform zt_need_bot();
  r := case p_n when 10 then 300 when 30 then 800 when 75 then 2000 when 150 then 4000 else null end;
  if r is null then return jsonb_build_object('ok', false, 'reason', 'Unknown reward'); end if;
  if zt_bot_care_total(auth.uid()) < p_n then return jsonb_build_object('ok', false, 'reason', 'Not there yet'); end if;
  insert into zt_bot_care_ms (owner_id, n) values (auth.uid(), p_n) on conflict do nothing;
  if not found then return jsonb_build_object('ok', false, 'reason', 'Already claimed'); end if;
  update zt_profiles set points = points + r, points_earned = points_earned + r, xp = xp + r / 20 where id = auth.uid();
  perform zt_audit('bot_care_milestone', jsonb_build_object('n', p_n, 'reward', r));
  return jsonb_build_object('ok', true, 'reward', r);
end $$;

revoke all on function public.zt_bot_care_today() from public, anon;
revoke all on function public.zt_bot_care_claim(text) from public, anon;
revoke all on function public.zt_bot_care_milestone(int) from public, anon;
revoke all on function public.zt_bot_care_pool() from public, anon;
grant execute on function public.zt_bot_care_today() to authenticated;
grant execute on function public.zt_bot_care_claim(text) to authenticated;
grant execute on function public.zt_bot_care_milestone(int) to authenticated;
