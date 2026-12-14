-- v0.40.0
--  1. Phone alerts for room chat (per-room bell + a Room chat switch) and gang requests.
--  2. Relay: each person's daily relay use (2 GB, then relayed calls go voice-only on their phone),
--     owner alerts at 50%, 75% and 90% of the monthly 900 GB stop, and relay numbers in Admin stats.
--  3. Shop prices in two currencies: epic = aura OR ZeeTCoin, legendary = ZP OR ZeeTCoin, mythic = ZP AND ZeeTCoin.
--  4. ZSX: market cycles (bull run / bear vibes / chill), sector-wide news, and auto-sell orders
--     (stop-loss and take-profit) that the 15-second tick fills.

-- ============ 1. push for room chat and gang requests ============
alter table public.zt_push_subs add column if not exists rooms boolean not null default true;
alter table public.zt_push_out drop constraint if exists zt_push_out_kind_check;
alter table public.zt_push_out add constraint zt_push_out_kind_check check (kind in ('dm','call','event','ticket','prize','game','botroom','room','gang'));

drop function if exists public.zt_push_register(text, text, text, boolean, boolean, boolean);
create or replace function public.zt_push_register(p_endpoint text, p_p256dh text, p_auth text, p_dms boolean, p_calls boolean, p_events boolean, p_rooms boolean default true)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 then raise exception 'Bad endpoint'; end if;
  insert into zt_push_subs (endpoint, user_id, p256dh, auth, dms, calls, events, rooms)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, p_dms, p_calls, p_events, coalesce(p_rooms, true))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
    dms = excluded.dms, calls = excluded.calls, events = excluded.events, rooms = excluded.rooms;
end $$;
grant execute on function public.zt_push_register(text, text, text, boolean, boolean, boolean, boolean) to authenticated;

-- a new room message pings the other members who have the room's bell on (one alert per room per 20 s, the
-- phone replaces it with the newest; nothing shows while ZeeT is open on screen)
create or replace function public.zt_room_msg_push() returns trigger language plpgsql security definer set search_path = public as $$
declare r zt_rooms; m record; body text;
begin
  select * into r from zt_rooms where id = new.room_id;
  if not found or r.is_call then return new; end if;
  -- like DM alerts: who and what kind, never the message itself
  body := coalesce(nullif(new.name, ''), 'Someone') || ' ' || case new.kind
    when 'gif' then 'sent a GIF' when 'sticker' then 'sent a sticker' when 'game' then 'started a game'
    else 'sent a message' end;
  for m in
    select rm.user_id from zt_room_members rm
    where rm.room_id = new.room_id and rm.user_id <> new.user_id and not coalesce(rm.banned, false) and coalesce(rm.notify, true)
      and exists (select 1 from zt_push_subs s where s.user_id = rm.user_id and s.rooms)
  loop
    begin
      perform zt_queue_push(m.user_id, 'room', coalesce(r.emoji || ' ', '') || r.name, body, 'room-' || r.id, '/?join=' || r.code);
    exception when others then null;  -- an alert must never stop the message
    end;
  end loop;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists zt_room_msg_push on public.zt_room_msgs;
create trigger zt_room_msg_push after insert on public.zt_room_msgs for each row execute function public.zt_room_msg_push();

create or replace function public.zt_inbox_friends() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform zt_inbox_add(new.to_id, 'gang', zt_name(new.from_id) || ' wants to join your gang', 'Tap to see the request', 'friends', new.from_id);
    begin
      perform zt_queue_push(new.to_id, 'gang', zt_name(new.from_id) || ' wants to join your gang', 'Tap to see the request', 'gang-' || new.from_id, '/?gang=1');
    exception when others then null;
    end;
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    perform zt_inbox_add(new.from_id, 'gang', zt_name(new.to_id) || ' is in your gang now', 'Say wsg!', '/?dm=' || new.to_id, new.to_id);
    begin
      perform zt_queue_push(new.from_id, 'gang', zt_name(new.to_id) || ' is in your gang now', 'Say wsg!', 'gang-' || new.to_id, '/?dm=' || new.to_id);
    exception when others then null;
    end;
  end if;
  return new;
end $$;

-- ============ 2. relay: daily per person, owner alerts ============
create table if not exists public.zt_relay_day (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  bytes bigint not null default 0,
  primary key (user_id, day)
);
alter table public.zt_relay_day enable row level security;  -- no policies: only the functions below touch it
alter table public.zt_relay_usage add column if not exists alerted int not null default 0;

drop function if exists public.zt_relay_add(bigint);
create or replace function public.zt_relay_add(p_bytes bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n bigint; mon bigint; lvl int; was int; d bigint; cap constant bigint := 900000000000; day_cap constant bigint := 2000000000; c record;
begin
  if auth.uid() is null or p_bytes is null or p_bytes <= 0 then return null; end if;
  n := least(p_bytes, 500000000);
  insert into zt_relay_usage (month, bytes) values (date_trunc('month', now() at time zone 'utc')::date, n)
  on conflict (month) do update set bytes = zt_relay_usage.bytes + excluded.bytes, updated_at = now()
  returning bytes, alerted into mon, was;
  insert into zt_relay_day (user_id, day, bytes) values (auth.uid(), (now() at time zone 'utc')::date, n)
  on conflict (user_id, day) do update set bytes = zt_relay_day.bytes + excluded.bytes
  returning bytes into d;
  -- tell the creators when the month crosses 50%, 75% and 90% of the stop
  lvl := case when mon >= cap * 0.9 then 90 when mon >= cap * 0.75 then 75 when mon >= cap * 0.5 then 50 else 0 end;
  if lvl > was then
    update zt_relay_usage set alerted = lvl where month = date_trunc('month', now() at time zone 'utc')::date;
    for c in select m.user_id from zt_role_members m join zt_roles r on r.id = m.role_id where r.key = 'creator' loop
      perform zt_queue_push(c.user_id, 'event', 'Call relay is at ' || lvl || '% this month',
        round(mon / 1e9) || ' GB of 900 GB used. At 900 GB, calls that need the relay stop until next month. Admin > Stats has the details.',
        'relay-' || lvl, '/');
    end loop;
  end if;
  return jsonb_build_object('day', d, 'day_cap', day_cap);
end $$;
grant execute on function public.zt_relay_add(bigint) to authenticated;

-- the month for everyone (and the stop), plus the caller's own use today and their daily limit
create or replace function public.zt_relay_month() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'bytes', coalesce((select bytes from zt_relay_usage where month = date_trunc('month', now() at time zone 'utc')::date), 0),
    'cap', 900000000000,
    'day', coalesce((select bytes from zt_relay_day where user_id = auth.uid() and day = (now() at time zone 'utc')::date), 0),
    'day_cap', 2000000000)
$$;

do $$ begin
  perform cron.unschedule('zt-relay-day-tidy');
exception when others then null; end $$;
select cron.schedule('zt-relay-day-tidy', '41 4 * * *', $c$delete from public.zt_relay_day where day < current_date - 60$c$);

-- Admin stats: add the relay picture (this month, the stop, last 14 days, people at their daily limit today)
create or replace function public.zt_admin_relay() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not zt_has_perm('view_stats') then raise exception 'You need the View stats permission'; end if;
  return jsonb_build_object(
    'month', coalesce((select bytes from zt_relay_usage where month = date_trunc('month', now() at time zone 'utc')::date), 0),
    'cap', 900000000000,
    'free', 1000000000000,
    'alerted', coalesce((select alerted from zt_relay_usage where month = date_trunc('month', now() at time zone 'utc')::date), 0),
    'day_cap', 2000000000,
    'over_today', (select count(*) from zt_relay_day where day = (now() at time zone 'utc')::date and bytes >= 2000000000),
    'users_today', (select count(*) from zt_relay_day where day = (now() at time zone 'utc')::date),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', g.day::date, 'bytes',
        coalesce((select sum(bytes) from zt_relay_day d where d.day = g.day::date), 0)) order by g.day), '[]'::jsonb)
      from generate_series((now() at time zone 'utc')::date - 13, (now() at time zone 'utc')::date, interval '1 day') g(day)),
    'prev', (select coalesce(jsonb_agg(jsonb_build_object('month', month, 'bytes', bytes) order by month desc), '[]'::jsonb)
      from (select month, bytes from zt_relay_usage order by month desc limit 6) x)
  );
end $$;
grant execute on function public.zt_admin_relay() to authenticated;

-- ============ 3. two-currency prices ============
alter table public.zt_shop_items add column if not exists alt_currency text;
alter table public.zt_shop_items add column if not exists alt_price bigint;
alter table public.zt_shop_items add column if not exists need_both boolean not null default false;
do $$ begin
  alter table public.zt_shop_items add constraint zt_shop_items_alt_check check (alt_currency is null or (alt_currency in ('aura','zp','zc') and alt_price > 0));
exception when duplicate_object then null; end $$;
-- epic: aura, or ZeeTCoin at a small discount (12 aura's worth per coin instead of the 10-to-1 swap)
update public.zt_shop_items set alt_currency = 'zc', alt_price = ceil(price / 12.0), need_both = false where tier = 'epic';
-- legendary: ZeeT Points, or ZeeTCoin
update public.zt_shop_items set alt_currency = 'zc', alt_price = ceil(price / 25.0), need_both = false where tier = 'legendary';
-- mythic: ZeeT Points AND ZeeTCoin together
update public.zt_shop_items set alt_currency = 'zc', alt_price = ceil(price / 100.0), need_both = true where tier = 'mythic';

drop function if exists public.zt_buy_item(text);
create or replace function public.zt_buy_item(p_item text, p_pay text default 'main') returns jsonb
language plpgsql security definer set search_path = public as $$
declare it zt_shop_items; p zt_profiles; cost bigint; parts jsonb := '[]'::jsonb; cur text;
  bal numeric; part record;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'reason', 'Not signed in'); end if;
  select * into it from zt_shop_items where id = p_item;
  if not found or not it.active then return jsonb_build_object('ok', false, 'reason', 'That item is not for sale'); end if;
  if exists (select 1 from zt_owned where user_id = auth.uid() and item_id = p_item) then
    return jsonb_build_object('ok', false, 'reason', 'You already own this');
  end if;
  select * into p from zt_profiles where id = auth.uid() for update;
  if it.req_streak is not null and p.best_streak < it.req_streak then
    return jsonb_build_object('ok', false, 'reason', 'Needs a ' || it.req_streak || ' day streak first');
  end if;
  cost := zt_item_cost(it.price, it.currency);
  if it.need_both and it.alt_currency is not null then
    parts := jsonb_build_array(jsonb_build_object('c', it.currency, 'n', cost), jsonb_build_object('c', it.alt_currency, 'n', it.alt_price));
  elsif p_pay = 'alt' and it.alt_currency is not null then
    parts := jsonb_build_array(jsonb_build_object('c', it.alt_currency, 'n', it.alt_price));
  else
    parts := jsonb_build_array(jsonb_build_object('c', it.currency, 'n', cost));
  end if;
  -- check every part first, then take them all
  for part in select x->>'c' as c, (x->>'n')::numeric as n from jsonb_array_elements(parts) x loop
    bal := case part.c when 'zp' then p.zp when 'zc' then p.zc else p.points end;
    if bal < part.n then
      return jsonb_build_object('ok', false, 'reason', 'Not enough ' || case part.c when 'zp' then 'ZeeT Points' when 'zc' then 'ZeeTCoin' else 'aura' end);
    end if;
  end loop;
  for part in select x->>'c' as c, (x->>'n')::numeric as n from jsonb_array_elements(parts) x loop
    if part.c = 'zp' then update zt_profiles set zp = zp - part.n::bigint where id = auth.uid();
    elsif part.c = 'zc' then update zt_profiles set zc = zc - part.n where id = auth.uid();
    else update zt_profiles set points = points - part.n::bigint where id = auth.uid(); end if;
  end loop;
  update zt_profiles set flair = jsonb_set(flair, array[it.slot], to_jsonb(it.id)) where id = auth.uid();
  insert into zt_owned(user_id, item_id) values (auth.uid(), p_item);
  return jsonb_build_object('ok', true, 'paid', parts, 'currency', parts->0->>'c', 'cost', (parts->0->>'n')::numeric);
end $$;
grant execute on function public.zt_buy_item(text, text) to authenticated;

-- ============ 4. ZSX: cycles, sector news, auto-sell ============
alter table public.zt_zsx_state add column if not exists cycle text not null default 'chill';
alter table public.zt_zsx_state add column if not exists cycle_until timestamptz;

create table if not exists public.zt_stock_orders (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  ticker text not null,
  kind text not null check (kind in ('stop','take')),
  trigger_price numeric(14,2) not null check (trigger_price > 0),
  shares int not null check (shares > 0),
  created_at timestamptz not null default now()
);
create index if not exists zt_stock_orders_ticker on public.zt_stock_orders(ticker);
create index if not exists zt_stock_orders_user on public.zt_stock_orders(user_id);
alter table public.zt_stock_orders enable row level security;
drop policy if exists zt_stock_orders_sel on public.zt_stock_orders;
create policy zt_stock_orders_sel on public.zt_stock_orders for select to authenticated using (user_id = auth.uid());
grant select on public.zt_stock_orders to authenticated;

-- a renamed ticker keeps its orders too
create or replace function public.zt_company_renamed() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.ticker <> old.ticker then
    update zt_stock_candles set ticker = new.ticker where ticker = old.ticker;
    update zt_stock_news set ticker = new.ticker where ticker = old.ticker;
    update zt_stock_divs set ticker = new.ticker where ticker = old.ticker;
    update zt_stock_orders set ticker = new.ticker where ticker = old.ticker;
  end if;
  return new;
end $$;

-- the trade itself, for a given person (the tick uses it to fill auto-sells). Not callable from the app.
create or replace function public.zt_trade_stock_as(p_user uuid, p_ticker text, p_side text, p_shares int, p_expect numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := p_user; c zt_companies; h zt_holdings; bal numeric; p numeric; p0 numeric; gross numeric := 0; i int;
  total numeric; fee numeric; owner_cut numeric; lim int; cap numeric; flo numeric;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if p_side not in ('buy','sell') then raise exception 'Buy or sell?'; end if;
  select * into c from zt_companies where ticker = upper(p_ticker) for update;
  if not found then raise exception 'No company with that ticker'; end if;
  lim := case when c.house then 500 else 100 end;
  if p_shares is null or p_shares < 1 or p_shares > lim then raise exception 'Trade 1 to % shares at a time', lim; end if;
  c := zt_stock_roll(c);
  if p_expect is not null and abs(c.price - p_expect) > p_expect * 0.05 then raise exception 'The price moved. Take another look'; end if;
  p := c.price; p0 := c.price;
  cap := coalesce(c.fair, p) * 1.35; flo := greatest(1, coalesce(c.fair, p) / 1.35);
  if p_side = 'buy' then
    for i in 1..p_shares loop gross := gross + p; p := least(greatest(cap, p0), p * (1 + c.depth)); end loop;
    fee := round(greatest(0.01, gross * 0.02), 2); total := round(gross, 2) + fee;
    select zc into bal from zt_profiles where id = me for update;
    if bal < total then raise exception 'Not enough ZeeTCoin for that many shares'; end if;
    update zt_profiles set zc = zc - total where id = me;
    insert into zt_holdings (user_id, ticker, shares, cost) values (me, c.ticker, p_shares, total)
      on conflict (user_id, ticker) do update set shares = zt_holdings.shares + excluded.shares, cost = zt_holdings.cost + excluded.cost;
    update zt_companies set shares_out = shares_out + p_shares where ticker = c.ticker;
  else
    select * into h from zt_holdings where user_id = me and ticker = c.ticker for update;
    if not found or h.shares < p_shares then raise exception 'You don''t have that many shares'; end if;
    for i in 1..p_shares loop p := greatest(least(flo, p0), p / (1 + c.depth)); gross := gross + p; end loop;
    fee := round(greatest(0.01, gross * 0.02), 2); total := greatest(0, round(gross, 2) - fee);
    update zt_profiles set zc = zc + total where id = me;
    update zt_holdings set shares = shares - p_shares, cost = case when shares = p_shares then 0 else round(cost - (cost * p_shares / shares), 2) end where user_id = me and ticker = c.ticker;
    delete from zt_holdings where user_id = me and ticker = c.ticker and shares = 0;
    update zt_companies set shares_out = greatest(0, shares_out - p_shares) where ticker = c.ticker;
  end if;
  if c.owner_id is not null and c.owner_id <> me then
    owner_cut := round(fee / 4, 2);
    if owner_cut > 0 then
      update zt_profiles set zc = zc + owner_cut where id = c.owner_id;
      update zt_companies set fees_earned = fees_earned + owner_cut where ticker = c.ticker;
    end if;
  end if;
  p := round(p, 2);
  update zt_companies set price = p, fair = coalesce(fair, p0) * power(p / p0, 0.3), high = greatest(high, p), low = least(low, p), volume = volume + p_shares where ticker = c.ticker;
  insert into zt_stock_trades (ticker, user_id, side, shares, price, total) values (c.ticker, me, p_side, p_shares, p, total);
  perform zt_candle_put(c.ticker, p, p_shares);
  return jsonb_build_object('ok', true, 'price', p, 'total', total, 'fee', fee);
end $$;
revoke all on function public.zt_trade_stock_as(uuid, text, text, int, numeric) from public, anon, authenticated;

create or replace function public.zt_trade_stock(p_ticker text, p_side text, p_shares int, p_expect numeric) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  return zt_trade_stock_as(auth.uid(), p_ticker, p_side, p_shares, p_expect);
end $$;

-- set an auto-sell: 'stop' sells when the price falls to the trigger, 'take' when it rises to it
create or replace function public.zt_stock_order_set(p_ticker text, p_kind text, p_trigger numeric, p_shares int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c zt_companies; h zt_holdings; oid bigint;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if p_kind not in ('stop','take') then raise exception 'Pick stop-loss or take-profit'; end if;
  select * into c from zt_companies where ticker = upper(p_ticker);
  if not found then raise exception 'No company with that ticker'; end if;
  select * into h from zt_holdings where user_id = me and ticker = c.ticker;
  if not found or h.shares < 1 then raise exception 'You need shares first'; end if;
  if p_shares is null or p_shares < 1 or p_shares > h.shares then raise exception 'You have % shares', h.shares; end if;
  if p_trigger is null or p_trigger <= 0 then raise exception 'Pick a price'; end if;
  if p_kind = 'stop' and p_trigger >= c.price then raise exception 'A stop-loss has to be under the price now (%)', c.price; end if;
  if p_kind = 'take' and p_trigger <= c.price then raise exception 'A take-profit has to be over the price now (%)', c.price; end if;
  if (select count(*) from zt_stock_orders where user_id = me) >= 10 then raise exception 'You can have 10 auto-sells at once'; end if;
  insert into zt_stock_orders (user_id, ticker, kind, trigger_price, shares) values (me, c.ticker, p_kind, round(p_trigger, 2), p_shares) returning id into oid;
  return jsonb_build_object('ok', true, 'id', oid);
end $$;
create or replace function public.zt_stock_order_cancel(p_id bigint) returns void
language sql security definer set search_path = public as $$
  delete from zt_stock_orders where id = p_id and user_id = auth.uid()
$$;
grant execute on function public.zt_stock_order_set(text, text, numeric, int), public.zt_stock_order_cancel(bigint) to authenticated;

create or replace function public.zt_sector_headline(p_sector text, p_up boolean) returns text language sql volatile as $$
  select case when p_up then (array[
    p_sector || ' stocks are popping off today',
    'Everyone wants in on ' || lower(p_sector) || ' right now',
    'Big news lifts the whole ' || lower(p_sector) || ' crew',
    p_sector || ' is the main character on the ZSX today'
  ])[1 + floor(random() * 4)::int] else (array[
    p_sector || ' stocks take a hit today',
    'A rough patch for the whole ' || lower(p_sector) || ' crew',
    'Traders are dumping ' || lower(p_sector) || ' for now',
    p_sector || ' cools off after a hype week'
  ])[1 + floor(random() * 4)::int] end
$$;

create or replace function public.zt_zsx_tick() returns void
language plpgsql security definer set search_path = public as $$
declare
  st zt_zsx_state; c record; ticks constant numeric := 5760; kappa constant numeric := 0.0015;
  zm double precision; zi double precision; zf double precision; sig numeric; lp numeric; lf numeric; lb numeric;
  jump numeric; sh int; act int; flow numeric; v_mood numeric; v_idx numeric; up boolean; np numeric; nf numeric;
  v_cycle numeric; v_sector text; v_sjump numeric := 0; o record; got int; r jsonb;
begin
  select * into st from zt_zsx_state where id = 1 for update;
  if st.last_tick is not null and st.last_tick > now() - interval '10 seconds' then return; end if;
  update zt_companies set open_price = price, high = price, low = price, volume = 0, open_day = current_date where open_day < current_date;
  if st.day < current_date then
    st.idx_open := st.idx; st.idx_high := st.idx; st.idx_low := st.idx; st.day := current_date;
  end if;

  -- the market cycle: a bull run, bear vibes or chill, each lasting 3 to 9 hours
  if st.cycle_until is null or st.cycle_until < now() then
    st.cycle := case when random() < 0.35 then 'bull' when random() < 0.4 then 'bear' else 'chill' end;
    st.cycle_until := now() + make_interval(mins => 180 + floor(random() * 360)::int);
    if st.cycle <> 'chill' then
      insert into zt_stock_news (ticker, headline, move) values ('ZSX',
        case st.cycle when 'bull' then 'Bull run! The whole ZSX is vibing up' else 'Bear vibes: the ZSX is having a moment' end,
        case st.cycle when 'bull' then 0.01 else -0.01 end);
    end if;
  end if;
  v_cycle := case st.cycle when 'bull' then 0.012 when 'bear' then -0.012 else 0 end / ticks;

  select count(*) into act from zt_profiles where last_seen > now() - interval '15 minutes' and coalesce(is_test, false) = false;
  select coalesce(sum(case when side = 'buy' then total when side = 'sell' then -total else 0 end), 0) into flow
    from zt_stock_trades where not sim and user_id is not null and at > now() - interval '1 hour';
  v_mood := greatest(-0.02, least(0.02, 0.0005 * least(act, 6) + flow / 50000.0)) / ticks;
  zm := zt_gauss();

  -- now and then (about every 6 hours) one headline moves a whole sector
  if random() < 1.0 / 1440 then
    select sector into v_sector from zt_companies where house and sector is not null order by random() limit 1;
    if v_sector is not null then
      up := random() < 0.5 + (v_mood + v_cycle) * ticks * 10;
      v_sjump := (0.01 + random() * 0.015) * (case when up then 1 else -1 end);
      insert into zt_stock_news (ticker, headline, move) values ('ZSX', zt_sector_headline(v_sector, up), round(v_sjump, 4));
    end if;
  end if;

  for c in select * from zt_companies loop
    lb := ln(coalesce(c.base, c.price));
    lp := ln(c.price);
    lf := ln(coalesce(c.fair, c.price));
    zi := zt_gauss(); zf := zt_gauss();
    sig := c.vol / sqrt(ticks);
    lf := lf + c.drift / ticks + v_mood + v_cycle + 0.000005 * (lb - lf) + 0.7 * sig * (0.5 * zm + 0.866 * zf);
    jump := 0;
    if c.house and random() < 1.0 / 9000 then
      up := random() < 0.5 + (v_mood + v_cycle) * ticks * 10;
      jump := (0.015 + random() * 0.03) * (case when c.vol >= 0.06 then 1.6 else 1 end) * (case when up then 1 else -1 end);
      insert into zt_stock_news (ticker, headline, move) values (c.ticker, zt_headline(c.name, c.sector, up), round(jump, 4));
    end if;
    if v_sector is not null and c.house and c.sector = v_sector then jump := jump + v_sjump; end if;
    lf := lf + jump;
    lf := greatest(lb + ln(0.4), least(lb + ln(3), lf));
    lp := lp + kappa * (lf - lp) + sig * (0.5 * zm + 0.866 * zi) + jump * 0.6;
    lp := greatest(lf - ln(1.35), least(lf + ln(1.35), lp));
    np := exp(lp);
    if c.house then np := greatest(c.open_price * 0.8, least(c.open_price * 1.2, np)); end if;
    np := greatest(1, round(np, 2));
    nf := exp(lf);
    sh := 0;
    if random() < (case when c.house then 0.4 else 0.12 end) then
      sh := 1 + floor(power(random(), 3) * (case when c.house then 80 else 12 end))::int;
      insert into zt_stock_trades (ticker, user_id, side, shares, price, total, sim)
        values (c.ticker, null, case when np >= c.price then 'buy' else 'sell' end, sh, np, round(np * sh, 2), true);
    end if;
    update zt_companies set price = np, fair = nf, high = greatest(high, np), low = least(low, np), volume = volume + sh where ticker = c.ticker;
    perform zt_candle_put(c.ticker, np, sh);
  end loop;

  select round(1000 * avg(price / base), 2) into v_idx from zt_companies where house;
  if v_idx is not null then
    update zt_zsx_state set idx = v_idx, idx_open = st.idx_open, idx_high = greatest(st.idx_high, v_idx), idx_low = least(st.idx_low, v_idx),
      day = st.day, mood = v_mood, active = act, last_tick = now(), cycle = st.cycle, cycle_until = st.cycle_until where id = 1;
    perform zt_candle_put('ZSX', v_idx, 0);
  end if;

  -- fill auto-sells whose price was hit (a few per tick)
  for o in
    select so.*, co.price as now_price from zt_stock_orders so join zt_companies co on co.ticker = so.ticker
    where (so.kind = 'stop' and co.price <= so.trigger_price) or (so.kind = 'take' and co.price >= so.trigger_price)
    order by so.id limit 20
  loop
    delete from zt_stock_orders where id = o.id;
    select least(o.shares, coalesce((select shares from zt_holdings where user_id = o.user_id and ticker = o.ticker), 0)) into got;
    if got > 0 then
      begin
        r := zt_trade_stock_as(o.user_id, o.ticker, 'sell', least(got, 500), null);
        perform zt_queue_push(o.user_id, 'game',
          case o.kind when 'stop' then 'Stop-loss hit on ' else 'Take-profit hit on ' end || o.ticker,
          'Sold ' || least(got, 500) || ' shares at ' || (r->>'price') || ' ZC for ' || (r->>'total') || ' ZC',
          'zsx-order-' || o.id, '/');
      exception when others then null;
      end;
    end if;
  end loop;

  if random() < 0.01 then
    delete from zt_stock_candles where res = 'm' and t < now() - interval '3 days';
    delete from zt_stock_trades where sim and at < now() - interval '1 day';
    delete from zt_stock_news where at < now() - interval '30 days';
    -- auto-sells for shares you no longer own
    delete from zt_stock_orders so where not exists (select 1 from zt_holdings h where h.user_id = so.user_id and h.ticker = so.ticker and h.shares > 0);
    begin delete from cron.job_run_details where end_time < now() - interval '2 days' and command like '%zt_zsx_tick%'; exception when others then null; end;
  end if;
end $$;

-- the market at a glance: now also the cycle
create or replace function public.zt_zsx_market() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'idx', s.idx, 'open', s.idx_open, 'high', s.idx_high, 'low', s.idx_low, 'active', s.active,
    'mood', round(s.mood * 5760 * 100, 3), 'at', s.last_tick, 'cycle', s.cycle, 'cycle_until', s.cycle_until,
    'up', (select count(*) from zt_companies where price > open_price),
    'down', (select count(*) from zt_companies where price < open_price),
    'today', (select jsonb_build_object(
        'in', coalesce(sum(total) filter (where side = 'buy'), 0) + coalesce(sum(total) filter (where side = 'ipo'), 0),
        'out', coalesce(sum(total) filter (where side = 'sell'), 0),
        'divs', coalesce(sum(total) filter (where side = 'div'), 0),
        'trades', count(*) filter (where side in ('buy','sell')),
        'traders', count(distinct user_id) filter (where side in ('buy','sell')),
        'volume', (select coalesce(sum(volume), 0) from zt_companies))
      from zt_stock_trades where not sim and user_id is not null and at >= date_trunc('day', now())),
    'news', coalesce((select jsonb_agg(x) from (select n.ticker, n.headline, n.move, n.at from zt_stock_news n order by n.at desc limit 12) x), '[]'::jsonb),
    'tape', coalesce((select jsonb_agg(x) from (select t.ticker, t.side, t.shares, t.price, t.at from zt_stock_trades t where t.side in ('buy','sell','ipo') order by t.at desc limit 18) x), '[]'::jsonb),
    'divs', coalesce((select jsonb_agg(x) from (select d.ticker, d.per_share, d.total, d.holders, d.at from zt_stock_divs d order by d.at desc limit 8) x), '[]'::jsonb)
  ) from zt_zsx_state s where s.id = 1
$$;
