-- v0.39: three currencies and a live ZSX.
--   Aura (points)      everyday earning, spent in the Swag shop
--   ZeeT Points (zp)   earned from levelling up and badges; legendary + mythic shop items cost ZP
--   ZeeTCoin (zc)      the ZSX money: stocks, dividends, opening a company. Bought with aura (one way) or earned on level up
-- The ZSX now runs on its own: a price engine ticks every 15 seconds (mean-reverting random walk around a slowly
-- drifting fair value, hard floors and caps, a daily circuit breaker), house companies, market-maker bots,
-- headlines, small daily dividends, and a market mood that follows how active the real users are.

-- ======================= wallets =======================
alter table public.zt_profiles add column if not exists zp bigint not null default 0;
alter table public.zt_profiles add column if not exists zc numeric(14,2) not null default 250;  -- everyone starts with 250 ZC
alter table public.zt_profiles add column if not exists level_paid int not null default 1;
alter table public.zt_profiles add column if not exists zc_day date;
alter table public.zt_profiles add column if not exists zc_day_aura int not null default 0;
do $$ begin
  alter table public.zt_profiles add constraint zt_profiles_zp_check check (zp >= 0);
  alter table public.zt_profiles add constraint zt_profiles_zc_check check (zc >= 0);
exception when duplicate_object then null; end $$;

-- level-up rewards: a little of each currency for every level reached (level = floor(sqrt(xp/10)) + 1)
create or replace function public.zt_level_rewards() returns trigger language plpgsql set search_path = public as $$
declare newl int; l int;
begin
  newl := floor(sqrt(greatest(coalesce(new.xp, 0), 0) / 10.0))::int + 1;
  if newl > coalesce(new.level_paid, 1) then
    for l in coalesce(new.level_paid, 1) + 1 .. newl loop
      new.points := new.points + 50 * l;
      new.points_earned := coalesce(new.points_earned, 0) + 50 * l;
      new.zp := new.zp + 10 * l;
      new.zc := new.zc + 5 * l;
    end loop;
    new.level_paid := newl;
  end if;
  return new;
end $$;
drop trigger if exists zt_level_rewards on public.zt_profiles;
create trigger zt_level_rewards before update of xp on public.zt_profiles for each row execute function public.zt_level_rewards();

-- every badge you get is worth 20 ZP
create or replace function public.zt_badge_zp() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update zt_profiles set zp = zp + 20 where id = new.user_id;
  return new;
end $$;
drop trigger if exists zt_badge_zp on public.zt_user_badges;
create trigger zt_badge_zp after insert on public.zt_user_badges for each row execute function public.zt_badge_zp();

-- back pay: rewards for levels and badges people already have
update public.zt_profiles set xp = xp;
update public.zt_profiles p set zp = p.zp + 20 * b.n from (select user_id, count(*) n from public.zt_user_badges group by user_id) b where b.user_id = p.id;

-- ======================= shop: legendary + mythic cost ZP =======================
alter table public.zt_shop_items add column if not exists currency text not null default 'aura';
do $$ begin
  alter table public.zt_shop_items add constraint zt_shop_items_currency_check check (currency in ('aura','zp'));
exception when duplicate_object then null; end $$;
update public.zt_shop_items set currency = 'zp' where tier in ('legendary','mythic');
-- price stays the aura value (drip value counts it); ZP items cost price / 1000, rounded up
create or replace function public.zt_item_cost(p_price int, p_currency text) returns bigint language sql immutable as $$
  select case when p_currency = 'zp' then ceil(p_price / 1000.0)::bigint else p_price::bigint end
$$;
create or replace function public.zt_buy_item(p_item text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it zt_shop_items; p zt_profiles; cost bigint;
begin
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
  if it.currency = 'zp' then
    if p.zp < cost then return jsonb_build_object('ok', false, 'reason', 'Not enough ZeeT Points'); end if;
    update zt_profiles set zp = zp - cost, flair = jsonb_set(flair, array[it.slot], to_jsonb(it.id)) where id = auth.uid();
  else
    if p.points < cost then return jsonb_build_object('ok', false, 'reason', 'Not enough aura'); end if;
    update zt_profiles set points = points - cost, flair = jsonb_set(flair, array[it.slot], to_jsonb(it.id)) where id = auth.uid();
  end if;
  insert into zt_owned(user_id, item_id) values (auth.uid(), p_item);
  return jsonb_build_object('ok', true, 'currency', it.currency, 'cost', cost);
end $$;

-- aura -> ZeeTCoin, one way: 10 aura = 1 ZC, up to 5,000 aura a day
create or replace function public.zt_buy_zc(p_aura int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); p zt_profiles; used int; coins numeric;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if p_aura is null or p_aura < 100 or p_aura % 10 <> 0 then raise exception 'Swap at least 100 aura, in steps of 10'; end if;
  select * into p from zt_profiles where id = me for update;
  used := case when p.zc_day = current_date then p.zc_day_aura else 0 end;
  if used + p_aura > 5000 then raise exception 'You can swap up to 5,000 aura a day. % left today', 5000 - used; end if;
  if p.points < p_aura then raise exception 'Not enough aura'; end if;
  coins := p_aura / 10;
  update zt_profiles set points = points - p_aura, zc = zc + coins, zc_day = current_date, zc_day_aura = used + p_aura where id = me;
  return jsonb_build_object('ok', true, 'zc', coins, 'left_today', 5000 - used - p_aura);
end $$;

-- ======================= ZSX schema =======================
alter table public.zt_companies alter column owner_id drop not null;
alter table public.zt_companies add column if not exists house boolean not null default false;
alter table public.zt_companies add column if not exists sector text;
alter table public.zt_companies add column if not exists base numeric(14,2);
alter table public.zt_companies add column if not exists fair numeric(18,6);
alter table public.zt_companies add column if not exists vol numeric(8,5) not null default 0.04;     -- daily volatility
alter table public.zt_companies add column if not exists div_rate numeric(8,6) not null default 0;   -- daily dividend, share of price
alter table public.zt_companies add column if not exists drift numeric(10,8) not null default 0;     -- long-run daily growth
alter table public.zt_companies add column if not exists depth numeric(8,6) not null default 0.005;  -- price move per share traded
alter table public.zt_companies alter column fees_earned type numeric(14,2);
alter table public.zt_companies alter column price set default 10;
alter table public.zt_companies alter column open_price set default 10;
alter table public.zt_companies alter column high set default 10;
alter table public.zt_companies alter column low set default 10;
alter table public.zt_holdings alter column cost type numeric(14,2);
alter table public.zt_stock_trades alter column total type numeric(14,2);
alter table public.zt_stock_trades add column if not exists sim boolean not null default false;
alter table public.zt_stock_trades drop constraint if exists zt_stock_trades_side_check;
alter table public.zt_stock_trades add constraint zt_stock_trades_side_check check (side in ('buy','sell','ipo','div'));
create index if not exists zt_stock_trades_sim on public.zt_stock_trades(at) where sim;
create index if not exists zt_stock_trades_at on public.zt_stock_trades(at desc);

-- candles: 'm' = one minute (kept 3 days), 'h' = one hour (kept). ticker 'ZSX' is the index.
create table if not exists public.zt_stock_candles (
  ticker text not null,
  res text not null check (res in ('m','h')),
  t timestamptz not null,
  o numeric(14,2) not null, h numeric(14,2) not null, l numeric(14,2) not null, c numeric(14,2) not null,
  v bigint not null default 0,
  primary key (ticker, res, t)
);
create table if not exists public.zt_stock_news (
  id bigint generated always as identity primary key,
  ticker text not null,
  at timestamptz not null default now(),
  headline text not null,
  move numeric(8,4) not null default 0
);
create index if not exists zt_stock_news_at on public.zt_stock_news(at desc);
create table if not exists public.zt_stock_divs (
  id bigint generated always as identity primary key,
  ticker text not null,
  at timestamptz not null default now(),
  per_share numeric(14,4) not null,
  total numeric(14,2) not null,
  holders int not null
);
create table if not exists public.zt_zsx_state (
  id int primary key default 1 check (id = 1),
  idx numeric(14,2) not null default 1000,
  idx_open numeric(14,2) not null default 1000,
  idx_high numeric(14,2) not null default 1000,
  idx_low numeric(14,2) not null default 1000,
  day date not null default current_date,
  mood numeric(10,8) not null default 0,   -- per-tick fair-value drift from user activity
  active int not null default 0,
  last_tick timestamptz
);
insert into public.zt_zsx_state (id) values (1) on conflict do nothing;
alter table public.zt_stock_candles enable row level security;
alter table public.zt_stock_news enable row level security;
alter table public.zt_stock_divs enable row level security;
alter table public.zt_zsx_state enable row level security;
drop policy if exists zt_stock_candles_sel on public.zt_stock_candles;
create policy zt_stock_candles_sel on public.zt_stock_candles for select to authenticated using (true);
drop policy if exists zt_stock_news_sel on public.zt_stock_news;
create policy zt_stock_news_sel on public.zt_stock_news for select to authenticated using (true);
drop policy if exists zt_stock_divs_sel on public.zt_stock_divs;
create policy zt_stock_divs_sel on public.zt_stock_divs for select to authenticated using (true);
drop policy if exists zt_zsx_state_sel on public.zt_zsx_state;
create policy zt_zsx_state_sel on public.zt_zsx_state for select to authenticated using (true);
grant select on public.zt_stock_candles, public.zt_stock_news, public.zt_stock_divs, public.zt_zsx_state to authenticated;

-- a renamed ticker keeps its chart and headlines
create or replace function public.zt_company_renamed() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.ticker <> old.ticker then
    update zt_stock_candles set ticker = new.ticker where ticker = old.ticker;
    update zt_stock_news set ticker = new.ticker where ticker = old.ticker;
    update zt_stock_divs set ticker = new.ticker where ticker = old.ticker;
  end if;
  return new;
end $$;
drop trigger if exists zt_company_renamed on public.zt_companies;
create trigger zt_company_renamed after update of ticker on public.zt_companies for each row execute function public.zt_company_renamed();

-- ======================= engine helpers =======================
create or replace function public.zt_gauss() returns double precision language sql volatile as $$
  select sqrt(-2 * ln(greatest(random(), 1e-12))) * cos(2 * pi() * random())
$$;
-- put a price (and volume) into the current minute and hour candles
create or replace function public.zt_candle_put(p_ticker text, p_price numeric, p_vol bigint) returns void
language plpgsql security definer set search_path = public as $$
declare pr numeric := round(p_price, 2); op numeric;
begin
  op := coalesce((select k.c from zt_stock_candles k where k.ticker = p_ticker and k.res = 'm' and k.t < date_trunc('minute', now()) order by k.t desc limit 1), pr);
  insert into zt_stock_candles (ticker, res, t, o, h, l, c, v) values (p_ticker, 'm', date_trunc('minute', now()), op, greatest(op, pr), least(op, pr), pr, p_vol)
    on conflict (ticker, res, t) do update set h = greatest(zt_stock_candles.h, pr), l = least(zt_stock_candles.l, pr), c = pr, v = zt_stock_candles.v + p_vol;
  op := coalesce((select k.c from zt_stock_candles k where k.ticker = p_ticker and k.res = 'h' and k.t < date_trunc('hour', now()) order by k.t desc limit 1), pr);
  insert into zt_stock_candles (ticker, res, t, o, h, l, c, v) values (p_ticker, 'h', date_trunc('hour', now()), op, greatest(op, pr), least(op, pr), pr, p_vol)
    on conflict (ticker, res, t) do update set h = greatest(zt_stock_candles.h, pr), l = least(zt_stock_candles.l, pr), c = pr, v = zt_stock_candles.v + p_vol;
end $$;

-- kid-safe headlines, picked by direction
create or replace function public.zt_headline(p_name text, p_sector text, p_up boolean) returns text language sql volatile as $$
  select case when p_up then (array[
    p_name || ' drops a new product and the gang is hyped',
    p_name || ' beats its sales goal for the month',
    p_name || ' signs a big partnership deal',
    p_name || ' opens a bunch of new spots',
    'Reviewers say ' || p_name || ' is lowkey the best in ' || lower(coalesce(p_sector, 'the game')),
    p_name || ' goes viral after a fan video blows up',
    p_name || ' wins an award for its newest launch'
  ])[1 + floor(random() * 7)::int] else (array[
    p_name || ' misses its sales goal this month',
    p_name || ' delays its next big launch',
    p_name || ' pulls a product to fix a problem',
    'A ' || lower(coalesce(p_sector, 'market')) || ' slowdown hits ' || p_name,
    p_name || ' loses a big customer to a rival',
    'Fans are not vibing with the new ' || p_name || ' update',
    p_name || ' says costs went up this quarter'
  ])[1 + floor(random() * 7)::int] end
$$;

-- ======================= the tick (every 15 seconds) =======================
create or replace function public.zt_zsx_tick() returns void
language plpgsql security definer set search_path = public as $$
declare
  st zt_zsx_state; c record; ticks constant numeric := 5760; kappa constant numeric := 0.0015;
  zm double precision; zi double precision; zf double precision; sig numeric; lp numeric; lf numeric; lb numeric;
  jump numeric; sh int; act int; flow numeric; v_mood numeric; v_idx numeric; up boolean; np numeric; nf numeric;
begin
  select * into st from zt_zsx_state where id = 1 for update;
  if st.last_tick is not null and st.last_tick > now() - interval '10 seconds' then return; end if;

  -- a new day: today's open is the last price
  update zt_companies set open_price = price, high = price, low = price, volume = 0, open_day = current_date where open_day < current_date;
  if st.day < current_date then
    st.idx_open := st.idx; st.idx_high := st.idx; st.idx_low := st.idx; st.day := current_date;
  end if;

  -- the market mood follows the real users: how many are around, and whether they are buying or selling.
  -- Nobody online = neutral; each person online adds a little (up to 6); net buying pushes up, selling down.
  -- At most about +/-2% a day on fair values, and fair values are gently pulled back toward where each company
  -- started (about a 3-week half-life), so nothing runs away for good.
  select count(*) into act from zt_profiles where last_seen > now() - interval '15 minutes' and coalesce(is_test, false) = false;
  select coalesce(sum(case when side = 'buy' then total when side = 'sell' then -total else 0 end), 0) into flow
    from zt_stock_trades where not sim and user_id is not null and at > now() - interval '1 hour';
  v_mood := greatest(-0.02, least(0.02, 0.0005 * least(act, 6) + flow / 50000.0)) / ticks;
  zm := zt_gauss();

  for c in select * from zt_companies loop
    lb := ln(coalesce(c.base, c.price));
    lp := ln(c.price);
    lf := ln(coalesce(c.fair, c.price));
    zi := zt_gauss(); zf := zt_gauss();
    sig := c.vol / sqrt(ticks);
    -- fair value: slow growth + the users' mood + its own random walk (partly the whole market)
    lf := lf + c.drift / ticks + v_mood + 0.000005 * (lb - lf) + 0.7 * sig * (0.5 * zm + 0.866 * zf);
    -- now and then, news: a 1.5-4.5% jump (more for wild ones), mostly on the fair value
    jump := 0;
    if c.house and random() < 1.0 / 9000 then
      up := random() < 0.5 + v_mood * ticks * 10;
      jump := (0.015 + random() * 0.03) * (case when c.vol >= 0.06 then 1.6 else 1 end) * (case when up then 1 else -1 end);
      lf := lf + jump;
      insert into zt_stock_news (ticker, headline, move) values (c.ticker, zt_headline(c.name, c.sector, up), round(jump, 4));
    end if;
    lf := greatest(lb + ln(0.4), least(lb + ln(3), lf));
    -- price: pulled back toward fair value, plus its own noise
    lp := lp + kappa * (lf - lp) + sig * (0.5 * zm + 0.866 * zi) + jump * 0.6;
    lp := greatest(lf - ln(1.35), least(lf + ln(1.35), lp));
    np := exp(lp);
    if c.house then np := greatest(c.open_price * 0.8, least(c.open_price * 1.2, np)); end if;  -- circuit breaker
    np := greatest(1, round(np, 2));
    nf := exp(lf);
    -- market-maker bots trade too, so there is always volume
    sh := 0;
    if random() < (case when c.house then 0.4 else 0.12 end) then
      sh := 1 + floor(power(random(), 3) * (case when c.house then 80 else 12 end))::int;
      insert into zt_stock_trades (ticker, user_id, side, shares, price, total, sim)
        values (c.ticker, null, case when np >= c.price then 'buy' else 'sell' end, sh, np, round(np * sh, 2), true);
    end if;
    update zt_companies set price = np, fair = nf, high = greatest(high, np), low = least(low, np), volume = volume + sh where ticker = c.ticker;
    perform zt_candle_put(c.ticker, np, sh);
  end loop;

  -- the ZSX index: house companies vs where they started, x1000
  select round(1000 * avg(price / base), 2) into v_idx from zt_companies where house;
  if v_idx is not null then
    update zt_zsx_state set idx = v_idx, idx_open = st.idx_open, idx_high = greatest(st.idx_high, v_idx), idx_low = least(st.idx_low, v_idx),
      day = st.day, mood = v_mood, active = act, last_tick = now() where id = 1;
    perform zt_candle_put('ZSX', v_idx, 0);
  end if;

  -- tidy up now and then
  if random() < 0.01 then
    delete from zt_stock_candles where res = 'm' and t < now() - interval '3 days';
    delete from zt_stock_trades where sim and at < now() - interval '1 day';
    delete from zt_stock_news where at < now() - interval '30 days';
    begin delete from cron.job_run_details where end_time < now() - interval '2 days' and command like '%zt_zsx_tick%'; exception when others then null; end;
  end if;
end $$;

-- daily dividends from house companies: small, capped at 200 ZC per person per company per day
create or replace function public.zt_zsx_dividends() returns void
language plpgsql security definer set search_path = public as $$
declare c record; h record; per numeric; pay numeric; tot numeric; n int;
begin
  for c in select * from zt_companies where house and div_rate > 0 loop
    if exists (select 1 from zt_stock_divs where ticker = c.ticker and at >= date_trunc('day', now())) then continue; end if;
    per := round(c.price * c.div_rate, 4); tot := 0; n := 0;
    for h in select * from zt_holdings where ticker = c.ticker and shares > 0 loop
      pay := least(200, round(h.shares * per, 2));
      if pay >= 0.01 then
        update zt_profiles set zc = zc + pay where id = h.user_id;
        insert into zt_stock_trades (ticker, user_id, side, shares, price, total) values (c.ticker, h.user_id, 'div', h.shares, per, pay);
        tot := tot + pay; n := n + 1;
      end if;
    end loop;
    insert into zt_stock_divs (ticker, per_share, total, holders) values (c.ticker, per, tot, n);
  end loop;
end $$;

-- ======================= trading in ZeeTCoin =======================
create or replace function public.zt_trade_stock(p_ticker text, p_side text, p_shares int, p_expect numeric) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c zt_companies; h zt_holdings; bal numeric; p numeric; p0 numeric; gross numeric := 0; i int;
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
  -- real buying and selling also moves the fair value a little, so the gang's trades leave a mark
  update zt_companies set price = p, fair = coalesce(fair, p0) * power(p / p0, 0.3), high = greatest(high, p), low = least(low, p), volume = volume + p_shares where ticker = c.ticker;
  insert into zt_stock_trades (ticker, user_id, side, shares, price, total) values (c.ticker, me, p_side, p_shares, p, total);
  perform zt_candle_put(c.ticker, p, p_shares);
  return jsonb_build_object('ok', true, 'price', p, 'total', total, 'fee', fee);
end $$;

-- your own company: 500 ZC for 50 founder shares at 10 each
create or replace function public.zt_open_company(p_name text, p_ticker text, p_blurb text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); n text := btrim(coalesce(p_name, '')); tk text := upper(btrim(coalesce(p_ticker, ''))); bal numeric; cost constant numeric := 500;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from zt_companies where owner_id = me) then raise exception 'You already have a company'; end if;
  if char_length(n) < 2 or char_length(n) > 32 then raise exception 'Company names are 2 to 32 characters'; end if;
  if tk !~ '^[A-Z]{3,4}$' or tk = 'ZSX' then raise exception 'Tickers are 3 or 4 capital letters, like ZEET'; end if;
  if not zt_clean_name(n) or not zt_clean_name(tk) or not zt_clean_name(p_blurb) then raise exception 'Keep it clean: that name has a word we don''t allow'; end if;
  if exists (select 1 from zt_companies where ticker = tk) then raise exception 'That ticker is taken. Try another one'; end if;
  select zc into bal from zt_profiles where id = me for update;
  if bal < cost then raise exception 'You need 500 ZeeTCoin to open a company'; end if;
  update zt_profiles set zc = zc - cost where id = me;
  insert into zt_companies (ticker, owner_id, name, blurb, shares_out, price, open_price, high, low, base, fair, vol, depth)
    values (tk, me, n, nullif(btrim(p_blurb), ''), 50, 10, 10, 10, 10, 10, 10, 0.04, 0.005);
  insert into zt_holdings (user_id, ticker, shares, cost) values (me, tk, 50, cost);
  insert into zt_stock_trades (ticker, user_id, side, shares, price, total) values (tk, me, 'ipo', 50, 10, cost);
  perform zt_candle_put(tk, 10, 50);
  return jsonb_build_object('ok', true, 'ticker', tk);
end $$;

-- ======================= reads =======================
drop function if exists public.zt_stock_board();
create or replace function public.zt_stock_board() returns table (ticker text, name text, blurb text, owner_id uuid, owner_name text, price numeric, open_price numeric, high numeric, low numeric, volume bigint, shares_out bigint, created_at timestamptz, house boolean, sector text, div_rate numeric)
language sql stable security definer set search_path = public as $$
  select c.ticker, c.name, c.blurb, c.owner_id, coalesce(p.display_name, 'ZSX listed'), c.price, c.open_price, c.high, c.low, c.volume, c.shares_out, c.created_at, c.house, c.sector, c.div_rate
  from zt_companies c left join zt_profiles p on p.id = c.owner_id
  order by c.house desc, c.price * greatest(c.shares_out, 1) desc
$$;

-- candles for a chart. 1H = minutes, 1D = 5 minutes, 1W = hours, 1M = 4 hours, ALL = days
create or replace function public.zt_stock_candles_get(p_ticker text, p_range text) returns table (t timestamptz, o numeric, h numeric, l numeric, c numeric, v bigint)
language sql stable security definer set search_path = public as $$
  with cfg as (
    select case p_range when '1H' then 'm' when '1D' then 'm' else 'h' end as res,
           case p_range when '1H' then interval '1 hour' when '1D' then interval '1 day' when '1W' then interval '7 days' when '1M' then interval '30 days' else interval '3650 days' end as span,
           case p_range when '1H' then interval '1 minute' when '1D' then interval '5 minutes' when '1W' then interval '1 hour' when '1M' then interval '4 hours' else interval '1 day' end as step
  ), raw as (
    select date_bin((select step from cfg), k.t, timestamptz '2000-01-01') as b, k.t, k.o, k.h, k.l, k.c, k.v
    from zt_stock_candles k where k.ticker = upper(p_ticker) and k.res = (select res from cfg) and k.t > now() - (select span from cfg)
  )
  select b, (array_agg(o order by t))[1], max(h), min(l), (array_agg(c order by t desc))[1], sum(v)::bigint from raw group by b order by b
$$;

-- the market at a glance: index, today's real flows from users, headlines, the tape
create or replace function public.zt_zsx_market() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'idx', s.idx, 'open', s.idx_open, 'high', s.idx_high, 'low', s.idx_low, 'active', s.active,
    'mood', round(s.mood * 5760 * 100, 3), 'at', s.last_tick,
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

create or replace function public.zt_stock_info(p_ticker text) returns jsonb
language sql stable security definer set search_path = public as $$
  with c as (select * from zt_companies where ticker = upper(p_ticker)),
  k as (select * from zt_stock_candles where ticker = upper(p_ticker) and res = 'h')
  select jsonb_build_object(
    'ath', (select max(h) from k),
    'atl', (select min(l) from k),
    'week_ago', (select c from k where t <= now() - interval '7 days' order by t desc limit 1),
    'month_ago', (select c from k where t <= now() - interval '30 days' order by t desc limit 1),
    'trades', (select count(*) from zt_stock_trades where ticker = upper(p_ticker) and side in ('buy','sell') and not sim),
    'trades_today', (select count(*) from zt_stock_trades where ticker = upper(p_ticker) and side in ('buy','sell') and not sim and at >= date_trunc('day', now())),
    'holders', (select count(*) from zt_holdings h where h.ticker = upper(p_ticker) and h.shares > 0),
    'div_today', (select per_share from zt_stock_divs d where d.ticker = upper(p_ticker) order by at desc limit 1),
    'fees_earned', (select case when c.owner_id = auth.uid() then c.fees_earned end from c)
  )
$$;

-- 7-day sparklines from the hourly candles (16 points)
create or replace function public.zt_stock_sparks() returns table (ticker text, pts numeric[])
language sql stable security definer set search_path = public as $$
  select c.ticker, coalesce((
    select array_agg(x.c order by x.b) from (
      select date_bin(interval '10 hours', k.t, timestamptz '2000-01-01') b, (array_agg(k.c order by k.t desc))[1] c
      from zt_stock_candles k where k.ticker = c.ticker and k.res = 'h' and k.t > now() - interval '7 days' group by 1
    ) x
  ), array[c.price]) from zt_companies c
$$;

revoke all on function public.zt_trade_stock(text, text, int, numeric), public.zt_open_company(text, text, text), public.zt_stock_board(), public.zt_stock_candles_get(text, text),
  public.zt_zsx_market(), public.zt_stock_info(text), public.zt_stock_sparks(), public.zt_buy_zc(int), public.zt_buy_item(text) from public, anon;
grant execute on function public.zt_trade_stock(text, text, int, numeric), public.zt_open_company(text, text, text), public.zt_stock_board(), public.zt_stock_candles_get(text, text),
  public.zt_zsx_market(), public.zt_stock_info(text), public.zt_stock_sparks(), public.zt_buy_zc(int), public.zt_buy_item(text) to authenticated;
revoke all on function public.zt_zsx_tick(), public.zt_zsx_dividends(), public.zt_candle_put(text, numeric, bigint), public.zt_level_rewards(), public.zt_badge_zp(), public.zt_company_renamed() from public, anon, authenticated;

-- ======================= house companies =======================
insert into public.zt_companies (ticker, owner_id, name, blurb, house, sector, base, price, open_price, high, low, fair, vol, div_rate, drift, depth, shares_out) values
 ('ZEET', null, 'ZeeT Corp', 'The app you are in right now. Big and steady, pays a little every day.', true, 'Tech', 120, 120, 120, 120, 120, 120, 0.022, 0.0006, 0.0004, 0.0002, 0),
 ('BUSN', null, 'Bussin Burgers', 'Burgers so good the line goes around the block.', true, 'Food', 45, 45, 45, 45, 45, 45, 0.028, 0.0008, 0.0002, 0.0002, 0),
 ('RIZZ', null, 'Rizz Robotics', 'Robots with charm. Big swings, no dividend.', true, 'Robots', 210, 210, 210, 210, 210, 210, 0.05, 0, 0.0006, 0.0002, 0),
 ('DRIP', null, 'Drip Threads', 'Hoodies, kicks and fits.', true, 'Fashion', 38, 38, 38, 38, 38, 38, 0.034, 0.0004, 0.0002, 0.0002, 0),
 ('GLOW', null, 'Glow Gaming', 'Makes the games everyone is playing this week.', true, 'Games', 88, 88, 88, 88, 88, 88, 0.045, 0.0002, 0.0005, 0.0002, 0),
 ('VIBE', null, 'Vibe Energy', 'Solar panels and wind farms.', true, 'Energy', 62, 62, 62, 62, 62, 62, 0.03, 0.001, 0.0002, 0.0002, 0),
 ('NCAP', null, 'NoCap Networks', 'Phone and internet. Slow mover, best dividend on the ZSX.', true, 'Telecom', 27, 27, 27, 27, 27, 27, 0.018, 0.0012, 0.0001, 0.0002, 0),
 ('SLAY', null, 'Slay Studios', 'Movies, shows and music videos.', true, 'Media', 74, 74, 74, 74, 74, 74, 0.04, 0.0003, 0.0003, 0.0002, 0),
 ('ZOOM', null, 'Zoomies Pet Co', 'Toys and treats for pets with the zoomies.', true, 'Pets', 33, 33, 33, 33, 33, 33, 0.025, 0.0005, 0.0002, 0.0002, 0),
 ('MOON', null, 'Moonshot Space', 'Rockets. Wild swings, high risk, no dividend.', true, 'Space', 15, 15, 15, 15, 15, 15, 0.07, 0, 0.0004, 0.0003, 0),
 ('BOBA', null, 'Boba Bros', 'Bubble tea shops everywhere.', true, 'Drinks', 21, 21, 21, 21, 21, 21, 0.03, 0.0007, 0.0002, 0.0002, 0)
on conflict (ticker) do nothing;

-- 30 days of history so the charts look like a real market from day one:
-- hourly candles for days 30..1, then minute candles for the last day (rolled up into hours too)
do $$
declare c record; p numeric; f numeric; ts timestamptz; op numeric; sh numeric; sm numeric; vol bigint; up boolean; jmp numeric; hi numeric; lo numeric;
begin
  for c in select * from zt_companies z where z.house and not exists (select 1 from zt_stock_candles k where k.ticker = z.ticker) loop
    p := c.base * (0.85 + random() * 0.3); f := p;
    sh := c.vol / sqrt(24); sm := c.vol / sqrt(1440);
    ts := date_trunc('hour', now()) - interval '30 days';
    while ts < date_trunc('minute', now()) - interval '1 day' loop
      op := p;
      f := f * exp(c.drift / 24 + 0.7 * sh * zt_gauss());
      if random() < 1.0 / 40 then
        up := random() < 0.5; jmp := (0.015 + random() * 0.03) * (case when c.vol >= 0.06 then 1.6 else 1 end) * (case when up then 1 else -1 end);
        f := f * exp(jmp); p := p * exp(jmp * 0.6);
        insert into zt_stock_news (ticker, at, headline, move) values (c.ticker, ts + interval '17 minutes', zt_headline(c.name, c.sector, up), round(jmp, 4));
      end if;
      f := greatest(c.base * 0.4, least(c.base * 3, f));
      p := p * exp(0.3 * (ln(f) - ln(p)) + sh * zt_gauss());
      p := greatest(1, greatest(f / 1.35, least(f * 1.35, p)));
      hi := greatest(op, p) * (1 + abs(zt_gauss()) * sh * 0.4); lo := least(op, p) * (1 - abs(zt_gauss()) * sh * 0.4);
      vol := 40 + floor(power(random(), 2) * 2400)::bigint;
      insert into zt_stock_candles values (c.ticker, 'h', ts, round(op, 2), round(hi, 2), round(greatest(1, lo), 2), round(p, 2), vol) on conflict do nothing;
      ts := ts + interval '1 hour';
    end loop;
    ts := date_trunc('minute', now()) - interval '1 day';
    while ts <= date_trunc('minute', now()) loop
      op := p;
      f := f * exp(c.drift / 1440 + 0.7 * sm * zt_gauss());
      if random() < 1.0 / 2400 then
        up := random() < 0.5; jmp := (0.015 + random() * 0.03) * (case when c.vol >= 0.06 then 1.6 else 1 end) * (case when up then 1 else -1 end);
        f := f * exp(jmp); p := p * exp(jmp * 0.6);
        insert into zt_stock_news (ticker, at, headline, move) values (c.ticker, ts, zt_headline(c.name, c.sector, up), round(jmp, 4));
      end if;
      f := greatest(c.base * 0.4, least(c.base * 3, f));
      p := p * exp(0.006 * (ln(f) - ln(p)) + sm * zt_gauss());
      p := greatest(1, greatest(f / 1.35, least(f * 1.35, p)));
      hi := greatest(op, p) * (1 + abs(zt_gauss()) * sm * 0.5); lo := least(op, p) * (1 - abs(zt_gauss()) * sm * 0.5);
      vol := floor(power(random(), 2) * 70)::bigint;
      insert into zt_stock_candles values (c.ticker, 'm', ts, round(op, 2), round(hi, 2), round(greatest(1, lo), 2), round(p, 2), vol) on conflict do nothing;
      insert into zt_stock_candles values (c.ticker, 'h', date_trunc('hour', ts), round(op, 2), round(hi, 2), round(greatest(1, lo), 2), round(p, 2), vol)
        on conflict on constraint zt_stock_candles_pkey do update set h = greatest(zt_stock_candles.h, excluded.h), l = least(zt_stock_candles.l, excluded.l), c = excluded.c, v = zt_stock_candles.v + excluded.v;
      ts := ts + interval '1 minute';
    end loop;
    update zt_companies z set price = round(p, 2), fair = f, open_day = current_date,
      open_price = coalesce((select k.o from zt_stock_candles k where k.ticker = c.ticker and k.res = 'm' and k.t >= date_trunc('day', now()) order by k.t limit 1), round(p, 2)),
      high = coalesce((select max(k.h) from zt_stock_candles k where k.ticker = c.ticker and k.res = 'm' and k.t >= date_trunc('day', now())), round(p, 2)),
      low = coalesce((select min(k.l) from zt_stock_candles k where k.ticker = c.ticker and k.res = 'm' and k.t >= date_trunc('day', now())), round(p, 2)),
      volume = coalesce((select sum(k.v) from zt_stock_candles k where k.ticker = c.ticker and k.res = 'm' and k.t >= date_trunc('day', now())), 0)
    where z.ticker = c.ticker;
  end loop;
end $$;

-- the index's history, built from the house companies
insert into public.zt_stock_candles (ticker, res, t, o, h, l, c, v)
select 'ZSX', k.res, k.t, round(1000 * avg(k.o / z.base), 2), round(1000 * avg(k.h / z.base), 2), round(1000 * avg(k.l / z.base), 2), round(1000 * avg(k.c / z.base), 2), sum(k.v)
from public.zt_stock_candles k join public.zt_companies z on z.ticker = k.ticker and z.house group by k.res, k.t
on conflict do nothing;
update public.zt_zsx_state set
  idx = (select round(1000 * avg(price / base), 2) from public.zt_companies where house),
  idx_open = coalesce((select o from public.zt_stock_candles where ticker = 'ZSX' and res = 'm' and t >= date_trunc('day', now()) order by t limit 1), 1000),
  idx_high = coalesce((select max(h) from public.zt_stock_candles where ticker = 'ZSX' and res = 'm' and t >= date_trunc('day', now())), 1000),
  idx_low = coalesce((select min(l) from public.zt_stock_candles where ticker = 'ZSX' and res = 'm' and t >= date_trunc('day', now())), 1000),
  day = current_date, last_tick = now()
where id = 1;

-- run it
select cron.schedule('zt-zsx-tick', '15 seconds', $c$select public.zt_zsx_tick()$c$);
select cron.schedule('zt-zsx-dividends', '7 0 * * *', $c$select public.zt_zsx_dividends()$c$);

-- dividends at real-world sizes: 1-7% a year, paid daily
update public.zt_companies z set div_rate = v.r from (values ('NCAP',0.00019),('VIBE',0.00014),('BUSN',0.00011),('BOBA',0.0001),('ZEET',0.00007),('ZOOM',0.00007),('DRIP',0.000055),('SLAY',0.00004),('GLOW',0.00003)) v(t,r) where z.ticker = v.t;
