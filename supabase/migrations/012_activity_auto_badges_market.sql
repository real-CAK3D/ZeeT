-- 012: activity tracking (who is really using ZeeT), automatic badge rules
-- (Day One, seasonal runs, anniversaries, collector) and a points market for tradable badges.

-- ======================= activity =======================
create table if not exists public.zt_activity (
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  day date not null,
  minutes int not null default 0,
  last_ping timestamptz,
  primary key (user_id, day)
);
alter table public.zt_activity enable row level security;
drop policy if exists zt_activity_sel on public.zt_activity;
create policy zt_activity_sel on public.zt_activity for select to authenticated using (user_id = auth.uid() or public.zt_has_perm('view_users'));
grant select on public.zt_activity to authenticated;

-- the app pings every 5 minutes while it is open and on screen; pings closer than 4 minutes apart don't count
create or replace function public.zt_heartbeat() returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); d date := (now() at time zone 'utc')::date;
begin
  if me is null then return; end if;
  insert into zt_activity (user_id, day, minutes, last_ping) values (me, d, 0, now())
  on conflict (user_id, day) do update set
    minutes = case when zt_activity.last_ping is null or now() - zt_activity.last_ping >= interval '4 minutes'
                   then least(zt_activity.minutes + 5, 1440) else zt_activity.minutes end,
    last_ping = case when zt_activity.last_ping is null or now() - zt_activity.last_ping >= interval '4 minutes'
                     then now() else zt_activity.last_ping end;
  update zt_profiles set last_seen = now() where id = me;
end $$;
revoke all on function public.zt_heartbeat() from anon;

-- ======================= badge rules + trading columns =======================
alter table public.zt_badges add column if not exists auto jsonb;              -- automatic award rule, see zt_auto_badges
alter table public.zt_badges add column if not exists tradable boolean not null default false;
alter table public.zt_user_badges drop constraint if exists zt_user_badges_via_check;
alter table public.zt_user_badges add constraint zt_user_badges_via_check check (via in ('vote','staff','auto','trade'));

-- the 15 limited-run badges
insert into public.zt_badges (key, name, art, description, votable, max_supply, sort, tradable, auto) values
  ('mythic','Mythic','/badges/c/mythic.png','The rarest badge in ZeeT',false,3,0,true,null),
  ('founding-crew','Founding Crew','/badges/c/founding-crew.png','Helped get ZeeT off the ground',false,10,4,true,null),
  ('launch-crew','Launch Crew','/badges/c/launch-crew.png','Joined in the first month and stuck around',false,100,5,true,
     '{"type":"early","days":30,"min_days":5,"min_minutes":120}'),
  ('early-access','Early Access','/badges/c/early-access.png','Joined in the first two weeks',false,50,6,true,
     '{"type":"early","days":14,"min_days":3,"min_minutes":60}'),
  ('season-one','Season One','/badges/c/season-one.png','Active during ZeeT''s first season',false,250,7,true,
     '{"type":"early","days":90,"min_days":15,"min_minutes":300}'),
  ('beta-pioneer','Beta Pioneer','/badges/c/beta-pioneer.png','Tested ZeeT before everyone else',false,25,8,true,null),
  ('night-mode','Night Mode','/badges/c/night-mode.png','Special night event badge',false,100,9,true,null),
  ('event-exclusive','Event Exclusive','/badges/c/event-exclusive.png','Showed up to a special event',false,100,44,true,null),
  ('holiday-special','Holiday Special','/badges/c/holiday-special.png','Hung out over the holidays',false,200,45,true,
     '{"type":"window","from":"2026-12-20","to":"2027-01-02","min_days":3}'),
  ('winter-edition','Winter Edition','/badges/c/winter-edition.png','Active this winter',false,300,46,true,
     '{"type":"window","from":"2026-12-01","to":"2027-02-28","min_days":10}'),
  ('halloween-run','Halloween Run','/badges/c/halloween-run.png','Hung out over Halloween',false,200,47,true,
     '{"type":"window","from":"2027-10-24","to":"2027-11-01","min_days":3}'),
  ('summer-vibes','Summer Vibes','/badges/c/summer-vibes.png','Active this summer',false,300,48,true,
     '{"type":"window","from":"2027-06-01","to":"2027-08-31","min_days":10}'),
  ('anniversary','Anniversary','/badges/c/anniversary.png','One year on ZeeT',false,500,49,true,
     '{"type":"age","days":365,"min_days":30}'),
  ('giveaway-winner','Giveaway Winner','/badges/c/giveaway-winner.png','Won a ZeeT giveaway',false,50,50,true,null),
  ('collector','Collector','/badges/c/collector.png','Owns 10 or more badges',false,100,51,true,
     '{"type":"collector","count":10}')
on conflict (key) do nothing;
update public.zt_badges set tradable = true where key in ('founder','og','day-one');
update public.zt_badges set max_supply = 10, description = 'One of the first real users, in launch week',
  auto = '{"type":"early","days":7,"min_days":3,"min_minutes":60}' where key = 'day-one';

-- when ZeeT "launched" (App settings → launch_date); until it's set, the first account's sign-up day
create or replace function public.zt_launch_date() returns date language sql stable security definer set search_path = public as $$
  select coalesce(nullif((select data->>'launch_date' from zt_app_config where id = 1), '')::date,
                  (select min(created_at)::date from zt_profiles), current_date) $$;

-- active days: days with at least 5 minutes of the app open
create or replace function public.zt_active_days(p_user uuid, p_from date default null, p_to date default null) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from zt_activity where user_id = p_user and minutes >= 5
    and (p_from is null or day >= p_from) and (p_to is null or day <= p_to) $$;

-- Rules (zt_badges.auto):
--   early     {days, min_days, min_minutes}  signed up within <days> of launch AND really used it; earliest sign-ups first
--   window    {from, to, min_days}           active on <min_days> days between two dates (seasonal)
--   age       {days, min_days}               account at least <days> old and active on <min_days> days
--   collector {count}                        owns at least <count> other badges
--   active    {min_days, min_minutes}        long-term regulars
-- Runs every hour. A limited run stops when its supply is gone.
create or replace function public.zt_auto_badges() returns int
language plpgsql security definer set search_path = public as $$
declare b record; u record; r jsonb; launch date := zt_launch_date(); n int := 0; res text;
begin
  for b in select * from zt_badges where active and auto is not null order by sort loop
    r := b.auto;
    for u in
      select p.id from zt_profiles p
      where not exists (select 1 from zt_user_badges ub where ub.user_id = p.id and ub.badge_key = b.key)
        and case r->>'type'
          when 'early' then p.created_at::date < launch + coalesce((r->>'days')::int, 7)
            and zt_active_days(p.id) >= coalesce((r->>'min_days')::int, 1)
            and (select coalesce(sum(minutes), 0) from zt_activity a where a.user_id = p.id) >= coalesce((r->>'min_minutes')::int, 0)
          when 'window' then zt_active_days(p.id, (r->>'from')::date, (r->>'to')::date) >= coalesce((r->>'min_days')::int, 1)
          when 'age' then p.created_at <= now() - make_interval(days => coalesce((r->>'days')::int, 365))
            and zt_active_days(p.id) >= coalesce((r->>'min_days')::int, 1)
          when 'collector' then (select count(*) from zt_user_badges ub where ub.user_id = p.id) >= coalesce((r->>'count')::int, 10)
          when 'active' then zt_active_days(p.id) >= coalesce((r->>'min_days')::int, 1)
            and (select coalesce(sum(minutes), 0) from zt_activity a where a.user_id = p.id) >= coalesce((r->>'min_minutes')::int, 0)
          else false end
      order by p.created_at
    loop
      res := zt_award_badge(u.id, b.key, 'auto', null);
      if res = 'awarded' then n := n + 1; elsif res = 'sold_out' then exit; end if;
    end loop;
  end loop;
  return n;
end $$;
revoke all on function public.zt_auto_badges() from public, anon, authenticated;
select cron.unschedule(jobid) from cron.job where jobname = 'zt-auto-badges';
select cron.schedule('zt-auto-badges', '7 * * * *', $$select public.zt_auto_badges();$$);

-- staff can run the rules now instead of waiting for the hour
create or replace function public.zt_run_badge_rules() returns int
language plpgsql security definer set search_path = public as $$
begin
  if not zt_has_perm('manage_badges') then raise exception 'Not allowed'; end if;
  perform zt_audit('badge.rules_run', '{}');
  return zt_auto_badges();
end $$;

-- save the rule + tradable flag too
create or replace function public.zt_save_badge(p jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare k text := lower(trim(p->>'key')); issued int; sup int := nullif(p->>'max_supply', '')::int;
begin
  if not zt_has_perm('manage_badges') then raise exception 'Not allowed'; end if;
  select count(*) into issued from zt_user_badges where badge_key = k;
  if sup is not null and sup < issued then raise exception 'Already % handed out: the run can''t be smaller than that', issued; end if;
  insert into zt_badges (key, name, art, description, votable, votes_needed, max_supply, active, sort, tradable, auto)
  values (k, trim(p->>'name'), p->>'art', coalesce(p->>'description', ''), coalesce((p->>'votable')::boolean, true),
          nullif(p->>'votes_needed', '')::int, sup, coalesce((p->>'active')::boolean, true), coalesce(nullif(p->>'sort', '')::int, 100),
          coalesce((p->>'tradable')::boolean, false), case when jsonb_typeof(p->'auto') = 'object' then p->'auto' end)
  on conflict (key) do update set name = excluded.name, art = excluded.art, description = excluded.description,
    votable = excluded.votable, votes_needed = excluded.votes_needed, max_supply = excluded.max_supply,
    active = excluded.active, sort = excluded.sort, tradable = excluded.tradable, auto = excluded.auto;
  perform zt_audit('badge.save', p);
  return k;
end $$;

-- ======================= the badge market =======================
create table if not exists public.zt_badge_listings (
  user_id uuid not null,
  badge_key text not null,
  price bigint not null check (price between 100 and 1000000000),
  created_at timestamptz not null default now(),
  primary key (user_id, badge_key),
  foreign key (user_id, badge_key) references public.zt_user_badges(user_id, badge_key) on delete cascade on update cascade
);
create table if not exists public.zt_badge_trades (
  id bigint generated always as identity primary key,
  badge_key text not null references public.zt_badges(key) on delete cascade on update cascade,
  serial int not null,
  seller_id uuid references public.zt_profiles(id) on delete set null,
  seller_name text,
  buyer_id uuid references public.zt_profiles(id) on delete set null,
  buyer_name text,
  price bigint not null,
  fee bigint not null default 0,
  at timestamptz not null default now()
);
create index if not exists zt_badge_trades_key on public.zt_badge_trades(badge_key, at desc);
alter table public.zt_badge_listings enable row level security;
alter table public.zt_badge_trades enable row level security;
drop policy if exists zt_badge_listings_sel on public.zt_badge_listings;
create policy zt_badge_listings_sel on public.zt_badge_listings for select to authenticated using (true);
drop policy if exists zt_badge_trades_sel on public.zt_badge_trades;
create policy zt_badge_trades_sel on public.zt_badge_trades for select to authenticated using (true);
grant select on public.zt_badge_listings, public.zt_badge_trades to authenticated;

-- put one of my badges up for sale (price null = take it off the market)
create or replace function public.zt_list_badge(p_key text, p_price bigint) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in'; end if;
  if not exists (select 1 from zt_user_badges where user_id = me and badge_key = p_key) then raise exception 'You don''t own that badge'; end if;
  if not coalesce((select tradable from zt_badges where key = p_key), false) then raise exception 'That badge can''t be traded'; end if;
  if p_price is null then delete from zt_badge_listings where user_id = me and badge_key = p_key; return; end if;
  if p_price < 100 then raise exception 'The lowest price is 100 points'; end if;
  insert into zt_badge_listings (user_id, badge_key, price) values (me, p_key, p_price)
  on conflict (user_id, badge_key) do update set price = excluded.price, created_at = now();
end $$;

-- buy a listed badge: points go to the seller (minus the market fee), the badge and its serial number move to the buyer
create or replace function public.zt_buy_badge(p_seller uuid, p_key text, p_price bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); l zt_badge_listings; bal bigint; fee bigint; pct int; ser int;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if me = p_seller then raise exception 'That''s your own badge'; end if;
  select * into l from zt_badge_listings where user_id = p_seller and badge_key = p_key for update;
  if not found then raise exception 'That badge isn''t for sale any more'; end if;
  if l.price <> p_price then raise exception 'The price changed. Take another look.'; end if;
  if exists (select 1 from zt_user_badges where user_id = me and badge_key = p_key) then raise exception 'You already have this badge'; end if;
  select points into bal from zt_profiles where id = me for update;
  if bal < l.price then raise exception 'Not enough points'; end if;
  pct := coalesce(nullif((select data->>'market_fee' from zt_app_config where id = 1), '')::int, 5);
  fee := (l.price * pct) / 100;
  delete from zt_badge_listings where user_id = p_seller and badge_key = p_key;
  update zt_user_badges set user_id = me, via = 'trade', awarded_by = null, awarded_at = now()
    where user_id = p_seller and badge_key = p_key returning serial into ser;
  update zt_profiles set points = points - l.price where id = me;
  update zt_profiles set points = points + (l.price - fee) where id = p_seller;
  insert into zt_badge_trades (badge_key, serial, seller_id, seller_name, buyer_id, buyer_name, price, fee)
  values (p_key, ser, p_seller, (select display_name || ' (@' || handle || ')' from zt_profiles where id = p_seller), me, zt_my_label(), l.price, fee);
  return jsonb_build_object('ok', true, 'serial', ser, 'balance', bal - l.price);
end $$;

revoke all on function public.zt_list_badge(text, bigint), public.zt_buy_badge(uuid, text, bigint), public.zt_run_badge_rules() from anon;
