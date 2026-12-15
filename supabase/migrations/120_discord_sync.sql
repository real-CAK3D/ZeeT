-- ZeeT <-> ZeeT Chat (Discord) sync, all through ZeeT Bot's key:
--  * ideas (zt_ideas) <-> the suggestions forum, both ways (ideas are already public in the app)
--  * bug tickets <-> the bug-reports forum, both ways. Only the subject and the reporter's own words
--    go to Discord, never device info, errors or screenshots. Only bugs from now on.
--  * Discord scheduled events show in the app (zt_live_events)
--  * Discord mini-games: one go per game every 7 days (zt_bot_use)

create table if not exists public.zt_discord_links (
  kind text not null check (kind in ('idea', 'bug')),
  ref_id bigint not null,
  thread_id text not null unique,
  state text,                       -- last stage/status we showed on Discord
  primary key (kind, ref_id));
alter table public.zt_discord_links enable row level security;

-- bugs from before this point stay private
create table if not exists public.zt_discord_sync_from (id int primary key default 1 check (id = 1), bugs_after timestamptz not null default now());
insert into public.zt_discord_sync_from (id) values (1) on conflict do nothing;
alter table public.zt_discord_sync_from enable row level security;

-- what the bot should post or update
create or replace function public.zt_bot_outbox(p_key text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  return jsonb_build_object(
    'new_ideas', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'body', i.body, 'by', p.display_name, 'stage', i.stage) order by i.id)
      from zt_ideas i join zt_profiles p on p.id = i.user_id
      where i.stage <> 'nope' and not exists (select 1 from zt_discord_links l where l.kind = 'idea' and l.ref_id = i.id)), '[]'),
    'new_bugs', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.subject, 'body',
        (select m.body from zt_ticket_msgs m where m.ticket_id = t.id and not m.internal and not m.system order by m.id limit 1),
        'by', coalesce(p.display_name, 'someone'), 'status', t.status) order by t.id)
      from zt_tickets t left join zt_profiles p on p.id = t.opener_id
      where t.kind = 'bug' and t.created_at > (select bugs_after from zt_discord_sync_from)
        and not exists (select 1 from zt_discord_links l where l.kind = 'bug' and l.ref_id = t.id)), '[]'),
    'changed', coalesce((select jsonb_agg(jsonb_build_object('kind', l.kind, 'id', l.ref_id, 'thread', l.thread_id, 'state', s.cur))
      from zt_discord_links l
      cross join lateral (select case when l.kind = 'idea' then (select stage from zt_ideas where id = l.ref_id)
                                      else (select status from zt_tickets where id = l.ref_id) end as cur) s
      where s.cur is distinct from l.state), '[]'));
end $$;

create or replace function public.zt_bot_linked_post(p_key text, p_kind text, p_id bigint, p_thread text, p_state text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  insert into zt_discord_links (kind, ref_id, thread_id, state) values (p_kind, p_id, p_thread, p_state)
    on conflict (kind, ref_id) do update set state = excluded.state;
end $$;

-- a post made on Discord becomes an idea / bug ticket in ZeeT
create or replace function public.zt_bot_import(p_key text, p_kind text, p_discord text, p_name text, p_title text, p_body text, p_thread text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid; nm text; nid bigint;
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  if exists (select 1 from zt_discord_links where thread_id = p_thread) then return jsonb_build_object('ok', true, 'dupe', true); end if;
  select id, display_name into uid, nm from zt_profiles where discord_id = p_discord and discord_verified limit 1;
  if p_kind = 'idea' then
    if uid is null then return jsonb_build_object('ok', false, 'why', 'unlinked'); end if;
    if char_length(btrim(p_title)) < 4 then return jsonb_build_object('ok', false, 'why', 'short'); end if;
    insert into zt_ideas (user_id, title, body) values (uid, left(btrim(p_title), 80), left(coalesce(p_body, ''), 600)) returning id into nid;
  elsif p_kind = 'bug' then
    insert into zt_tickets (kind, subject, tier, opener_id, opener_name, evidence)
      values ('bug', left('Discord: ' || btrim(p_title), 120), 60, uid, coalesce(nm, 'Discord: ' || left(p_name, 40)),
              jsonb_build_object('discord', jsonb_build_object('thread', p_thread, 'user', p_discord)))
      returning id into nid;
    insert into zt_ticket_msgs (ticket_id, author_id, author_name, body)
      values (nid, uid, coalesce(nm, 'Discord: ' || left(p_name, 40)), left(coalesce(nullif(btrim(p_body), ''), p_title), 4000));
  else raise exception 'bad kind'; end if;
  insert into zt_discord_links (kind, ref_id, thread_id, state) values (p_kind, nid, p_thread, case when p_kind = 'idea' then 'caterpillar' else 'open' end);
  return jsonb_build_object('ok', true, 'id', nid);
end $$;

-- ---------- Discord events in the app ----------
create table if not exists public.zt_live_events (
  discord_id text primary key,
  title text not null check (char_length(title) <= 100),
  description text check (char_length(description) <= 1000),
  starts_at timestamptz not null,
  ends_at timestamptz,
  live boolean not null default false,
  updated_at timestamptz not null default now());
alter table public.zt_live_events enable row level security;
create policy zt_live_events_read on public.zt_live_events for select to authenticated using (true);

create or replace function public.zt_bot_events(p_key text, p_rows jsonb)
returns int language plpgsql security definer set search_path = public as $$
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  delete from zt_live_events where discord_id not in (select r->>'id' from jsonb_array_elements(p_rows) r);
  insert into zt_live_events (discord_id, title, description, starts_at, ends_at, live, updated_at)
  select r->>'id', left(r->>'title', 100), left(r->>'description', 1000), (r->>'starts_at')::timestamptz,
         nullif(r->>'ends_at', '')::timestamptz, coalesce((r->>'live')::boolean, false), now()
  from jsonb_array_elements(p_rows) r
  on conflict (discord_id) do update set title = excluded.title, description = excluded.description,
    starts_at = excluded.starts_at, ends_at = excluded.ends_at, live = excluded.live, updated_at = now();
  return (select count(*) from zt_live_events);
end $$;

-- ---------- Discord mini-games: once per game every 7 days ----------
alter table public.zt_discord_stats add column if not exists used jsonb not null default '{}';
create or replace function public.zt_bot_use(p_key text, p_discord text, p_name text, p_cmd text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare last timestamptz;
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  if p_cmd !~ '^[a-z0-9]{1,16}$' or p_discord !~ '^\d{15,22}$' then raise exception 'bad input'; end if;
  insert into zt_discord_stats (discord_id, name) values (p_discord, left(p_name, 64))
    on conflict (discord_id) do update set name = excluded.name;
  select (used->>p_cmd)::timestamptz into last from zt_discord_stats where discord_id = p_discord for update;
  if last is not null and last > now() - interval '7 days' then
    return jsonb_build_object('ok', false, 'next', last + interval '7 days');
  end if;
  update zt_discord_stats set used = used || jsonb_build_object(p_cmd, now()) where discord_id = p_discord;
  return jsonb_build_object('ok', true, 'next', now() + interval '7 days');
end $$;

revoke all on function public.zt_bot_outbox(text) from public, authenticated;
revoke all on function public.zt_bot_linked_post(text, text, bigint, text, text) from public, authenticated;
revoke all on function public.zt_bot_import(text, text, text, text, text, text, text) from public, authenticated;
revoke all on function public.zt_bot_events(text, jsonb) from public, authenticated;
revoke all on function public.zt_bot_use(text, text, text, text) from public, authenticated;
grant execute on function public.zt_bot_outbox(text) to anon;
grant execute on function public.zt_bot_linked_post(text, text, bigint, text, text) to anon;
grant execute on function public.zt_bot_import(text, text, text, text, text, text, text) to anon;
grant execute on function public.zt_bot_events(text, jsonb) to anon;
grant execute on function public.zt_bot_use(text, text, text, text) to anon;

-- ---------- Discord payouts: weekly games pay a bit more than the app's per-game Aura ----------
-- (still Aura only, never XP or levels). Max 150 a go, 300 a day.
create or replace function public.zt_bot_stat(p_key text, p_discord text, p_name text, p_kind text, p_aura int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'utc')::date; uid uuid; got int; give int := 0; s zt_discord_stats;
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  if p_discord !~ '^\d{15,22}$' or p_kind not in ('win','play','daily','event') then raise exception 'bad input'; end if;
  insert into zt_discord_stats (discord_id, name) values (p_discord, left(p_name, 64))
    on conflict (discord_id) do update set name = excluded.name;
  update zt_discord_stats set
    ws = ws + (p_kind = 'win')::int,
    games = games + (p_kind in ('win','play'))::int,
    updated_at = now()
  where discord_id = p_discord;
  select id into uid from zt_profiles where discord_id = p_discord and discord_verified limit 1;
  if uid is not null and p_aura > 0 then
    insert into zt_discord_aura (discord_id, day) values (p_discord, d) on conflict do nothing;
    select amount into got from zt_discord_aura where discord_id = p_discord and day = d for update;
    give := least(p_aura, 150, greatest(0, 300 - got));
    if give > 0 then
      update zt_discord_aura set amount = amount + give where discord_id = p_discord and day = d;
      update zt_profiles set points = points + give where id = uid;
      update zt_discord_stats set aura = aura + give where discord_id = p_discord;
    end if;
  end if;
  select * into s from zt_discord_stats where discord_id = p_discord;
  return jsonb_build_object('linked', uid is not null, 'aura', give, 'ws', s.ws, 'games', s.games, 'streak', s.streak,
    'today', coalesce((select amount from zt_discord_aura where discord_id = p_discord and day = d), 0));
end $$;

-- ---------- Play Store beta ----------
-- Closed: /beta puts you on the waitlist; admins give Beta Tester by hand.
-- Open: the first 30 (cap) who run /beta fill a short form (Google account email for the Play
-- testers list + phone) and get Beta Tester. Emails are seen only by admins through the bot.
create table if not exists public.zt_beta_state (id int primary key default 1 check (id = 1), open boolean not null default false, cap int not null default 30 check (cap between 1 and 500));
insert into public.zt_beta_state (id) values (1) on conflict do nothing;
alter table public.zt_beta_state enable row level security;

create table if not exists public.zt_beta_signups (
  discord_id text primary key,
  name text check (char_length(name) <= 64),
  profile_id uuid references public.zt_profiles (id) on delete set null,
  status text not null default 'waiting' check (status in ('waiting', 'tester')),
  google_email text check (char_length(google_email) <= 254),
  device text check (char_length(device) <= 120),
  created_at timestamptz not null default now(),
  enrolled_at timestamptz);
alter table public.zt_beta_signups enable row level security;

-- p_action: state | signup | enroll | give | remove | open | close | list
create or replace function public.zt_bot_beta(p_key text, p_discord text, p_name text, p_action text, p_email text default null, p_device text default null, p_cap int default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid; st zt_beta_state; n int; isnew boolean := false; res text := 'ok';
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  if p_discord !~ '^\d{15,22}$' then raise exception 'bad input'; end if;
  select id into uid from zt_profiles where discord_id = p_discord and discord_verified limit 1;
  select * into st from zt_beta_state where id = 1 for update;
  select count(*) into n from zt_beta_signups where status = 'tester';
  if p_action = 'signup' then
    insert into zt_beta_signups (discord_id, name, profile_id) values (p_discord, left(p_name, 64), uid)
      on conflict (discord_id) do update set name = excluded.name, profile_id = coalesce(excluded.profile_id, zt_beta_signups.profile_id)
      returning (xmax = 0) into isnew;
  elsif p_action = 'enroll' then
    if not st.open then res := 'closed';
    elsif coalesce(p_email, '') !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then res := 'bad_email';
    elsif exists (select 1 from zt_beta_signups where discord_id = p_discord and status = 'tester') then
      update zt_beta_signups set google_email = lower(btrim(p_email)), device = left(btrim(p_device), 120) where discord_id = p_discord; res := 'updated';
    elsif n >= st.cap then res := 'full';
    else
      insert into zt_beta_signups (discord_id, name, profile_id, status, google_email, device, enrolled_at)
        values (p_discord, left(p_name, 64), uid, 'tester', lower(btrim(p_email)), left(btrim(p_device), 120), now())
        on conflict (discord_id) do update set status = 'tester', google_email = excluded.google_email, device = excluded.device, enrolled_at = now();
      n := n + 1;
    end if;
  elsif p_action = 'give' then
    insert into zt_beta_signups (discord_id, name, profile_id, status, enrolled_at) values (p_discord, left(p_name, 64), uid, 'tester', now())
      on conflict (discord_id) do update set status = 'tester', enrolled_at = coalesce(zt_beta_signups.enrolled_at, now());
  elsif p_action = 'remove' then
    update zt_beta_signups set status = 'waiting' where discord_id = p_discord;
  elsif p_action = 'open' then
    update zt_beta_state set open = true, cap = coalesce(p_cap, cap) where id = 1;
  elsif p_action = 'close' then
    update zt_beta_state set open = false where id = 1;
  elsif p_action not in ('state', 'list') then raise exception 'bad action';
  end if;
  select * into st from zt_beta_state where id = 1;
  return jsonb_build_object('result', res, 'new', isnew, 'linked', uid is not null, 'open', st.open, 'cap', st.cap,
    'testers', (select count(*) from zt_beta_signups where status = 'tester'),
    'waiting', (select count(*) from zt_beta_signups where status = 'waiting'),
    'list', case when p_action = 'list' then (select coalesce(jsonb_agg(jsonb_build_object('id', discord_id, 'name', name, 'status', status,
        'email', google_email, 'device', device, 'linked', profile_id is not null) order by status desc, created_at), '[]') from zt_beta_signups) end);
end $$;
revoke all on function public.zt_bot_beta(text, text, text, text, text, text, int) from public, authenticated;
grant execute on function public.zt_bot_beta(text, text, text, text, text, text, int) to anon;
