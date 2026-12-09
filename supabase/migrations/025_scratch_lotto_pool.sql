-- v0.11: scratch-off tickets, the ZeeT Lotto and the monthly pool. Points only (no money value).
-- The server decides every result at purchase; scratching only reveals it.

-- ---------- cards (admin can change price and payouts) ----------
create table if not exists public.zt_scratch_cards (
  id text primary key,
  name text not null,
  price int not null check (price between 1 and 100000000),
  lotto_share numeric not null check (lotto_share between 0 and 1),
  -- [{ "amount": 5000, "chance": 9.5 }, ...] lowest prize first; chance is % per ticket
  prizes jsonb not null,
  active boolean not null default true,
  sort int not null default 0
);
alter table public.zt_scratch_cards enable row level security;
drop policy if exists zt_scratch_cards_admin on public.zt_scratch_cards;
create policy zt_scratch_cards_admin on public.zt_scratch_cards for select to authenticated using (zt_has_perm('manage_app'));

insert into public.zt_scratch_cards (id, name, price, lotto_share, sort, prizes) values
 ('quick', 'Quick Points', 2500, 0.05, 1, '[{"amount":2500,"chance":16},{"amount":5000,"chance":9.5},{"amount":10000,"chance":4.8},{"amount":25000,"chance":1.5},{"amount":50000,"chance":0.35}]'),
 ('spin', 'Spin & Win', 5000, 0.15, 2, '[{"amount":5000,"chance":14},{"amount":10000,"chance":9},{"amount":25000,"chance":4},{"amount":50000,"chance":1.4},{"amount":150000,"chance":0.3}]'),
 ('match3', 'Match 3X', 10000, 0.25, 3, '[{"amount":10000,"chance":12},{"amount":20000,"chance":8},{"amount":50000,"chance":4.2},{"amount":100000,"chance":2},{"amount":400000,"chance":0.25}]'),
 ('treasure', 'Treasure Hunt', 25000, 0.50, 4, '[{"amount":25000,"chance":11},{"amount":50000,"chance":8},{"amount":125000,"chance":4.2},{"amount":250000,"chance":1.8},{"amount":500000,"chance":0.3},{"amount":1000000,"chance":0.1}]'),
 ('royal', 'Royal Numbers', 50000, 0.75, 5, '[{"amount":50000,"chance":10},{"amount":100000,"chance":8},{"amount":250000,"chance":4.4},{"amount":500000,"chance":2},{"amount":2500000,"chance":0.08}]'),
 ('blowout', 'Points Blowout', 100000, 1.00, 6, '[{"amount":100000,"chance":10},{"amount":200000,"chance":8},{"amount":500000,"chance":5},{"amount":1000000,"chance":2},{"amount":10000000,"chance":0.03}]')
on conflict (id) do nothing;

-- ---------- lotto settings + jackpot ----------
create table if not exists public.zt_lotto (
  id int primary key default 1 check (id = 1),
  jackpot bigint not null default 50000,
  seed bigint not null default 50000,          -- jackpot never drops below this after a win
  grow_per_user int not null default 1000,     -- added each day per active user
  odds int not null default 500,               -- 1 in N tickets hits the lotto (hidden from players)
  daily_limit int not null default 5,          -- scratch tickets per person per day (UTC)
  max_lotto_per_day int not null default 2,    -- a 3rd lotto hit in one day doesn't happen
  last_grow date
);
insert into public.zt_lotto (id) values (1) on conflict do nothing;
alter table public.zt_lotto enable row level security;
drop policy if exists zt_lotto_admin on public.zt_lotto;
create policy zt_lotto_admin on public.zt_lotto for select to authenticated using (zt_has_perm('manage_app'));

-- ---------- tickets ----------
create table if not exists public.zt_scratch_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  card_id text not null,
  price int not null,
  tier int not null default -1,                -- index into the card's prizes, -1 = no win
  prize bigint not null default 0,
  lotto bigint not null default 0,
  created_at timestamptz not null default now(),
  revealed_at timestamptz
);
create index if not exists zt_scratch_tickets_user on public.zt_scratch_tickets (user_id, created_at desc);
alter table public.zt_scratch_tickets enable row level security;
drop policy if exists zt_scratch_tickets_sel on public.zt_scratch_tickets;
create policy zt_scratch_tickets_sel on public.zt_scratch_tickets for select to authenticated
  using (user_id = (select auth.uid()) or zt_has_perm('manage_app'));

-- what players see: prices and prize amounts, never the chances
create or replace function public.zt_scratch_catalog() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'cards', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'price', price, 'lotto_share', lotto_share,
        'amounts', (select jsonb_agg((p->>'amount')::bigint order by (p->>'amount')::bigint) from jsonb_array_elements(prizes) p))
        order by sort) from zt_scratch_cards where active), '[]'::jsonb),
    'jackpot', (select jackpot from zt_lotto where id = 1),
    'daily_limit', (select daily_limit from zt_lotto where id = 1),
    'used_today', (select count(*) from zt_scratch_tickets where user_id = auth.uid() and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'))
$$;

create or replace function public.zt_scratch_buy(p_card text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c zt_scratch_cards; l zt_lotto; pts bigint; used int; r numeric; acc numeric := 0;
  t int := -1; amt bigint := 0; lot bigint := 0; hits int; i int; n int; tid uuid; today timestamptz;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if coalesce(zt_restriction(me), '') in ('ban', 'timeout') then raise exception 'You can''t play right now'; end if;
  select * into c from zt_scratch_cards where id = p_card and active;
  if not found then raise exception 'That ticket isn''t on sale'; end if;
  select * into l from zt_lotto where id = 1 for update;
  today := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  select count(*), count(*) filter (where lotto > 0) into used, hits from zt_scratch_tickets where user_id = me and created_at >= today;
  if used >= l.daily_limit then raise exception 'That''s all % tickets for today. More tomorrow!', l.daily_limit; end if;
  select points into pts from zt_profiles where id = me for update;
  if pts < c.price then raise exception 'You need % more points', c.price - pts; end if;
  update zt_profiles set points = points - c.price where id = me;

  -- the prize: walk the table with one random roll
  r := random() * 100;
  n := jsonb_array_length(c.prizes);
  for i in 0 .. n - 1 loop
    acc := acc + (c.prizes -> i ->> 'chance')::numeric;
    if r < acc then t := i; amt := (c.prizes -> i ->> 'amount')::bigint; exit; end if;
  end loop;

  -- the lotto: 1 in N, at most max_lotto_per_day hits per person per day
  if l.odds > 0 and hits < l.max_lotto_per_day and random() < 1.0 / l.odds then
    lot := floor(l.jackpot * c.lotto_share);
    if lot > 0 then
      update zt_lotto set jackpot = greatest(jackpot - lot, seed) where id = 1;
    end if;
  end if;

  insert into zt_scratch_tickets (user_id, card_id, price, tier, prize, lotto)
  values (me, c.id, c.price, t, amt, lot) returning id into tid;
  return jsonb_build_object('id', tid, 'card', c.id, 'tier', t, 'prize', amt, 'lotto', lot,
    'amounts', (select jsonb_agg((p->>'amount')::bigint order by (p->>'amount')::bigint) from jsonb_array_elements(c.prizes) p));
end $$;

-- pays out when the ticket is scratched (or opened again later)
create or replace function public.zt_scratch_reveal(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tk zt_scratch_tickets;
begin
  select * into tk from zt_scratch_tickets where id = p_id and user_id = auth.uid() for update;
  if not found then raise exception 'Ticket not found'; end if;
  if tk.revealed_at is not null then return jsonb_build_object('ok', true, 'paid', 0); end if;
  update zt_scratch_tickets set revealed_at = now() where id = p_id;
  if tk.prize + tk.lotto > 0 then
    update zt_profiles set points = points + tk.prize + tk.lotto where id = auth.uid();
  end if;
  return jsonb_build_object('ok', true, 'paid', tk.prize + tk.lotto);
end $$;

-- tickets bought but not scratched yet (finish them later)
create or replace function public.zt_scratch_unrevealed() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'card', t.card_id, 'tier', t.tier, 'prize', t.prize, 'lotto', t.lotto,
      'amounts', (select jsonb_agg((p->>'amount')::bigint order by (p->>'amount')::bigint) from jsonb_array_elements(c.prizes) p))
      order by t.created_at), '[]'::jsonb)
  from zt_scratch_tickets t join zt_scratch_cards c on c.id = t.card_id
  where t.user_id = auth.uid() and t.revealed_at is null
$$;

-- admin: change a card (price, payouts, lotto share, on sale) and the lotto settings
create or replace function public.zt_scratch_save(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare total numeric;
begin
  if not zt_has_perm('manage_app') then raise exception 'Not allowed'; end if;
  select sum((x->>'chance')::numeric) into total from jsonb_array_elements(p->'prizes') x;
  if total > 100 then raise exception 'Prize chances add up to more than 100%%'; end if;
  if exists (select 1 from jsonb_array_elements(p->'prizes') x where (x->>'amount')::bigint < 1 or (x->>'chance')::numeric < 0) then
    raise exception 'Every prize needs an amount and a chance of 0 or more';
  end if;
  update zt_scratch_cards set
    name = coalesce(nullif(trim(p->>'name'), ''), name),
    price = (p->>'price')::int,
    lotto_share = least(1, greatest(0, (p->>'lotto_share')::numeric)),
    prizes = (select jsonb_agg(jsonb_build_object('amount', (x->>'amount')::bigint, 'chance', (x->>'chance')::numeric) order by (x->>'amount')::bigint)
              from jsonb_array_elements(p->'prizes') x),
    active = coalesce((p->>'active')::boolean, active)
  where id = p->>'id';
  perform zt_audit('scratch.card', p);
end $$;

create or replace function public.zt_lotto_save(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not zt_has_perm('manage_app') then raise exception 'Not allowed'; end if;
  update zt_lotto set
    jackpot = greatest(0, coalesce((p->>'jackpot')::bigint, jackpot)),
    seed = greatest(0, coalesce((p->>'seed')::bigint, seed)),
    grow_per_user = greatest(0, coalesce((p->>'grow_per_user')::int, grow_per_user)),
    odds = greatest(0, coalesce((p->>'odds')::int, odds)),
    daily_limit = least(100, greatest(0, coalesce((p->>'daily_limit')::int, daily_limit))),
    max_lotto_per_day = greatest(0, coalesce((p->>'max_lotto_per_day')::int, max_lotto_per_day))
  where id = 1;
  perform zt_audit('scratch.lotto', p);
end $$;

-- every day: jackpot grows by grow_per_user for each person active yesterday (5+ minutes)
create or replace function public.zt_lotto_grow() returns void
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'utc')::date; n int;
begin
  if (select last_grow from zt_lotto where id = 1) is not distinct from d then return; end if;
  select count(distinct user_id) into n from zt_activity where day = d - 1 and minutes >= 5;
  update zt_lotto set jackpot = jackpot + grow_per_user::bigint * greatest(n, 0), last_grow = d where id = 1;
end $$;

-- ---------- monthly pool ----------
create table if not exists public.zt_pool_rounds (
  month date primary key,          -- first day of the month (UTC)
  total bigint not null default 0,
  winner_id uuid references public.zt_profiles(id) on delete set null,
  winner_name text,
  won bigint,
  drawn_at timestamptz
);
alter table public.zt_pool_rounds enable row level security;
drop policy if exists zt_pool_rounds_sel on public.zt_pool_rounds;
create policy zt_pool_rounds_sel on public.zt_pool_rounds for select to authenticated using (true);

create table if not exists public.zt_pool_entries (
  id bigserial primary key,
  month date not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount bigint not null check (amount > 0),
  week date not null,              -- Monday of that week
  ticket boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists zt_pool_one_ticket_a_week on public.zt_pool_entries (month, user_id, week) where ticket;
alter table public.zt_pool_entries enable row level security;
drop policy if exists zt_pool_entries_sel on public.zt_pool_entries;
create policy zt_pool_entries_sel on public.zt_pool_entries for select to authenticated
  using (user_id = (select auth.uid()) or zt_has_perm('manage_app'));

create or replace function public.zt_pool_contribute(p_amount bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); m date := date_trunc('month', now() at time zone 'utc')::date;
  w date := date_trunc('week', now() at time zone 'utc')::date; pts bigint; got boolean;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if coalesce(zt_restriction(me), '') in ('ban', 'timeout') then raise exception 'You can''t play right now'; end if;
  if p_amount is null or p_amount < 1 then raise exception 'Put in at least 1 point'; end if;
  select points into pts from zt_profiles where id = me for update;
  if pts < p_amount then raise exception 'You only have % points', pts; end if;
  update zt_profiles set points = points - p_amount where id = me;
  insert into zt_pool_rounds (month) values (m) on conflict do nothing;
  update zt_pool_rounds set total = total + p_amount where month = m;
  got := not exists (select 1 from zt_pool_entries where month = m and user_id = me and week = w and ticket);
  insert into zt_pool_entries (month, user_id, amount, week, ticket) values (m, me, p_amount, w, got);
  return jsonb_build_object('ok', true, 'ticket', got, 'total', (select total from zt_pool_rounds where month = m));
end $$;

create or replace function public.zt_pool_info() returns jsonb
language sql stable security definer set search_path = public as $$
  with m as (select date_trunc('month', now() at time zone 'utc')::date as month,
                    date_trunc('week', now() at time zone 'utc')::date as week)
  select jsonb_build_object(
    'month', (select month from m),
    'total', coalesce((select total from zt_pool_rounds r, m where r.month = m.month), 0),
    'tickets', (select count(*) from zt_pool_entries e, m where e.month = m.month and e.ticket),
    'my_tickets', (select count(*) from zt_pool_entries e, m where e.month = m.month and e.ticket and e.user_id = auth.uid()),
    'my_total', coalesce((select sum(amount) from zt_pool_entries e, m where e.month = m.month and e.user_id = auth.uid()), 0),
    'ticket_this_week', exists (select 1 from zt_pool_entries e, m where e.month = m.month and e.week = m.week and e.ticket and e.user_id = auth.uid()),
    'last', (select jsonb_build_object('month', month, 'winner', winner_name, 'won', won) from zt_pool_rounds where drawn_at is not null order by month desc limit 1))
$$;

-- 1st of every month: draw one ticket from last month; the winner takes the whole pool.
-- No tickets: the pool rolls over into this month.
create or replace function public.zt_pool_draw() returns void
language plpgsql security definer set search_path = public as $$
declare rd zt_pool_rounds; e zt_pool_entries; cur date := date_trunc('month', now() at time zone 'utc')::date; nm text;
begin
  for rd in select * from zt_pool_rounds where month < cur and drawn_at is null for update loop
    select * into e from zt_pool_entries where month = rd.month and ticket order by random() limit 1;
    if found then
      select display_name into nm from zt_profiles where id = e.user_id;
      update zt_profiles set points = points + rd.total where id = e.user_id;
      update zt_pool_rounds set winner_id = e.user_id, winner_name = nm, won = rd.total, drawn_at = now() where month = rd.month;
      perform zt_queue_push(e.user_id, 'prize', '🏆 You won the monthly pool!', rd.total || ' points are yours', 'pool-' || rd.month, '/');
    else
      insert into zt_pool_rounds (month) values (cur) on conflict do nothing;
      update zt_pool_rounds set total = total + rd.total where month = cur;
      update zt_pool_rounds set won = 0, drawn_at = now() where month = rd.month;
    end if;
  end loop;
end $$;

alter table public.zt_push_out drop constraint if exists zt_push_out_kind_check;
alter table public.zt_push_out add constraint zt_push_out_kind_check check (kind in ('dm', 'call', 'event', 'ticket', 'prize'));

-- permissions: players call these; the cron-only ones are not callable by anyone
revoke execute on function public.zt_scratch_catalog(), public.zt_scratch_buy(text), public.zt_scratch_reveal(uuid),
  public.zt_scratch_unrevealed(), public.zt_scratch_save(jsonb), public.zt_lotto_save(jsonb),
  public.zt_pool_contribute(bigint), public.zt_pool_info(), public.zt_lotto_grow(), public.zt_pool_draw() from public, anon;
grant execute on function public.zt_scratch_catalog(), public.zt_scratch_buy(text), public.zt_scratch_reveal(uuid),
  public.zt_scratch_unrevealed(), public.zt_scratch_save(jsonb), public.zt_lotto_save(jsonb),
  public.zt_pool_contribute(bigint), public.zt_pool_info() to authenticated;
revoke execute on function public.zt_lotto_grow(), public.zt_pool_draw() from authenticated;

select cron.schedule('zt-lotto-grow', '2 0 * * *', 'select public.zt_lotto_grow()');
select cron.schedule('zt-pool-draw', '5 0 1 * *', 'select public.zt_pool_draw()');
