-- 057: bot brains and bot rooms.
-- Every user's bot (and ZeeT Bot) gets a memory people can see and edit: notes they write, facts it learns in chat.
-- Each brain has a size budget (characters), shown as "left". Private info (phone, email, address) is refused.
-- The Bot Room is a little 3D home for the bot. Its key unlocks a day after sign-up; then you buy the room with aura.
-- Buying it also wakes up the bot's brain.

create table if not exists public.zt_bot_brain (
  id bigserial primary key,
  owner_id uuid not null references public.zt_profiles(id) on delete cascade,
  bot text not null default 'mine' check (bot in ('mine', 'zeet')),
  kind text not null check (kind in ('note', 'fact')),
  k text,
  v text not null,
  source text not null default 'you' check (source in ('you', 'chat')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (char_length(v) between 1 and 300),
  check (k is null or char_length(k) between 1 and 40),
  check (kind = 'note' or k is not null)
);
create index if not exists zt_bot_brain_owner on public.zt_bot_brain(owner_id, bot);
create unique index if not exists zt_bot_brain_fact on public.zt_bot_brain(owner_id, bot, lower(k)) where kind = 'fact';
alter table public.zt_bot_brain enable row level security;
drop policy if exists zt_bot_brain_own on public.zt_bot_brain;
create policy zt_bot_brain_own on public.zt_bot_brain for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create or replace function public.zt_brain_size(p_bot text) returns int language sql immutable as $$ select case when p_bot = 'zeet' then 4000 else 2000 end $$;

-- the brain only works once the room is bought; size budget; nothing private; kid-safe words
create or replace function public.zt_bot_brain_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare used int; txt text := coalesce(new.k, '') || ' ' || new.v;
begin
  if new.bot = 'mine' and not exists (select 1 from zt_bot_home where owner_id = new.owner_id and bought_at is not null) then
    raise exception 'Unlock your Bot Room first'; end if;
  if txt ~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' then raise exception 'Keep emails out of your bot''s memory'; end if;
  if txt ~ '(\d[\s().-]*){7,}' then raise exception 'Keep phone numbers and long numbers out of your bot''s memory'; end if;
  if txt ~* '\m\d{1,5}\s+\w+(\s\w+)?\s+(street|st|avenue|ave|road|rd|drive|dr|lane|ln|court|ct|boulevard|blvd|way)\M' then
    raise exception 'Keep your address out of your bot''s memory'; end if;
  if txt ~* '\m(password|passcode|pin code)\M' then raise exception 'Never tell a bot your passwords'; end if;
  select coalesce(sum(char_length(coalesce(k, '')) + char_length(v)), 0) into used
    from zt_bot_brain where owner_id = new.owner_id and bot = new.bot and id <> coalesce(new.id, -1);
  if used + char_length(coalesce(new.k, '')) + char_length(new.v) > zt_brain_size(new.bot) then
    raise exception 'Your bot''s memory is full. Delete something first'; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists zt_bot_brain_guard on public.zt_bot_brain;
create trigger zt_bot_brain_guard before insert or update on public.zt_bot_brain for each row execute function public.zt_bot_brain_guard();

-- ---------- the Bot Room ----------
create table if not exists public.zt_bot_home (
  owner_id uuid primary key references public.zt_profiles(id) on delete cascade,
  bought_at timestamptz,
  paid int not null default 0,
  layout jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.zt_bot_home enable row level security;
drop policy if exists zt_bot_home_read on public.zt_bot_home;
create policy zt_bot_home_read on public.zt_bot_home for select to authenticated using (owner_id = auth.uid());

-- price and key wait live in zt_app_config.data.bot_room, so creators can change them
create or replace function public.zt_bot_room_rules() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'price', coalesce((select (data->'bot_room'->>'price')::int from zt_app_config where id = 1), 2000),
    'key_hours', coalesce((select (data->'bot_room'->>'key_hours')::int from zt_app_config where id = 1), 24)) $$;

create or replace function public.zt_bot_room_status() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'price', (zt_bot_room_rules()->>'price')::int,
    'key_at', p.created_at + make_interval(hours => (zt_bot_room_rules()->>'key_hours')::int),
    'key', now() >= p.created_at + make_interval(hours => (zt_bot_room_rules()->>'key_hours')::int),
    'owned', h.bought_at is not null,
    'bought_at', h.bought_at,
    'layout', coalesce(h.layout, '{}'::jsonb),
    'points', p.points)
  from zt_profiles p left join zt_bot_home h on h.owner_id = p.id where p.id = auth.uid() $$;
grant execute on function public.zt_bot_room_status() to authenticated;

create or replace function public.zt_bot_room_buy() returns jsonb
language plpgsql security definer set search_path = public as $$
declare p zt_profiles; price int := (zt_bot_room_rules()->>'price')::int; hrs int := (zt_bot_room_rules()->>'key_hours')::int;
begin
  select * into p from zt_profiles where id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'Sign in first'); end if;
  if exists (select 1 from zt_bot_home where owner_id = p.id and bought_at is not null) then return jsonb_build_object('ok', false, 'reason', 'You already own your Bot Room'); end if;
  if now() < p.created_at + make_interval(hours => hrs) then return jsonb_build_object('ok', false, 'reason', 'Your key unlocks after your first day on ZeeT'); end if;
  if p.points < price then return jsonb_build_object('ok', false, 'reason', 'Not enough aura'); end if;
  update zt_profiles set points = points - price where id = p.id;
  insert into zt_bot_home (owner_id, bought_at, paid) values (p.id, now(), price)
    on conflict (owner_id) do update set bought_at = now(), paid = excluded.paid, updated_at = now();
  perform zt_audit('bot_room_buy', jsonb_build_object('price', price));
  return jsonb_build_object('ok', true, 'balance', p.points - price);
end $$;
grant execute on function public.zt_bot_room_buy() to authenticated;

-- save a layout: known furniture only, a sensible amount, positions inside the room
create or replace function public.zt_bot_room_save(p_layout jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it jsonb; n int := 0;
begin
  if not exists (select 1 from zt_bot_home where owner_id = auth.uid() and bought_at is not null) then
    return jsonb_build_object('ok', false, 'reason', 'Unlock your Bot Room first'); end if;
  if jsonb_typeof(p_layout) <> 'object' or length(p_layout::text) > 12000 then return jsonb_build_object('ok', false, 'reason', 'That layout is too big'); end if;
  for it in select * from jsonb_array_elements(coalesce(p_layout->'items', '[]'::jsonb)) loop
    n := n + 1;
    if n > 40 then return jsonb_build_object('ok', false, 'reason', '40 things max'); end if;
    if coalesce(it->>'type', '') !~ '^[a-z_]{2,20}$' or coalesce(it->>'color', '#000000') !~ '^#[0-9a-fA-F]{6}$'
      or abs(coalesce((it->>'x')::numeric, 0)) > 6 or abs(coalesce((it->>'z')::numeric, 0)) > 6 then
      return jsonb_build_object('ok', false, 'reason', 'Something in that layout is off'); end if;
  end loop;
  update zt_bot_home set layout = p_layout, updated_at = now() where owner_id = auth.uid();
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.zt_bot_room_save(jsonb) to authenticated;

-- tighten who can call these (signed-in only; the trigger function is never called directly)
alter function public.zt_brain_size(text) set search_path = public;
revoke execute on function public.zt_bot_brain_guard() from public, anon, authenticated;
revoke execute on function public.zt_bot_room_rules() from public, anon;
revoke execute on function public.zt_bot_room_status() from public, anon;
revoke execute on function public.zt_bot_room_buy() from public, anon;
revoke execute on function public.zt_bot_room_save(jsonb) from public, anon;
grant execute on function public.zt_bot_room_rules() to authenticated;
