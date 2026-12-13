-- v0.33: the ZeeT Stock Exchange (pretend shares bought with aura) + market values for limited badges.
-- Nothing here is real money. Aura can't be cashed out.

-- ======================= clean names (no swears) =======================
-- folds look-alike letters (0→o, 1→i, 3→e, 4→a, 5→s, 7→t, @→a, $→s, !→i) and drops everything that isn't a letter
create or replace function public.zt_fold_text(t text) returns text language sql immutable set search_path = public as $$
  select regexp_replace(translate(lower(coalesce(t, '')), '013457@$!|', 'oieastasii'), '[^a-z]', '', 'g')
$$;
-- true when a name or ticker is clean enough for a kid-safe app. Two lists: words that are never OK anywhere inside
-- a name, and words that are only blocked as a whole word (so "Grape Co", "Skill Gang" and "Peacock" still work).
create or replace function public.zt_clean_name(t text) returns boolean language plpgsql immutable set search_path = public as $$
declare f text := zt_fold_text(t); words text[]; w text;
begin
  if t is null or btrim(t) = '' then return true; end if;
  foreach w in array array['fuck','fuk','fck','fvck','shit','bitch','btch','cunt','nigg','whore','slut','retard','porn','nazi','dildo','jizz','penis','vagina','wank','twat','faggot','asshole','milf','kkk','pussy','bastard','motherf'] loop
    if position(w in f) > 0 then return false; end if;
  end loop;
  words := regexp_split_to_array(regexp_replace(translate(lower(t), '013457@$!|', 'oieastasii'), '[^a-z]+', ' ', 'g'), ' ');
  foreach w in array words loop
    if w = any (array['sex','sexy','cum','anal','kill','crap','damn','hoe','hoes','cock','dick','rape','tits','boob','boobs','arse','ass','piss','fag','wtf','stfu','gtfo','kys','nig','die','hell','drug','drugs','weed','gun','guns','hate','fart','poop','butt']) then return false; end if;
  end loop;
  return true;
end $$;

-- ======================= companies, shares, trades =======================
create table if not exists public.zt_companies (
  ticker text primary key check (ticker ~ '^[A-Z]{3,4}$'),
  owner_id uuid not null unique references public.zt_profiles(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 32),
  blurb text check (char_length(blurb) <= 140),
  price numeric(14,2) not null default 100 check (price >= 1),
  open_price numeric(14,2) not null default 100,  -- the price at the start of today (for the day's gain/loss)
  open_day date not null default current_date,
  high numeric(14,2) not null default 100,
  low numeric(14,2) not null default 100,
  volume bigint not null default 0,   -- shares traded today
  shares_out bigint not null default 0,  -- shares people hold
  created_at timestamptz not null default now()
);
create table if not exists public.zt_holdings (
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  ticker text not null references public.zt_companies(ticker) on delete cascade on update cascade,
  shares bigint not null check (shares >= 0),
  cost bigint not null default 0,  -- aura paid for the shares you still hold (for your average and gain/loss)
  primary key (user_id, ticker)
);
create index if not exists zt_holdings_t on public.zt_holdings(ticker);
create table if not exists public.zt_stock_trades (
  id bigint generated always as identity primary key,
  ticker text not null references public.zt_companies(ticker) on delete cascade on update cascade,
  user_id uuid references public.zt_profiles(id) on delete set null,
  side text not null check (side in ('buy','sell','ipo')),
  shares bigint not null,
  price numeric(14,2) not null,  -- price per share after the trade
  total bigint not null,         -- aura paid or received
  at timestamptz not null default now()
);
create index if not exists zt_stock_trades_t on public.zt_stock_trades(ticker, at desc);
create index if not exists zt_stock_trades_u on public.zt_stock_trades(user_id, at desc);
alter table public.zt_companies enable row level security;
alter table public.zt_holdings enable row level security;
alter table public.zt_stock_trades enable row level security;
drop policy if exists zt_companies_sel on public.zt_companies;
create policy zt_companies_sel on public.zt_companies for select to authenticated using (true);
drop policy if exists zt_holdings_sel on public.zt_holdings;
create policy zt_holdings_sel on public.zt_holdings for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists zt_stock_trades_sel on public.zt_stock_trades;
-- your own trades only; everyone gets the price history through zt_stock_history (no names in it)
create policy zt_stock_trades_sel on public.zt_stock_trades for select to authenticated using (user_id = (select auth.uid()));
grant select on public.zt_companies, public.zt_holdings, public.zt_stock_trades to authenticated;

-- roll the day over: today's open = last price
create or replace function public.zt_stock_roll(c public.zt_companies) returns public.zt_companies language plpgsql set search_path = public as $$
begin
  if c.open_day < current_date then
    update zt_companies set open_price = price, high = price, low = price, volume = 0, open_day = current_date where ticker = c.ticker returning * into c;
  end if;
  return c;
end $$;

-- start your company: pick a name and a 3-4 capital letter ticker. Costs 5,000 aura for 50 founder shares at 100 each
-- (exactly what you paid, so selling them right away can't make aura).
create or replace function public.zt_open_company(p_name text, p_ticker text, p_blurb text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); n text := btrim(coalesce(p_name, '')); tk text := upper(btrim(coalesce(p_ticker, ''))); bal bigint; cost constant bigint := 5000;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from zt_companies where owner_id = me) then raise exception 'You already have a company'; end if;
  if char_length(n) < 2 or char_length(n) > 32 then raise exception 'Company names are 2 to 32 characters'; end if;
  if tk !~ '^[A-Z]{3,4}$' then raise exception 'Tickers are 3 or 4 capital letters, like ZEET'; end if;
  if not zt_clean_name(n) or not zt_clean_name(tk) or not zt_clean_name(p_blurb) then raise exception 'Keep it clean: that name has a word we don''t allow'; end if;
  if exists (select 1 from zt_companies where ticker = tk) then raise exception 'That ticker is taken. Try another one'; end if;
  select points into bal from zt_profiles where id = me for update;
  if bal < cost then raise exception 'You need 5,000 aura to open a company'; end if;
  update zt_profiles set points = points - cost where id = me;
  insert into zt_companies (ticker, owner_id, name, blurb, shares_out) values (tk, me, n, nullif(btrim(p_blurb), ''), 50);
  insert into zt_holdings (user_id, ticker, shares, cost) values (me, tk, 50, cost);
  insert into zt_stock_trades (ticker, user_id, side, shares, price, total) values (tk, me, 'ipo', 50, 100, cost);
  return jsonb_build_object('ok', true, 'ticker', tk);
end $$;

-- rename / new blurb (the ticker can change too, as long as it's free)
create or replace function public.zt_edit_company(p_name text, p_ticker text, p_blurb text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c zt_companies; n text := btrim(coalesce(p_name, '')); tk text := upper(btrim(coalesce(p_ticker, '')));
begin
  select * into c from zt_companies where owner_id = me for update;
  if not found then raise exception 'You don''t have a company yet'; end if;
  if char_length(n) < 2 or char_length(n) > 32 then raise exception 'Company names are 2 to 32 characters'; end if;
  if tk !~ '^[A-Z]{3,4}$' then raise exception 'Tickers are 3 or 4 capital letters, like ZEET'; end if;
  if not zt_clean_name(n) or not zt_clean_name(tk) or not zt_clean_name(p_blurb) then raise exception 'Keep it clean: that name has a word we don''t allow'; end if;
  if tk <> c.ticker and exists (select 1 from zt_companies where ticker = tk) then raise exception 'That ticker is taken. Try another one'; end if;
  update zt_companies set name = n, ticker = tk, blurb = nullif(btrim(p_blurb), '') where ticker = c.ticker;
  return jsonb_build_object('ok', true, 'ticker', tk);
end $$;

-- buy or sell shares. The exchange is the other side of every trade: each share bought nudges the price up 0.5%,
-- each share sold nudges it down 0.5%, and a 2% fee on every trade stops quick flips from printing aura.
-- p_expect is the price you saw; if it moved more than 5% since, the trade stops so you can look again.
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
  -- the company owner earns a quarter of the fee when someone else trades their stock
  if c.owner_id <> me then
    owner_cut := fee / 4;
    if owner_cut > 0 then update zt_profiles set points = points + owner_cut where id = c.owner_id; end if;
  end if;
  update zt_companies set price = round(p, 2), high = greatest(high, round(p, 2)), low = least(low, round(p, 2)), volume = volume + p_shares where ticker = c.ticker;
  insert into zt_stock_trades (ticker, user_id, side, shares, price, total) values (c.ticker, me, p_side, p_shares, round(p, 2), total);
  return jsonb_build_object('ok', true, 'price', round(p, 2), 'total', total, 'fee', fee);
end $$;

-- price history for a chart: one point per trade, last 30 days (thinned to at most 120 points)
create or replace function public.zt_stock_history(p_ticker text) returns table (at timestamptz, price numeric)
language sql stable security definer set search_path = public as $$
  with t as (select at, price, row_number() over (order by at) rn, count(*) over () n from zt_stock_trades where ticker = upper(p_ticker) and at > now() - interval '30 days')
  select at, price from t where n <= 120 or rn % greatest(1, n / 120) = 0 or rn = n order by at
$$;

-- the board: every company with its day change (rolls stale days on read)
create or replace function public.zt_stock_board() returns table (ticker text, name text, blurb text, owner_id uuid, owner_name text, price numeric, open_price numeric, high numeric, low numeric, volume bigint, shares_out bigint, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  update zt_companies z set open_price = z.price, high = z.price, low = z.price, volume = 0, open_day = current_date where z.open_day < current_date;
  return query select c.ticker, c.name, c.blurb, c.owner_id, p.display_name, c.price, c.open_price, c.high, c.low, c.volume, c.shares_out, c.created_at
    from zt_companies c join zt_profiles p on p.id = c.owner_id order by c.price * c.shares_out desc, c.created_at;
end $$;

revoke all on function public.zt_open_company(text, text, text), public.zt_edit_company(text, text, text), public.zt_trade_stock(text, text, int, numeric), public.zt_stock_history(text), public.zt_stock_board(), public.zt_stock_roll(public.zt_companies) from public, anon;
grant execute on function public.zt_open_company(text, text, text), public.zt_edit_company(text, text, text), public.zt_trade_stock(text, text, int, numeric), public.zt_stock_history(text), public.zt_stock_board(), public.zt_clean_name(text) to authenticated;

-- ======================= market values for limited badges =======================
-- the market value is the average of the last 10 sales (90 days). With no sales yet it's 1,000 aura.
-- Listings must sit between half and double the market value, so nobody can dump for 1 aura or ask a billion.
create or replace function public.zt_badge_value(p_key text) returns jsonb language sql stable security definer set search_path = public as $$
  with s as (select price, at from zt_badge_trades where badge_key = p_key and at > now() - interval '90 days' order by at desc limit 10),
  w as (select price from zt_badge_trades where badge_key = p_key and at > now() - interval '7 days'),
  pw as (select price from zt_badge_trades where badge_key = p_key and at between now() - interval '14 days' and now() - interval '7 days')
  select jsonb_build_object(
    'value', coalesce(round((select avg(price) from s)), 1000),
    'sales', (select count(*) from s),
    'last', (select price from s order by at desc limit 1),
    'low', (select min(price) from s), 'high', (select max(price) from s),
    'week_avg', (select round(avg(price)) from w), 'prev_week_avg', (select round(avg(price)) from pw),
    'min', greatest(100, round(coalesce((select avg(price) from s), 1000) * 0.5)),
    'max', round(coalesce((select avg(price) from s), 1000) * 2))
$$;
revoke all on function public.zt_badge_value(text) from public, anon;
grant execute on function public.zt_badge_value(text) to authenticated;

create or replace function public.zt_list_badge(p_key text, p_price bigint) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v jsonb;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if not exists (select 1 from zt_user_badges where user_id = me and badge_key = p_key) then raise exception 'You don''t own that badge'; end if;
  if not coalesce((select tradable from zt_badges where key = p_key), false) then raise exception 'That badge can''t be traded'; end if;
  if p_price is null then delete from zt_badge_listings where user_id = me and badge_key = p_key; return; end if;
  v := zt_badge_value(p_key);
  if p_price < (v->>'min')::bigint or p_price > (v->>'max')::bigint then
    raise exception 'Price it between % and % aura (half to double the market value of %)', v->>'min', v->>'max', v->>'value';
  end if;
  insert into zt_badge_listings (user_id, badge_key, price) values (me, p_key, p_price)
  on conflict (user_id, badge_key) do update set price = excluded.price, created_at = now();
end $$;
