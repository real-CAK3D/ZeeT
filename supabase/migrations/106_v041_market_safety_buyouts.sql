-- v0.41.0: the ZSX can't be crashed (daily price limits, trading pauses, a trade speed limit),
-- and companies can change hands: buyout offers the owner can take or turn down, and three big
-- ZSX companies the house sells. ZEET Corp is never for sale.

-- ============ 1. columns ============
alter table public.zt_companies add column if not exists halt_until timestamptz;
alter table public.zt_companies add column if not exists for_sale boolean not null default false;
alter table public.zt_companies add column if not exists sale_price numeric;
alter table public.zt_companies add column if not exists sale_level int;
update public.zt_companies set for_sale = true, sale_level = 12, sale_price = case ticker when 'MOON' then 6000 else 4000 end
  where ticker in ('MOON', 'BOBA', 'ZOOM') and owner_id is null;

create or replace function public.zt_level_of(p_user uuid) returns int language sql stable set search_path = public as $$
  select floor(sqrt(greatest(coalesce(xp, 0), 0) / 10.0))::int + 1 from zt_profiles where id = p_user
$$;

-- ============ 2. trades: daily limits, pauses, speed limit ============
create or replace function public.zt_trade_stock_as(p_user uuid, p_ticker text, p_side text, p_shares integer, p_expect numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := p_user; c zt_companies; h zt_holdings; bal numeric; p numeric; p0 numeric; gross numeric := 0; i int;
  total numeric; fee numeric; owner_cut numeric; lim int; cap numeric; flo numeric; hi numeric; lo numeric; nf numeric; halted boolean := false;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if p_side not in ('buy','sell') then raise exception 'Buy or sell?'; end if;
  select * into c from zt_companies where ticker = upper(p_ticker) for update;
  if not found then raise exception 'No company with that ticker'; end if;
  if c.halt_until is not null and c.halt_until > now() then
    raise exception 'Trading on % is paused for % more min because it moved too far today', c.ticker, ceil(extract(epoch from c.halt_until - now()) / 60)::int;
  end if;
  lim := case when c.house then 500 else 100 end;
  if p_shares is null or p_shares < 1 or p_shares > lim then raise exception 'Trade 1 to % shares at a time', lim; end if;
  c := zt_stock_roll(c);
  if p_expect is not null and (p_expect <= 0 or abs(c.price - p_expect) > p_expect * 0.05) then raise exception 'The price moved. Take another look'; end if;
  p := c.price; p0 := c.price;
  -- the daily limits: big companies move at most 20% from the open in a day, gang companies 50% down or 100% up
  hi := case when c.house then c.open_price * 1.2 else c.open_price * 2 end;
  lo := greatest(1, case when c.house then c.open_price * 0.8 else c.open_price * 0.5 end);
  cap := least(greatest(coalesce(c.fair, p) * 1.35, p0), greatest(hi, p0));
  flo := greatest(least(greatest(1, coalesce(c.fair, p) / 1.35), p0), least(lo, p0));
  if p_side = 'buy' then
    for i in 1..p_shares loop gross := gross + p; p := least(cap, p * (1 + c.depth)); end loop;
    fee := round(greatest(0.01, gross * 0.02), 2); total := round(gross, 2) + fee;
    select zc into bal from zt_profiles where id = me for update;
    if bal < total then raise exception 'Not enough ZeeTCoin for that many shares'; end if;
    update zt_profiles set zc = zc - total where id = me;
    insert into zt_holdings (user_id, ticker, shares, cost) values (me, c.ticker, p_shares, total)
      on conflict (user_id, ticker) do update set shares = zt_holdings.shares + excluded.shares, cost = zt_holdings.cost + excluded.cost;
    update zt_companies set shares_out = shares_out + p_shares where ticker = c.ticker;
    halted := p >= hi * 0.999;
  else
    select * into h from zt_holdings where user_id = me and ticker = c.ticker for update;
    if not found or h.shares < p_shares then raise exception 'You don''t have that many shares'; end if;
    for i in 1..p_shares loop p := greatest(flo, p / (1 + c.depth)); gross := gross + p; end loop;
    fee := round(greatest(0.01, gross * 0.02), 2); total := greatest(0, round(gross, 2) - fee);
    update zt_profiles set zc = zc + total where id = me;
    update zt_holdings set shares = shares - p_shares, cost = case when shares = p_shares then 0 else round(cost - (cost * p_shares / shares), 2) end where user_id = me and ticker = c.ticker;
    delete from zt_holdings where user_id = me and ticker = c.ticker and shares = 0;
    update zt_companies set shares_out = greatest(0, shares_out - p_shares) where ticker = c.ticker;
    halted := p <= lo * 1.001;
  end if;
  if c.owner_id is not null and c.owner_id <> me then
    owner_cut := round(fee / 4, 2);
    if owner_cut > 0 then
      update zt_profiles set zc = zc + owner_cut where id = c.owner_id;
      update zt_companies set fees_earned = fees_earned + owner_cut where ticker = c.ticker;
    end if;
  end if;
  p := round(p, 2);
  nf := coalesce(c.fair, p0) * power(p / p0, 0.3);
  if c.base is not null then nf := greatest(c.base * 0.4, least(c.base * 3, nf)); end if;
  update zt_companies set price = p, fair = nf, high = greatest(high, p), low = least(low, p), volume = volume + p_shares,
    halt_until = case when halted then now() + interval '15 minutes' else halt_until end where ticker = c.ticker;
  insert into zt_stock_trades (ticker, user_id, side, shares, price, total) values (c.ticker, me, p_side, p_shares, p, total);
  perform zt_candle_put(c.ticker, p, p_shares);
  if halted then
    insert into zt_stock_news (ticker, headline, move) values (c.ticker,
      c.name || ' hit its daily limit ' || case when p_side = 'buy' then 'up' else 'down' end || ', so trading is paused for 15 min', 0);
  end if;
  return jsonb_build_object('ok', true, 'price', p, 'total', total, 'fee', fee, 'halted', halted);
end $$;
revoke all on function public.zt_trade_stock_as(uuid, text, text, integer, numeric) from public, anon, authenticated;

create or replace function public.zt_trade_stock(p_ticker text, p_side text, p_shares integer, p_expect numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); n int;
begin
  if me is null then raise exception 'Not signed in'; end if;
  -- a speed limit, so a script can't spam the market
  select count(*) into n from zt_stock_trades where user_id = me and side in ('buy','sell') and not sim and at > now() - interval '1 minute';
  if n >= 20 then raise exception 'Slow down: 20 trades a minute max'; end if;
  select count(*) into n from zt_stock_trades where user_id = me and side in ('buy','sell') and not sim and at > now() - interval '1 day';
  if n >= 400 then raise exception 'That''s 400 trades today. The ZSX needs a break from you, come back tomorrow'; end if;
  return zt_trade_stock_as(me, p_ticker, p_side, p_shares, p_expect);
end $$;

-- ============ 3. ownership rules ============
create or replace function public.zt_open_company(p_name text, p_ticker text, p_blurb text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); n text := btrim(coalesce(p_name, '')); tk text := upper(btrim(coalesce(p_ticker, ''))); bal numeric; cost constant numeric := 500;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from zt_companies where owner_id = me and not house) then raise exception 'You already have a company'; end if;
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

create or replace function public.zt_edit_company(p_name text, p_ticker text, p_blurb text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c zt_companies; n text := btrim(coalesce(p_name, '')); tk text := upper(btrim(coalesce(p_ticker, '')));
begin
  -- only gang companies can be renamed; the big ZSX names stay put even when someone owns one
  select * into c from zt_companies where owner_id = me and not house for update;
  if not found then raise exception 'You don''t have a company yet'; end if;
  if char_length(n) < 2 or char_length(n) > 32 then raise exception 'Company names are 2 to 32 characters'; end if;
  if tk !~ '^[A-Z]{3,4}$' or tk = 'ZSX' then raise exception 'Tickers are 3 or 4 capital letters, like ZEET'; end if;
  if not zt_clean_name(n) or not zt_clean_name(tk) or not zt_clean_name(p_blurb) then raise exception 'Keep it clean: that name has a word we don''t allow'; end if;
  if tk <> c.ticker and exists (select 1 from zt_companies where ticker = tk) then raise exception 'That ticker is taken. Try another one'; end if;
  update zt_companies set name = n, ticker = tk, blurb = nullif(btrim(p_blurb), '') where ticker = c.ticker;
  return jsonb_build_object('ok', true, 'ticker', tk);
end $$;

-- ============ 4. buyouts ============
create table if not exists public.zt_buyouts (
  id bigint generated always as identity primary key,
  ticker text not null references public.zt_companies(ticker) on update cascade on delete cascade,
  buyer_id uuid not null references public.zt_profiles(id) on delete cascade,
  seller_id uuid references public.zt_profiles(id) on delete set null,
  offer numeric not null check (offer > 0),
  status text not null default 'pending' check (status in ('pending','accepted','denied','cancelled','expired')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists zt_buyouts_seller on public.zt_buyouts (seller_id) where status = 'pending';
create index if not exists zt_buyouts_buyer on public.zt_buyouts (buyer_id, status);
alter table public.zt_buyouts enable row level security;
drop policy if exists zt_buyouts_read on public.zt_buyouts;
create policy zt_buyouts_read on public.zt_buyouts for select to authenticated using (buyer_id = (select auth.uid()) or seller_id = (select auth.uid()));

-- the lowest offer an owner can be sent: what the company is worth on the board, with a floor
create or replace function public.zt_buyout_min(c zt_companies) returns numeric language sql immutable as $$
  select case when c.house then round(coalesce(c.sale_price, 4000) * 0.5) else greatest(250, round(c.price * 50)) end
$$;

-- refund a pending offer and close it
create or replace function public.zt_buyout_close(p_id bigint, p_status text) returns zt_buyouts
language plpgsql security definer set search_path = public as $$
declare b zt_buyouts;
begin
  update zt_buyouts set status = p_status, decided_at = now() where id = p_id and status = 'pending' returning * into b;
  if found and p_status <> 'accepted' then update zt_profiles set zc = zc + b.offer where id = b.buyer_id; end if;
  return b;
end $$;
revoke all on function public.zt_buyout_close(bigint, text) from public, anon, authenticated;

create or replace function public.zt_buyout_offer(p_ticker text, p_offer numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c zt_companies; bal numeric; mn numeric; o numeric := round(coalesce(p_offer, 0)); v_id bigint; need int; kind text;
begin
  if me is null then raise exception 'Not signed in'; end if;
  select * into c from zt_companies where ticker = upper(p_ticker);
  if not found then raise exception 'No company with that ticker'; end if;
  if c.ticker = 'ZEET' then raise exception 'ZeeT Corp is never for sale'; end if;
  if c.owner_id is null then raise exception 'Nobody owns % yet', c.ticker; end if;
  if c.owner_id = me then raise exception 'You already own %', c.ticker; end if;
  need := 8; kind := 'gang';
  if c.house then need := 12; kind := 'big ZSX'; end if;
  if zt_level_of(me) < need then raise exception 'Buyouts unlock at level % for this one', need; end if;
  if exists (select 1 from zt_companies where owner_id = me and house = c.house) then
    raise exception 'You already run a % company. One of each kind max', kind;
  end if;
  mn := zt_buyout_min(c);
  if o < mn then raise exception 'The lowest offer for % is % ZeeTCoin', c.ticker, mn; end if;
  if o > 1000000 then raise exception 'That offer is too big'; end if;
  if exists (select 1 from zt_buyouts where buyer_id = me and status = 'pending') then raise exception 'You already have an offer out. Wait for an answer or cancel it'; end if;
  if (select count(*) from zt_buyouts where buyer_id = me and created_at > now() - interval '1 day') >= 5 then raise exception 'That''s 5 offers today. Try again tomorrow'; end if;
  select zc into bal from zt_profiles where id = me for update;
  if bal < o then raise exception 'Not enough ZeeTCoin for that offer'; end if;
  -- the coins are held until the owner answers; a no, a cancel or 3 days of silence gives them back
  update zt_profiles set zc = zc - o where id = me;
  insert into zt_buyouts (ticker, buyer_id, seller_id, offer) values (c.ticker, me, c.owner_id, o) returning zt_buyouts.id into v_id;
  perform zt_queue_push(c.owner_id, 'game', zt_name(me) || ' wants to buy ' || c.ticker, 'Offer: ' || o || ' ZeeTCoin. Open Stonks to take it or turn it down', 'buyout-' || v_id, '/?zsx=' || c.ticker);
  return jsonb_build_object('ok', true, 'id', v_id, 'offer', o);
end $$;

create or replace function public.zt_buyout_answer(p_id bigint, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); b zt_buyouts; c zt_companies; x record;
begin
  select * into b from zt_buyouts where id = p_id for update;
  if not found or b.seller_id is distinct from me then raise exception 'That offer isn''t yours to answer'; end if;
  if b.status <> 'pending' then raise exception 'That offer is already closed'; end if;
  select * into c from zt_companies where ticker = b.ticker for update;
  if not found or c.owner_id is distinct from me then
    perform zt_buyout_close(b.id, 'cancelled');
    raise exception 'You don''t own % anymore', b.ticker;
  end if;
  if not p_accept then
    perform zt_buyout_close(b.id, 'denied');
    perform zt_queue_push(b.buyer_id, 'game', zt_name(me) || ' kept ' || b.ticker, 'Your ' || b.offer || ' ZeeTCoin is back in your wallet', 'buyout-' || b.id, '/?zsx=' || b.ticker);
    return jsonb_build_object('ok', true, 'accepted', false);
  end if;
  -- the buyer could have picked up another company since offering
  if exists (select 1 from zt_companies where owner_id = b.buyer_id and house = c.house) then
    perform zt_buyout_close(b.id, 'cancelled');
    perform zt_queue_push(b.buyer_id, 'game', 'Your offer on ' || b.ticker || ' was cancelled', 'You run a company like that already, so your coins are back', 'buyout-' || b.id, '/?zsx=' || b.ticker);
    raise exception 'They run a company like that already, so the offer was cancelled';
  end if;
  perform zt_buyout_close(b.id, 'accepted');
  update zt_profiles set zc = zc + b.offer where id = me;
  update zt_companies set owner_id = b.buyer_id, fees_earned = 0, for_sale = false where ticker = c.ticker;
  insert into zt_stock_trades (ticker, user_id, side, shares, price, total) values (c.ticker, b.buyer_id, 'buyout', 0, c.price, b.offer);
  insert into zt_stock_news (ticker, headline, move) values (c.ticker, zt_name(b.buyer_id) || ' just bought ' || c.name || ' from ' || zt_name(me) || '. New boss just dropped', 0);
  perform zt_queue_push(b.buyer_id, 'game', 'You own ' || b.ticker || ' now', zt_name(me) || ' took your ' || b.offer || ' ZeeTCoin offer', 'buyout-' || b.id, '/?zsx=' || b.ticker);
  -- every other offer on it goes back to its buyer
  for x in select id, buyer_id, offer from zt_buyouts where ticker = c.ticker and status = 'pending' loop
    perform zt_buyout_close(x.id, 'cancelled');
    perform zt_queue_push(x.buyer_id, 'game', c.ticker || ' was sold to someone else', 'Your ' || x.offer || ' ZeeTCoin is back', 'buyout-' || x.id, '/?zsx=' || c.ticker);
  end loop;
  return jsonb_build_object('ok', true, 'accepted', true);
end $$;

create or replace function public.zt_buyout_cancel(p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare b zt_buyouts;
begin
  select * into b from zt_buyouts where id = p_id and buyer_id = auth.uid() and status = 'pending' for update;
  if not found then raise exception 'No open offer to cancel'; end if;
  perform zt_buyout_close(b.id, 'cancelled');
  return jsonb_build_object('ok', true);
end $$;

-- the house sells a few of its companies to players who grind for them
create or replace function public.zt_buy_house_company(p_ticker text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c zt_companies; bal numeric;
begin
  if me is null then raise exception 'Not signed in'; end if;
  select * into c from zt_companies where ticker = upper(p_ticker) for update;
  if not found then raise exception 'No company with that ticker'; end if;
  if c.ticker = 'ZEET' or not c.house or not c.for_sale or c.owner_id is not null then raise exception '% isn''t for sale', c.ticker; end if;
  if zt_level_of(me) < coalesce(c.sale_level, 12) then raise exception 'You need level % to buy %', coalesce(c.sale_level, 12), c.ticker; end if;
  if exists (select 1 from zt_companies where owner_id = me and house) then raise exception 'You already run a big ZSX company. One max'; end if;
  select zc into bal from zt_profiles where id = me for update;
  if bal < c.sale_price then raise exception 'You need % ZeeTCoin to buy %', c.sale_price, c.ticker; end if;
  update zt_profiles set zc = zc - c.sale_price where id = me;
  update zt_companies set owner_id = me, for_sale = false, fees_earned = 0 where ticker = c.ticker;
  insert into zt_stock_trades (ticker, user_id, side, shares, price, total) values (c.ticker, me, 'buyout', 0, c.price, c.sale_price);
  insert into zt_stock_news (ticker, headline, move) values (c.ticker, zt_name(me) || ' just bought ' || c.name || '. Main character energy', 0);
  return jsonb_build_object('ok', true, 'ticker', c.ticker);
end $$;

-- offers I sent and got, with names
create or replace function public.zt_my_buyouts()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select b.id, b.ticker, b.offer, b.status, b.created_at, b.buyer_id, b.seller_id,
      zt_name(b.buyer_id) as buyer_name, zt_name(b.seller_id) as seller_name, (b.buyer_id = auth.uid()) as mine
    from zt_buyouts b where (b.buyer_id = auth.uid() or b.seller_id = auth.uid())
      and (b.status = 'pending' or b.decided_at > now() - interval '3 days')
    limit 30) x
$$;

create or replace function public.zt_buyout_expire() returns void language plpgsql security definer set search_path = public as $$
declare x record;
begin
  for x in select id, buyer_id, ticker, offer from zt_buyouts where status = 'pending' and created_at < now() - interval '3 days' loop
    perform zt_buyout_close(x.id, 'expired');
    perform zt_queue_push(x.buyer_id, 'game', 'Your offer on ' || x.ticker || ' ran out', 'No answer in 3 days, so your ' || x.offer || ' ZeeTCoin is back', 'buyout-' || x.id, '/?zsx=' || x.ticker);
  end loop;
end $$;
revoke all on function public.zt_buyout_expire() from public, anon, authenticated;

do $$ begin
  alter table public.zt_stock_trades drop constraint if exists zt_stock_trades_side_check;
  alter table public.zt_stock_trades add constraint zt_stock_trades_side_check check (side in ('buy','sell','ipo','div','buyout'));
end $$;

-- the board also says what is for sale and what is paused
drop function if exists public.zt_stock_board();
create function public.zt_stock_board()
returns table(ticker text, name text, blurb text, owner_id uuid, owner_name text, price numeric, open_price numeric, high numeric, low numeric, volume bigint,
  shares_out bigint, created_at timestamptz, house boolean, sector text, div_rate numeric, for_sale boolean, sale_price numeric, sale_level int, halt_until timestamptz)
language sql stable security definer set search_path = public as $$
  select c.ticker, c.name, c.blurb, c.owner_id, coalesce(p.display_name, 'ZSX listed'), c.price, c.open_price, c.high, c.low, c.volume, c.shares_out, c.created_at,
    c.house, c.sector, c.div_rate, c.for_sale, c.sale_price, c.sale_level, case when c.halt_until > now() then c.halt_until end
  from zt_companies c left join zt_profiles p on p.id = c.owner_id
  order by c.house desc, c.price * greatest(c.shares_out, 1) desc
$$;

revoke all on function public.zt_stock_board(), public.zt_buyout_offer(text, numeric), public.zt_buyout_answer(bigint, boolean), public.zt_buyout_cancel(bigint),
  public.zt_buy_house_company(text), public.zt_my_buyouts(), public.zt_trade_stock(text, text, integer, numeric), public.zt_level_of(uuid) from public, anon;
grant execute on function public.zt_stock_board(), public.zt_buyout_offer(text, numeric), public.zt_buyout_answer(bigint, boolean), public.zt_buyout_cancel(bigint),
  public.zt_buy_house_company(text), public.zt_my_buyouts(), public.zt_trade_stock(text, text, integer, numeric) to authenticated;

-- ============ 5. the tick: paused stocks freeze, auto-sells wait out a pause, old offers run out ============
create or replace function public.zt_zsx_tick()
returns void language plpgsql security definer set search_path = public as $$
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

  if random() < 1.0 / 1440 then
    select sector into v_sector from zt_companies where house and sector is not null order by random() limit 1;
    if v_sector is not null then
      up := random() < 0.5 + (v_mood + v_cycle) * ticks * 10;
      v_sjump := (0.01 + random() * 0.015) * (case when up then 1 else -1 end);
      insert into zt_stock_news (ticker, headline, move) values ('ZSX', zt_sector_headline(v_sector, up), round(v_sjump, 4));
    end if;
  end if;

  for c in select * from zt_companies loop
    -- a paused stock stands still until the pause ends
    if c.halt_until is not null and c.halt_until > now() then continue; end if;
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
    if c.house then np := greatest(c.open_price * 0.8, least(c.open_price * 1.2, np));
    else np := greatest(c.open_price * 0.5, least(c.open_price * 2, np)); end if;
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

  for o in
    select so.*, co.price as now_price from zt_stock_orders so join zt_companies co on co.ticker = so.ticker
    where ((so.kind = 'stop' and co.price <= so.trigger_price) or (so.kind = 'take' and co.price >= so.trigger_price))
      and (co.halt_until is null or co.halt_until <= now())
    order by so.id limit 20
  loop
    select least(o.shares, coalesce((select shares from zt_holdings where user_id = o.user_id and ticker = o.ticker), 0)) into got;
    if got <= 0 then delete from zt_stock_orders where id = o.id; continue; end if;
    begin
      r := zt_trade_stock_as(o.user_id, o.ticker, 'sell', least(got, 500), null);
      delete from zt_stock_orders where id = o.id;
      perform zt_queue_push(o.user_id, 'game',
        case o.kind when 'stop' then 'Stop-loss hit on ' else 'Take-profit hit on ' end || o.ticker,
        'Sold ' || least(got, 500) || ' shares at ' || (r->>'price') || ' ZC for ' || (r->>'total') || ' ZC',
        'zsx-order-' || o.id, '/');
    exception when others then
      -- a pause that started this tick: keep the order for later; anything else, drop it and say so
      if sqlerrm not like 'Trading on % is paused%' then
        delete from zt_stock_orders where id = o.id;
        perform zt_queue_push(o.user_id, 'game', 'Auto-sell on ' || o.ticker || ' couldn''t sell', left(sqlerrm, 120), 'zsx-order-' || o.id, '/');
      end if;
    end;
  end loop;

  if random() < 0.01 then
    perform zt_buyout_expire();
    delete from zt_stock_candles where res = 'm' and t < now() - interval '3 days';
    delete from zt_stock_trades where sim and at < now() - interval '1 day';
    delete from zt_stock_news where at < now() - interval '30 days';
    delete from zt_stock_orders so where not exists (select 1 from zt_holdings h where h.user_id = so.user_id and h.ticker = so.ticker and h.shares > 0);
    begin delete from cron.job_run_details where end_time < now() - interval '2 days' and command like '%zt_zsx_tick%'; exception when others then null; end;
  end if;
end $$;
revoke all on function public.zt_zsx_tick() from public, anon, authenticated;

-- ============ 6. one gang company and one big company per person ============
alter table public.zt_companies drop constraint if exists zt_companies_owner_id_key;
create unique index if not exists zt_companies_owner_kind on public.zt_companies (owner_id, house) where owner_id is not null;
