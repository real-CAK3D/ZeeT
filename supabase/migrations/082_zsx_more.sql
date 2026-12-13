-- v0.34: a fuller ZeeT Stock Exchange (ZSX).
-- Chart ranges, all-time high/low, week and month change, holder counts, sparklines for the board,
-- an anonymous trade tape (never says who traded), and the owner's fee earnings.

alter table public.zt_companies add column if not exists fees_earned bigint not null default 0;

-- same trade as 080, plus: the owner's cut is counted on the company so they can see what they've earned
create or replace function public.zt_trade_stock(p_ticker text, p_side text, p_shares int, p_expect numeric) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c zt_companies; h zt_holdings; bal bigint; p numeric; gross numeric := 0; i int; total bigint; fee bigint; owner_cut bigint;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if p_side not in ('buy','sell') then raise exception 'Buy or sell?'; end if;
  if p_shares is null or p_shares < 1 or p_shares > 100 then raise exception 'Trade 1 to 100 shares at a time'; end if;
  select * into c from zt_companies where ticker = upper(p_ticker) for update;
  if not found then raise exception 'No company with that ticker'; end if;
  c := zt_stock_roll(c);
  if p_expect is not null and abs(c.price - p_expect) > p_expect * 0.05 then raise exception 'The price moved. Take another look'; end if;
  p := c.price;
  if p_side = 'buy' then
    for i in 1..p_shares loop gross := gross + p; p := p * 1.005; end loop;
    fee := ceil(gross * 0.02); total := ceil(gross) + fee;
    select points into bal from zt_profiles where id = me for update;
    if bal < total then raise exception 'Not enough aura for that many shares'; end if;
    update zt_profiles set points = points - total where id = me;
    insert into zt_holdings (user_id, ticker, shares, cost) values (me, c.ticker, p_shares, total)
      on conflict (user_id, ticker) do update set shares = zt_holdings.shares + excluded.shares, cost = zt_holdings.cost + excluded.cost;
    update zt_companies set shares_out = shares_out + p_shares where ticker = c.ticker;
  else
    select * into h from zt_holdings where user_id = me and ticker = c.ticker for update;
    if not found or h.shares < p_shares then raise exception 'You don''t have that many shares'; end if;
    for i in 1..p_shares loop p := greatest(1, p / 1.005); gross := gross + p; end loop;
    fee := ceil(gross * 0.02); total := floor(gross) - fee;
    update zt_profiles set points = points + total where id = me;
    update zt_holdings set shares = shares - p_shares, cost = case when shares = p_shares then 0 else cost - (cost * p_shares / shares) end where user_id = me and ticker = c.ticker;
    delete from zt_holdings where user_id = me and ticker = c.ticker and shares = 0;
    update zt_companies set shares_out = greatest(0, shares_out - p_shares) where ticker = c.ticker;
  end if;
  if c.owner_id <> me then
    owner_cut := fee / 4;
    if owner_cut > 0 then
      update zt_profiles set points = points + owner_cut where id = c.owner_id;
      update zt_companies set fees_earned = fees_earned + owner_cut where ticker = c.ticker;
    end if;
  end if;
  update zt_companies set price = round(p, 2), high = greatest(high, round(p, 2)), low = least(low, round(p, 2)), volume = volume + p_shares where ticker = c.ticker;
  insert into zt_stock_trades (ticker, user_id, side, shares, price, total) values (c.ticker, me, p_side, p_shares, round(p, 2), total);
  return jsonb_build_object('ok', true, 'price', round(p, 2), 'total', total, 'fee', fee);
end $$;

-- chart points for a range (1 = today, 7, 30, 3650 = all). Starts from the last price before the range so the line
-- doesn't begin mid-air. Thinned to at most 150 points. Never says who traded.
create or replace function public.zt_stock_history(p_ticker text, p_days int) returns table (at timestamptz, price numeric)
language sql stable security definer set search_path = public as $$
  with lim as (select now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 3650))) as since),
  before as (select (select since from lim) as at, s.price from zt_stock_trades s where s.ticker = upper(p_ticker) and s.at <= (select since from lim) order by s.at desc limit 1),
  t as (select s.at, s.price, row_number() over (order by s.at) rn, count(*) over () n from zt_stock_trades s where s.ticker = upper(p_ticker) and s.at > (select since from lim))
  select * from (select b.at, b.price from before b union all select t.at, t.price from t where t.n <= 150 or t.rn % greatest(1, t.n / 150) = 0 or t.rn = t.n) z order by z.at
$$;

-- one company's extra numbers for its page
create or replace function public.zt_stock_info(p_ticker text) returns jsonb
language sql stable security definer set search_path = public as $$
  with c as (select * from zt_companies where ticker = upper(p_ticker)),
  t as (select s.price, s.at from zt_stock_trades s where s.ticker = upper(p_ticker))
  select jsonb_build_object(
    'ath', (select max(price) from t),
    'atl', (select min(price) from t),
    'week_ago', coalesce((select price from t where at <= now() - interval '7 days' order by at desc limit 1), (select price from t order by at limit 1)),
    'month_ago', coalesce((select price from t where at <= now() - interval '30 days' order by at desc limit 1), (select price from t order by at limit 1)),
    'trades', (select count(*) from t),
    'trades_today', (select count(*) from t where at >= date_trunc('day', now())),
    'holders', (select count(*) from zt_holdings h where h.ticker = upper(p_ticker) and h.shares > 0),
    -- only the owner sees what their company has earned them
    'fees_earned', (select case when c.owner_id = auth.uid() then c.fees_earned end from c)
  )
$$;

-- tiny 7-day lines for the board: up to 16 points per company
create or replace function public.zt_stock_sparks() returns table (ticker text, pts numeric[])
language sql stable security definer set search_path = public as $$
  select c.ticker, coalesce((
    select array_agg(x.price order by x.at) from (
      select s.at, s.price, row_number() over (order by s.at) rn, count(*) over () n
      from zt_stock_trades s where s.ticker = c.ticker and s.at > now() - interval '7 days'
    ) x where x.n <= 16 or x.rn % greatest(1, x.n / 16) = 0 or x.rn = x.n
  ), array[c.price]) from zt_companies c
$$;

-- the tape: the latest trades on the whole exchange, anonymous (ticker, buy/sell, shares, price, when)
create or replace function public.zt_stock_tape(p_limit int default 20) returns table (ticker text, side text, shares bigint, price numeric, at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.ticker, s.side, s.shares, s.price, s.at from zt_stock_trades s order by s.at desc limit greatest(1, least(coalesce(p_limit, 20), 50))
$$;

revoke all on function public.zt_trade_stock(text, text, int, numeric), public.zt_stock_history(text, int), public.zt_stock_info(text), public.zt_stock_sparks(), public.zt_stock_tape(int) from public, anon;
grant execute on function public.zt_trade_stock(text, text, int, numeric), public.zt_stock_history(text, int), public.zt_stock_info(text), public.zt_stock_sparks(), public.zt_stock_tape(int) to authenticated;
