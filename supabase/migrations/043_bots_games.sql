-- 043: ZeeT Bots, slash-command games (/infect, /potato, /bounty, /duel), custom commands.
-- Everything goes through server functions: the chat only shows what the server decided,
-- so nobody can fake a win. Games only reach people you share a gang or a room with.
-- Game aura is capped at 1,000 a day per person.

-- ---------- helpers ----------
create or replace function public.zt_game_can(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select a is not null and b is not null and a <> b and (zt_is_friend(a, b) or zt_shares_room(a, b))
$$;

create table if not exists public.zt_game_aura (user_id uuid not null references public.zt_profiles(id) on delete cascade, day date not null, amount int not null default 0, primary key (user_id, day));
alter table public.zt_game_aura enable row level security;

create or replace function public.zt_game_pay(p_user uuid, p_amount int) returns int
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'utc')::date; got int; give int;
begin
  if p_amount <= 0 then return 0; end if;
  insert into zt_game_aura (user_id, day, amount) values (p_user, d, 0) on conflict do nothing;
  select amount into got from zt_game_aura where user_id = p_user and day = d for update;
  give := least(p_amount, greatest(0, 1000 - got));
  if give > 0 then
    update zt_game_aura set amount = amount + give where user_id = p_user and day = d;
    update zt_profiles set points = points + give, points_earned = points_earned + give where id = p_user;
  end if;
  return give;
end $$;

create or replace function public.zt_game_name(p uuid) returns text
language sql stable security definer set search_path = public as $$ select coalesce((select display_name from zt_profiles where id = p), 'someone') $$;

-- tell someone about a game move: live toast + a push if they're away
create or replace function public.zt_game_ping(p_to uuid, p_title text, p_body text, p_tag text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform realtime.send(jsonb_build_object('title', p_title, 'body', p_body), 'game', 'zt-user-' || p_to, true);
  perform zt_queue_push(p_to, 'game', p_title, p_body, p_tag, '/');
end $$;

alter table public.zt_push_out drop constraint if exists zt_push_out_kind_check;
alter table public.zt_push_out add constraint zt_push_out_kind_check check (kind in ('dm', 'call', 'event', 'ticket', 'prize', 'game'));

create table if not exists public.zt_game_stats (
  user_id uuid primary key references public.zt_profiles(id) on delete cascade,
  infected int not null default 0, cured int not null default 0, vaccinated int not null default 0,
  passes int not null default 0, cooked int not null default 0,
  bounties_won int not null default 0, bounties_survived int not null default 0,
  duels_won int not null default 0, duels_lost int not null default 0);
alter table public.zt_game_stats enable row level security;
create or replace function public.zt_stat(p_user uuid, p_col text, p_n int default 1) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into zt_game_stats (user_id) values (p_user) on conflict do nothing;
  execute format('update zt_game_stats set %I = %I + $1 where user_id = $2', p_col, p_col) using p_n, p_user;
end $$;

-- ---------- ZeeT Bot ----------
create table if not exists public.zt_bots (
  owner_id uuid primary key references public.zt_profiles(id) on delete cascade,
  name text not null default 'ZeeT Bot' check (char_length(name) between 1 and 24),
  face text not null default 'bot' check (char_length(face) <= 16),
  vibe text not null default 'hype' check (vibe in ('chill', 'hype', 'savage', 'wholesome')),
  xp int not null default 0,
  created_at timestamptz not null default now());
alter table public.zt_bots enable row level security;
drop policy if exists zt_bots_read on public.zt_bots;
create policy zt_bots_read on public.zt_bots for select to authenticated using (true);

create or replace function public.zt_bot_get() returns jsonb
language plpgsql security definer set search_path = public as $$
declare b zt_bots;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into zt_bots (owner_id) values (auth.uid()) on conflict do nothing;
  select * into b from zt_bots where owner_id = auth.uid();
  return to_jsonb(b);
end $$;

create or replace function public.zt_bot_set(p_name text, p_face text, p_vibe text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform zt_bot_get();
  update zt_bots set name = coalesce(nullif(left(trim(p_name), 24), ''), name),
                     face = coalesce(nullif(left(trim(p_face), 16), ''), face),
                     vibe = coalesce(p_vibe, vibe)
  where owner_id = auth.uid();
  return zt_bot_get();
end $$;

create or replace function public.zt_bot_xp() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform zt_bot_get();
  update zt_bots set xp = xp + 5 where owner_id = auth.uid();
  return zt_bot_get();
end $$;

create table if not exists public.zt_bot_reminders (
  id bigserial primary key,
  owner_id uuid not null references public.zt_profiles(id) on delete cascade,
  due_at timestamptz not null, text text not null check (char_length(text) between 1 and 200),
  sent boolean not null default false);
create index if not exists zt_bot_reminders_due on public.zt_bot_reminders (due_at) where not sent;
alter table public.zt_bot_reminders enable row level security;

create or replace function public.zt_bot_remind(p_minutes int, p_text text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if p_minutes < 1 or p_minutes > 10080 then return jsonb_build_object('ok', false, 'reason', 'Pick between 1 minute and 7 days'); end if;
  if (select count(*) from zt_bot_reminders where owner_id = auth.uid() and not sent) >= 10 then
    return jsonb_build_object('ok', false, 'reason', 'Your bot is holding 10 reminders already');
  end if;
  insert into zt_bot_reminders (owner_id, due_at, text) values (auth.uid(), now() + make_interval(mins => p_minutes), left(trim(p_text), 200));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.zt_bot_tick() returns void
language plpgsql security definer set search_path = public as $$
declare r record; bn text;
begin
  for r in select * from zt_bot_reminders where not sent and due_at <= now() order by due_at limit 200 loop
    select name into bn from zt_bots where owner_id = r.owner_id;
    perform realtime.send(jsonb_build_object('title', coalesce(bn, 'ZeeT Bot') || ' reminder', 'body', r.text), 'bot', 'zt-user-' || r.owner_id, true);
    perform zt_queue_push(r.owner_id, 'game', coalesce(bn, 'ZeeT Bot') || ' reminder', r.text, 'remind-' || r.id, '/');
    update zt_bot_reminders set sent = true where id = r.id;
  end loop;
  delete from zt_bot_reminders where sent and due_at < now() - interval '1 day';
  delete from zt_game_log where at < now() - interval '30 days';
  perform zt_games_tick();
end $$;

-- ---------- /infect ----------
create table if not exists public.zt_infect (
  user_id uuid primary key references public.zt_profiles(id) on delete cascade,
  state text not null default 'healthy' check (state in ('healthy', 'sick', 'immune')),
  strain text, infected_by uuid, since timestamptz,
  cure_word text, immune_until timestamptz,
  last_infect timestamptz, last_vax timestamptz, last_outbreak date);
alter table public.zt_infect enable row level security;
create table if not exists public.zt_strains (
  name text primary key, patient_zero uuid references public.zt_profiles(id) on delete set null,
  cases int not null default 1, created_at timestamptz not null default now());
alter table public.zt_strains enable row level security;

create or replace function public.zt_infect_row(p uuid) returns zt_infect
language plpgsql security definer set search_path = public as $$
declare r zt_infect;
begin
  insert into zt_infect (user_id) values (p) on conflict do nothing;
  select * into r from zt_infect where user_id = p for update;
  -- sickness wears off after a day, immunity when it runs out
  if r.state = 'sick' and r.since < now() - interval '24 hours' then
    update zt_infect set state = 'healthy', strain = null, cure_word = null where user_id = p returning * into r;
  elsif r.state = 'immune' and r.immune_until < now() then
    update zt_infect set state = 'healthy', immune_until = null where user_id = p returning * into r;
  end if;
  return r;
end $$;

create or replace function public.zt_cure_word() returns text
language sql volatile as $$
  select (array['VACCINE','ANTIDOTE','PLASMA','IMMUNE','SERUM','TONIC','HEALER','REMEDY','POTION','ELIXIR','BOOSTER','ANTIBODY','MEDIC','GLOWUP','RECOVER'])[1 + floor(random() * 15)::int]
$$;
create or replace function public.zt_scramble(w text) returns text
language plpgsql volatile as $$
declare s text;
begin
  for i in 1..8 loop
    select string_agg(c, '' order by random()) into s from regexp_split_to_table(w, '') c;
    exit when s <> w;
  end loop;
  return s;
end $$;

-- ---------- /potato ----------
create table if not exists public.zt_potatoes (
  id bigserial primary key,
  holder uuid not null references public.zt_profiles(id) on delete cascade,
  started_by uuid references public.zt_profiles(id) on delete set null,
  from_id uuid, fuse_at timestamptz not null, passes int not null default 0,
  done boolean not null default false, created_at timestamptz not null default now());
create index if not exists zt_potatoes_live on public.zt_potatoes (holder) where not done;
alter table public.zt_potatoes enable row level security;

-- ---------- /bounty ----------
create table if not exists public.zt_bounties (
  id bigserial primary key,
  target uuid not null references public.zt_profiles(id) on delete cascade,
  poster uuid references public.zt_profiles(id) on delete set null,
  pot int not null check (pot between 100 and 10000),
  code int not null, hides int not null default 0,
  expires_at timestamptz not null, done boolean not null default false, winner uuid,
  created_at timestamptz not null default now());
create unique index if not exists zt_bounty_one_live on public.zt_bounties (target) where not done;
alter table public.zt_bounties enable row level security;
create table if not exists public.zt_bounty_guesses (bounty_id bigint not null references public.zt_bounties(id) on delete cascade, user_id uuid not null, at timestamptz not null default now());
alter table public.zt_bounty_guesses enable row level security;

-- ---------- /duel ----------
create table if not exists public.zt_duels (
  id bigserial primary key,
  a uuid not null references public.zt_profiles(id) on delete cascade,
  b uuid not null references public.zt_profiles(id) on delete cascade,
  a_pick text, b_pick text, a_wins int not null default 0, b_wins int not null default 0,
  expires_at timestamptz not null, done boolean not null default false, winner uuid,
  created_at timestamptz not null default now());
alter table public.zt_duels enable row level security;

-- ---------- timers: fuses blow, bounties run out, duels expire ----------
create or replace function public.zt_games_tick() returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select * from zt_potatoes where not done and fuse_at <= now() for update skip locked loop
    update zt_potatoes set done = true where id = r.id;
    perform zt_stat(r.holder, 'cooked');
    perform zt_game_ping(r.holder, 'You got cooked', 'The hot potato blew up in your hands after ' || r.passes || ' passes', 'potato-' || r.id);
  end loop;
  for r in select * from zt_bounties where not done and expires_at <= now() for update skip locked loop
    update zt_bounties set done = true, winner = r.target where id = r.id;
    update zt_profiles set points = points + r.pot where id = r.target; -- staked aura moves, none is made
    perform zt_stat(r.target, 'bounties_survived');
    perform zt_game_ping(r.target, 'You survived the bounty', 'Nobody cracked your code. The ' || r.pot || ' aura pot is yours', 'bounty-' || r.id);
  end loop;
  update zt_duels set done = true where not done and expires_at <= now();
end $$;

-- ---------- one entry point for every game command ----------
create or replace function public.zt_game_do(p_cmd text, p_target uuid, p_arg text) returns jsonb
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare me uuid := auth.uid(); my text; tn text;
        r zt_infect; t zt_infect; pot zt_potatoes; b zt_bounties; d zt_duels;
        st text; w text; n int; paid int; g int; win text;
begin
  if me is null then return jsonb_build_object('ok', false, 'text', 'Sign in first'); end if;
  if coalesce(zt_restriction(me), '') in ('ban', 'timeout') then return jsonb_build_object('ok', false, 'text', 'You can''t play right now'); end if;
  perform zt_games_tick();
  my := zt_game_name(me);
  if p_target is not null then
    if not zt_game_can(me, p_target) then return jsonb_build_object('ok', false, 'text', 'You can only play with your gang or people in your rooms'); end if;
    tn := zt_game_name(p_target);
  end if;

  -- ===== infect =====
  if p_cmd = 'outbreak' then
    r := zt_infect_row(me);
    if r.state = 'sick' then return jsonb_build_object('ok', false, 'text', 'You''re already sick. Spread it with /infect @someone'); end if;
    if r.last_outbreak = (now() at time zone 'utc')::date then return jsonb_build_object('ok', false, 'text', 'One outbreak a day. Come back tomorrow'); end if;
    st := upper(left(regexp_replace(coalesce(nullif(trim(p_arg), ''), my), '[^A-Za-z0-9]', '', 'g'), 8)) || '-' || (10 + floor(random() * 89))::int;
    w := zt_cure_word();
    update zt_infect set state = 'sick', strain = st, infected_by = null, since = now(), cure_word = w, immune_until = null, last_outbreak = (now() at time zone 'utc')::date where user_id = me;
    insert into zt_strains (name, patient_zero) values (st, me) on conflict (name) do nothing;
    return jsonb_build_object('ok', true, 'public', true, 'icon', 'biohazard', 'title', 'Outbreak!', 'text', my || ' is patient zero of strain ' || st || '. Spread it with /infect @someone');

  elsif p_cmd = 'infect' then
    if p_target is null then return jsonb_build_object('ok', false, 'text', 'Who? Try /infect @name'); end if;
    r := zt_infect_row(me);
    if r.state <> 'sick' then return jsonb_build_object('ok', false, 'text', 'You''re not sick. Start one with /outbreak'); end if;
    if r.last_infect > now() - interval '10 minutes' then return jsonb_build_object('ok', false, 'text', 'You''re out of breath. Next infect in ' || ceil(extract(epoch from (r.last_infect + interval '10 minutes' - now())) / 60) || ' min'); end if;
    t := zt_infect_row(p_target);
    if t.state = 'sick' then return jsonb_build_object('ok', false, 'text', tn || ' is already sick'); end if;
    update zt_infect set last_infect = now() where user_id = me;
    if t.state = 'immune' then
      return jsonb_build_object('ok', true, 'public', true, 'icon', 'shield', 'title', 'Blocked', 'text', tn || ' is immune. ' || my || '''s cough did nothing');
    end if;
    w := zt_cure_word();
    update zt_infect set state = 'sick', strain = r.strain, infected_by = me, since = now(), cure_word = w where user_id = p_target;
    update zt_strains set cases = cases + 1 where name = r.strain;
    perform zt_stat(me, 'infected');
    paid := zt_game_pay(me, 50);
    perform zt_game_ping(p_target, my || ' infected you', 'Strain ' || r.strain || '. Type /symptoms to find the cure', 'infect-' || p_target);
    return jsonb_build_object('ok', true, 'public', true, 'icon', 'biohazard', 'title', 'Infected', 'text', my || ' infected ' || tn || ' with ' || r.strain || '.' || case when paid > 0 then ' +' || paid || ' aura' else '' end);

  elsif p_cmd = 'symptoms' then
    r := zt_infect_row(me);
    if r.state = 'sick' then
      return jsonb_build_object('ok', true, 'icon', 'thermometer', 'title', 'You''re sick (' || r.strain || ')',
        'text', 'Unscramble the antidote to cure yourself: ' || zt_scramble(r.cure_word) || '. Then type /cure <word>. Or keep spreading it with /infect @someone');
    elsif r.state = 'immune' then
      return jsonb_build_object('ok', true, 'icon', 'shield', 'title', 'Immune', 'text', 'You''re immune for ' || ceil(extract(epoch from (r.immune_until - now())) / 60) || ' more min');
    end if;
    return jsonb_build_object('ok', true, 'icon', 'heart', 'title', 'Healthy', 'text', 'You''re healthy. Start an outbreak with /outbreak, or /vaccine @someone');

  elsif p_cmd = 'cure' then
    r := zt_infect_row(me);
    if r.state <> 'sick' then return jsonb_build_object('ok', false, 'text', 'You''re not sick'); end if;
    if upper(trim(coalesce(p_arg, ''))) <> r.cure_word then return jsonb_build_object('ok', false, 'text', 'Wrong antidote. Check /symptoms for the scramble'); end if;
    update zt_infect set state = 'immune', strain = null, cure_word = null, immune_until = now() + interval '6 hours' where user_id = me;
    perform zt_stat(me, 'cured');
    paid := zt_game_pay(me, 100);
    return jsonb_build_object('ok', true, 'public', true, 'icon', 'pill', 'title', 'Cured', 'text', my || ' cracked the antidote and is immune for 6h.' || case when paid > 0 then ' +' || paid || ' aura' else '' end);

  elsif p_cmd = 'vaccine' then
    if p_target is null then return jsonb_build_object('ok', false, 'text', 'Who? Try /vaccine @name'); end if;
    r := zt_infect_row(me);
    if r.state = 'sick' then return jsonb_build_object('ok', false, 'text', 'You''re sick. Cure yourself first'); end if;
    if r.last_vax > now() - interval '1 hour' then return jsonb_build_object('ok', false, 'text', 'One vaccine an hour'); end if;
    t := zt_infect_row(p_target);
    if t.state = 'sick' then return jsonb_build_object('ok', false, 'text', tn || ' is already sick. They need to /cure'); end if;
    update zt_infect set state = 'immune', immune_until = greatest(coalesce(immune_until, now()), now() + interval '2 hours') where user_id = p_target;
    update zt_infect set last_vax = now() where user_id = me;
    perform zt_stat(me, 'vaccinated');
    paid := zt_game_pay(me, 30);
    perform zt_game_ping(p_target, my || ' vaccinated you', 'You''re immune for 2 hours', 'vax-' || p_target);
    return jsonb_build_object('ok', true, 'public', true, 'icon', 'syringe', 'title', 'Vaccinated', 'text', my || ' vaccinated ' || tn || ' (immune 2h).' || case when paid > 0 then ' +' || paid || ' aura' else '' end);

  elsif p_cmd = 'outbreaks' then
    return jsonb_build_object('ok', true, 'icon', 'biohazard', 'title', 'Biggest outbreaks',
      'text', coalesce((select string_agg(name || ': ' || cases || ' cases (patient zero ' || zt_game_name(patient_zero) || ')', E'\n' order by cases desc)
                        from (select * from zt_strains order by cases desc limit 5) s), 'No outbreaks yet. Start one with /outbreak'));

  -- ===== potato =====
  elsif p_cmd = 'potato' then
    if p_target is null then return jsonb_build_object('ok', false, 'text', 'Who gets it? Try /potato @name'); end if;
    if exists (select 1 from zt_potatoes where not done and holder in (me, p_target)) then
      return jsonb_build_object('ok', false, 'text', 'Someone in this is already holding a potato. /pass it instead');
    end if;
    insert into zt_potatoes (holder, started_by, from_id, fuse_at) values (p_target, me, me, now() + make_interval(secs => 120 + floor(random() * 780)::int)) returning * into pot;
    perform zt_game_ping(p_target, 'Hot potato from ' || my, 'Pass it with /pass @someone before it blows!', 'potato-' || pot.id);
    return jsonb_build_object('ok', true, 'public', true, 'icon', 'flame', 'title', 'Hot potato!', 'text', my || ' tossed a hot potato to ' || tn || '. The fuse is secret (2 to 15 min). /pass @someone fast');

  elsif p_cmd = 'pass' then
    if p_target is null then return jsonb_build_object('ok', false, 'text', 'Pass to who? Try /pass @name'); end if;
    select * into pot from zt_potatoes where not done and holder = me for update;
    if pot.id is null then return jsonb_build_object('ok', false, 'text', 'You''re not holding a potato'); end if;
    if p_target = pot.from_id then return jsonb_build_object('ok', false, 'text', 'No passing it straight back'); end if;
    if exists (select 1 from zt_potatoes where not done and holder = p_target) then return jsonb_build_object('ok', false, 'text', tn || ' is already holding one'); end if;
    update zt_potatoes set holder = p_target, from_id = me, passes = passes + 1 where id = pot.id;
    perform zt_stat(me, 'passes');
    paid := zt_game_pay(me, 20);
    perform zt_game_ping(p_target, my || ' passed you the potato', 'It''s been passed ' || (pot.passes + 1) || ' times. /pass @someone!', 'potato-' || pot.id);
    return jsonb_build_object('ok', true, 'public', true, 'icon', 'flame', 'title', 'Passed', 'text', my || ' passed the potato to ' || tn || ' (pass #' || (pot.passes + 1) || ').' || case when paid > 0 then ' +' || paid || ' aura' else '' end);

  -- ===== bounty =====
  elsif p_cmd = 'bounty' then
    if p_target is null then return jsonb_build_object('ok', false, 'text', 'On who? Try /bounty @name 500'); end if;
    n := coalesce(nullif(regexp_replace(coalesce(p_arg, ''), '\D', '', 'g'), '')::int, 500);
    if n < 100 or n > 10000 then return jsonb_build_object('ok', false, 'text', 'Bounties are 100 to 10,000 aura'); end if;
    if exists (select 1 from zt_bounties where not done and target = p_target) then return jsonb_build_object('ok', false, 'text', tn || ' already has a bounty on them'); end if;
    update zt_profiles set points = points - n where id = me and points >= n;
    if not found then return jsonb_build_object('ok', false, 'text', 'Not enough aura'); end if;
    insert into zt_bounties (target, poster, pot, code, expires_at) values (p_target, me, n, 100 + floor(random() * 900)::int, now() + interval '30 minutes') returning * into b;
    perform zt_game_ping(p_target, 'Bounty on your head', my || ' put ' || n || ' aura on you. Survive 30 min (or /hide to scramble your code)', 'bounty-' || b.id);
    return jsonb_build_object('ok', true, 'public', true, 'icon', 'crosshair', 'title', 'Bounty: ' || n || ' aura', 'text', my || ' put a bounty on ' || tn || '. Crack their secret 3-digit code with /tag @' || tn || ' <guess> within 30 min');

  elsif p_cmd = 'tag' then
    if p_target is null then return jsonb_build_object('ok', false, 'text', 'Tag who? Try /tag @name 512'); end if;
    select * into b from zt_bounties where not done and target = p_target for update;
    if b.id is null then return jsonb_build_object('ok', false, 'text', 'No bounty on ' || tn); end if;
    if me = b.poster then return jsonb_build_object('ok', false, 'text', 'You posted this one. Let the gang hunt'); end if;
    if exists (select 1 from zt_bounty_guesses where bounty_id = b.id and user_id = me and at > now() - interval '20 seconds') then
      return jsonb_build_object('ok', false, 'text', 'Easy. One guess every 20 seconds');
    end if;
    n := nullif(regexp_replace(coalesce(p_arg, ''), '\D', '', 'g'), '')::int;
    if n is null or n < 100 or n > 999 then return jsonb_build_object('ok', false, 'text', 'Guess a 3-digit number (100 to 999)'); end if;
    insert into zt_bounty_guesses (bounty_id, user_id) values (b.id, me);
    if n = b.code then
      update zt_bounties set done = true, winner = me where id = b.id;
      update zt_profiles set points = points + b.pot where id = me; -- the pot is the poster's staked aura, paid in full
      perform zt_stat(me, 'bounties_won');
      perform zt_game_ping(p_target, my || ' cracked your code', 'They took the ' || b.pot || ' aura bounty', 'bounty-' || b.id);
      return jsonb_build_object('ok', true, 'public', true, 'icon', 'trophy', 'title', 'Bounty claimed', 'text', my || ' cracked ' || tn || '''s code (' || b.code || ') and took ' || b.pot || ' aura');
    end if;
    return jsonb_build_object('ok', true, 'public', true, 'icon', 'crosshair', 'title', 'Miss', 'text', n || '? ' || case when n < b.code then 'Higher.' else 'Lower.' end);

  elsif p_cmd = 'hide' then
    select * into b from zt_bounties where not done and target = me for update;
    if b.id is null then return jsonb_build_object('ok', false, 'text', 'Nobody''s hunting you'); end if;
    if b.hides >= 1 then return jsonb_build_object('ok', false, 'text', 'You already hid once'); end if;
    update zt_bounties set code = 100 + floor(random() * 900)::int, hides = hides + 1 where id = b.id;
    return jsonb_build_object('ok', true, 'public', true, 'icon', 'eye-off', 'title', 'Gone dark', 'text', my || ' hid. Their code just changed, all hints are useless now');

  -- ===== duel =====
  elsif p_cmd = 'duel' then
    if p_target is null then return jsonb_build_object('ok', false, 'text', 'Duel who? Try /duel @name'); end if;
    if exists (select 1 from zt_duels where not done and (me in (a, b) or p_target in (a, b))) then
      return jsonb_build_object('ok', false, 'text', 'Someone in this is already in a duel');
    end if;
    insert into zt_duels (a, b, expires_at) values (me, p_target, now() + interval '15 minutes') returning * into d;
    perform zt_game_ping(p_target, my || ' challenged you to a duel', 'Best of 3. /throw rock, paper or scissors', 'duel-' || d.id);
    return jsonb_build_object('ok', true, 'public', true, 'icon', 'swords', 'title', 'Duel!', 'text', my || ' vs ' || tn || ', best of 3. Both /throw rock, paper or scissors');

  elsif p_cmd = 'throw' then
    w := lower(trim(coalesce(p_arg, '')));
    w := case when w in ('r', 'rock') then 'rock' when w in ('p', 'paper') then 'paper' when w in ('s', 'scissors') then 'scissors' end;
    if w is null then return jsonb_build_object('ok', false, 'text', 'Throw rock, paper or scissors'); end if;
    select * into d from zt_duels where not done and me in (a, b) order by id desc limit 1 for update;
    if d.id is null then return jsonb_build_object('ok', false, 'text', 'You''re not in a duel. Start one with /duel @name'); end if;
    if (me = d.a and d.a_pick is not null) or (me = d.b and d.b_pick is not null) then return jsonb_build_object('ok', false, 'text', 'Already thrown. Waiting on them'); end if;
    if me = d.a then update zt_duels set a_pick = w where id = d.id returning * into d; else update zt_duels set b_pick = w where id = d.id returning * into d; end if;
    if d.a_pick is null or d.b_pick is null then
      perform zt_game_ping(case when me = d.a then d.b else d.a end, my || ' threw', 'Your move: /throw rock, paper or scissors', 'duel-' || d.id);
      return jsonb_build_object('ok', true, 'icon', 'swords', 'title', 'Locked in', 'text', 'You threw ' || w || '. Waiting on the other side');
    end if;
    win := case when d.a_pick = d.b_pick then 'tie'
                when (d.a_pick, d.b_pick) in (('rock','scissors'), ('paper','rock'), ('scissors','paper')) then 'a' else 'b' end;
    st := zt_game_name(d.a) || ' threw ' || d.a_pick || ', ' || zt_game_name(d.b) || ' threw ' || d.b_pick || '. ' ||
          case when win = 'a' then zt_game_name(d.a) || ' takes it' when win = 'b' then zt_game_name(d.b) || ' takes it' else 'Tie' end;
    update zt_duels set a_pick = null, b_pick = null,
      a_wins = a_wins + (win = 'a')::int, b_wins = b_wins + (win = 'b')::int, expires_at = now() + interval '15 minutes'
      where id = d.id returning * into d;
    st := st || ' (' || d.a_wins || '-' || d.b_wins || ')';
    if d.a_wins >= 2 or d.b_wins >= 2 then
      g := case when d.a_wins >= 2 then 1 else 2 end;
      update zt_duels set done = true, winner = case when g = 1 then d.a else d.b end where id = d.id;
      perform zt_stat(case when g = 1 then d.a else d.b end, 'duels_won');
      perform zt_stat(case when g = 1 then d.b else d.a end, 'duels_lost');
      paid := zt_game_pay(case when g = 1 then d.a else d.b end, 40);
      perform zt_game_ping(case when me = d.a then d.b else d.a end, 'Duel over', zt_game_name(case when g = 1 then d.a else d.b end) || ' won ' || greatest(d.a_wins, d.b_wins) || '-' || least(d.a_wins, d.b_wins), 'duel-' || d.id);
      return jsonb_build_object('ok', true, 'public', true, 'icon', 'trophy', 'title', zt_game_name(case when g = 1 then d.a else d.b end) || ' wins the duel',
        'text', st || '. GG' || case when paid > 0 then ' +' || paid || ' aura' else '' end);
    end if;
    perform zt_game_ping(case when me = d.a then d.b else d.a end, 'Round done', st || '. /throw again', 'duel-' || d.id);
    return jsonb_build_object('ok', true, 'public', true, 'icon', 'swords', 'title', 'Round', 'text', st || '. Next round: /throw');

  -- ===== my game status =====
  elsif p_cmd = 'games' then
    r := zt_infect_row(me);
    insert into zt_game_stats (user_id) values (me) on conflict do nothing;
    return jsonb_build_object('ok', true, 'icon', 'gamepad', 'title', 'Your games', 'text',
      'Health: ' || r.state || coalesce(' (' || r.strain || ')', '') ||
      coalesce(E'\nHolding a potato (pass #' || (select passes from zt_potatoes where not done and holder = me limit 1) || ')', '') ||
      coalesce(E'\nBounty on you: ' || (select pot from zt_bounties where not done and target = me limit 1) || ' aura', '') ||
      coalesce(E'\nIn a duel: ' || (select a_wins || '-' || b_wins from zt_duels where not done and me in (a, b) limit 1), '') ||
      (select E'\nAll time: ' || infected || ' infected, ' || cured || ' cured, ' || passes || ' passes, ' || cooked || ' cooked, ' || bounties_won || ' bounties, ' || duels_won || ' duel wins' from zt_game_stats where user_id = me) ||
      E'\nGame aura today: ' || coalesce((select amount from zt_game_aura where user_id = me and day = (now() at time zone 'utc')::date), 0) || ' / 1000');
  end if;
  return jsonb_build_object('ok', false, 'text', 'Unknown game command');
end $$;

-- ---------- custom commands ----------
create table if not exists public.zt_custom_cmds (
  id bigserial primary key,
  owner_id uuid not null references public.zt_profiles(id) on delete cascade,
  name text not null check (name ~ '^[a-z0-9]{2,16}$'),
  kind text not null default 'reply' check (kind in ('reply', 'counter')),
  template text not null check (char_length(template) between 1 and 300),
  uses int not null default 0,
  created_at timestamptz not null default now(),
  unique (owner_id, name));
alter table public.zt_custom_cmds enable row level security;
create table if not exists public.zt_cmd_counts (cmd_id bigint not null references public.zt_custom_cmds(id) on delete cascade, target uuid not null, n int not null default 0, primary key (cmd_id, target));
alter table public.zt_cmd_counts enable row level security;

create or replace function public.zt_cmd_save(p_name text, p_kind text, p_template text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare nm text := lower(trim(p_name));
begin
  if nm !~ '^[a-z0-9]{2,16}$' then return jsonb_build_object('ok', false, 'reason', 'Names are 2 to 16 letters or numbers'); end if;
  if nm = any(zt_builtin_cmds()) then return jsonb_build_object('ok', false, 'reason', '/' || nm || ' is taken by ZeeT'); end if;
  if char_length(trim(coalesce(p_template, ''))) < 1 then return jsonb_build_object('ok', false, 'reason', 'Write what it says'); end if;
  if not exists (select 1 from zt_custom_cmds where owner_id = auth.uid() and name = nm)
     and (select count(*) from zt_custom_cmds where owner_id = auth.uid()) >= 10 then
    return jsonb_build_object('ok', false, 'reason', 'You can make up to 10 commands');
  end if;
  insert into zt_custom_cmds (owner_id, name, kind, template) values (auth.uid(), nm, coalesce(p_kind, 'reply'), left(trim(p_template), 300))
  on conflict (owner_id, name) do update set kind = excluded.kind, template = excluded.template;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.zt_builtin_cmds() returns text[]
language sql immutable as $$
  select array['help','roll','flip','8ball','shrug','me','status','busy','free','aura','map','shop','bot','nudge','commands',
               'outbreak','infect','symptoms','cure','vaccine','outbreaks','potato','pass','bounty','tag','hide','duel','throw','games','make','unmake']
$$;

create or replace function public.zt_cmd_delete(p_name text) returns void
language sql security definer set search_path = public as $$
  delete from zt_custom_cmds where owner_id = auth.uid() and name = lower(trim(p_name))
$$;

-- commands you can use: yours, then your gang's
create or replace function public.zt_cmd_list() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'kind', c.kind, 'template', c.template, 'uses', c.uses,
           'mine', c.owner_id = auth.uid(), 'by', p.display_name) order by (c.owner_id = auth.uid()) desc, c.name), '[]')
  from zt_custom_cmds c join zt_profiles p on p.id = c.owner_id
  where c.owner_id = auth.uid() or zt_is_friend(auth.uid(), c.owner_id)
$$;

create or replace function public.zt_cmd_do(p_name text, p_target uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c zt_custom_cmds; out text; m text[]; lo int; hi int; cnt int; opts text[];
begin
  select * into c from zt_custom_cmds
  where name = lower(trim(p_name)) and (owner_id = me or zt_is_friend(me, owner_id))
  order by (owner_id = me) desc, created_at limit 1;
  if c.id is null then return jsonb_build_object('ok', false, 'text', 'No command called /' || lower(trim(p_name))); end if;
  if p_target is not null and not zt_game_can(me, p_target) then return jsonb_build_object('ok', false, 'text', 'Only people in your gang or rooms'); end if;
  out := c.template;
  out := replace(out, '{me}', zt_game_name(me));
  out := replace(out, '{target}', case when p_target is null then 'everyone' else zt_game_name(p_target) end);
  out := replace(out, '{coin}', case when random() < 0.5 then 'heads' else 'tails' end);
  -- {num:1-100}
  for i in 1..5 loop
    m := regexp_match(out, '\{num:(\d{1,6})-(\d{1,6})\}');
    exit when m is null;
    lo := least(m[1]::int, m[2]::int); hi := greatest(m[1]::int, m[2]::int);
    out := regexp_replace(out, '\{num:\d{1,6}-\d{1,6}\}', (lo + floor(random() * (hi - lo + 1)))::int::text);
  end loop;
  -- {pick:a|b|c}
  for i in 1..5 loop
    m := regexp_match(out, '\{pick:([^}]{1,200})\}');
    exit when m is null;
    opts := string_to_array(m[1], '|');
    out := regexp_replace(out, '\{pick:[^}]{1,200}\}', replace(opts[1 + floor(random() * array_length(opts, 1))::int], '\', '\\'));
  end loop;
  if c.kind = 'counter' then
    insert into zt_cmd_counts (cmd_id, target, n) values (c.id, coalesce(p_target, me), 1)
    on conflict (cmd_id, target) do update set n = zt_cmd_counts.n + 1 returning n into cnt;
    out := replace(out, '{count}', cnt::text);
  end if;
  update zt_custom_cmds set uses = uses + 1 where id = c.id;
  return jsonb_build_object('ok', true, 'public', true, 'icon', 'sparkles', 'title', '/' || c.name, 'text', left(out, 400));
end $$;

-- ---------- receipts: every public game card is logged, so friends' apps can check a card is real ----------
create table if not exists public.zt_game_log (
  id bigserial primary key, by_id uuid not null references public.zt_profiles(id) on delete cascade,
  title text not null, text text not null, icon text, at timestamptz not null default now());
alter table public.zt_game_log enable row level security;
drop policy if exists zt_game_log_read on public.zt_game_log;
create policy zt_game_log_read on public.zt_game_log for select to authenticated
  using (by_id = (select auth.uid()) or zt_is_friend((select auth.uid()), by_id) or zt_shares_room((select auth.uid()), by_id));

create or replace function public.zt_game_receipt(res jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare lid bigint;
begin
  if coalesce((res->>'public')::boolean, false) then
    insert into zt_game_log (by_id, title, text, icon) values (auth.uid(), coalesce(res->>'title', ''), coalesce(res->>'text', ''), res->>'icon') returning id into lid;
    return res || jsonb_build_object('log_id', lid);
  end if;
  return res;
end $$;

create or replace function public.zt_game(p_cmd text, p_target uuid default null, p_arg text default null) returns jsonb
language sql security definer set search_path = public as $$ select zt_game_receipt(zt_game_do(p_cmd, p_target, p_arg)) $$;
create or replace function public.zt_cmd_run(p_name text, p_target uuid default null) returns jsonb
language sql security definer set search_path = public as $$ select zt_game_receipt(zt_cmd_do(p_name, p_target)) $$;

-- ---------- grants ----------
do $$ declare f text; begin
  foreach f in array array['zt_game_can(uuid,uuid)','zt_game_pay(uuid,int)','zt_game_name(uuid)','zt_game_ping(uuid,text,text,text)','zt_stat(uuid,text,int)',
    'zt_bot_tick()','zt_infect_row(uuid)','zt_game_do(text,uuid,text)','zt_cmd_do(text,uuid)','zt_game_receipt(jsonb)','zt_games_tick()','zt_cure_word()','zt_scramble(text)','zt_builtin_cmds()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['zt_bot_get()','zt_bot_set(text,text,text)','zt_bot_xp()','zt_bot_remind(int,text)','zt_game(text,uuid,text)',
    'zt_cmd_save(text,text,text)','zt_cmd_delete(text)','zt_cmd_list()','zt_cmd_run(text,uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

select cron.unschedule('zt-bot-tick') where exists (select 1 from cron.job where jobname = 'zt-bot-tick');
select cron.schedule('zt-bot-tick', '* * * * *', $$select public.zt_bot_tick()$$);
