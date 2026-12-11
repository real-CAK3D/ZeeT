-- 061: the Bot Room shop. Starter furniture is free; everything else is bought once with aura, then you can place it
-- as many times as you like (40 things max per room). Prices live here so creators can change them.

create table if not exists public.zt_room_items (
  type text primary key check (type ~ '^[a-z_]{2,20}$'),
  name text not null,
  price int not null default 0 check (price >= 0),
  sort int not null default 100,
  active boolean not null default true
);
alter table public.zt_room_items enable row level security;
drop policy if exists zt_room_items_read on public.zt_room_items;
create policy zt_room_items_read on public.zt_room_items for select to authenticated using (true);

create table if not exists public.zt_room_owned (
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  type text not null references public.zt_room_items(type),
  paid int not null default 0,
  bought_at timestamptz not null default now(),
  primary key (user_id, type)
);
alter table public.zt_room_owned enable row level security;
drop policy if exists zt_room_owned_read on public.zt_room_owned;
create policy zt_room_owned_read on public.zt_room_owned for select to authenticated using (user_id = auth.uid());

insert into public.zt_room_items (type, name, price, sort) values
  -- the starter room (free)
  ('door', 'Door', 0, 1), ('window', 'Window', 0, 2), ('desk', 'Computer table', 0, 3), ('chair', 'Gaming chair', 0, 4),
  ('couch', 'Couch', 0, 5), ('coffee_table', 'Coffee table', 0, 6), ('tv', 'TV + stand', 0, 7), ('rug', 'Rug', 0, 8),
  ('plant', 'Plant', 0, 9), ('lamp', 'Floor lamp', 0, 10),
  -- the shop
  ('poster', 'ZeeT poster', 250, 20), ('poster_space', 'Space poster', 250, 21), ('poster_game', 'Game poster', 250, 22),
  ('poster_music', 'Music poster', 250, 23), ('wall_clock', 'Wall clock', 350, 24), ('neon_sign', 'Neon sign', 900, 25),
  ('string_lights', 'String lights', 600, 26),
  ('cactus', 'Cactus', 200, 30), ('rug_round', 'Round rug', 400, 31), ('lava_lamp', 'Lava lamp', 500, 32), ('arc_lamp', 'Arc lamp', 700, 33),
  ('stool', 'Stool', 300, 40), ('armchair', 'Armchair', 800, 41), ('beanbag', 'Beanbag', 600, 42), ('bed', 'Bed', 1500, 43),
  ('side_table', 'Side table', 350, 50), ('round_table', 'Round table', 600, 51), ('bookshelf', 'Bookshelf', 900, 52),
  ('laptop_desk', 'Laptop desk', 1200, 60), ('retro_pc', 'Retro PC', 1400, 61), ('gaming_rig', 'Gaming rig', 2500, 62),
  ('coffee_maker', 'Coffee maker', 800, 70), ('mini_fridge', 'Mini fridge', 900, 71), ('speaker', 'Speaker', 700, 72),
  ('record_player', 'Record player', 1100, 73), ('guitar', 'Guitar', 1000, 74), ('fish_tank', 'Fish tank', 1500, 75),
  ('arcade', 'Arcade machine', 2200, 76), ('treadmill', 'Treadmill', 1800, 77)
on conflict (type) do update set name = excluded.name, price = excluded.price, sort = excluded.sort;

create or replace function public.zt_bot_room_buy_item(p_type text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it zt_room_items; p zt_profiles;
begin
  if not zt_has_bot(auth.uid()) then return jsonb_build_object('ok', false, 'reason', 'Unlock your Bot Room first'); end if;
  select * into it from zt_room_items where type = p_type and active;
  if not found then return jsonb_build_object('ok', false, 'reason', 'That isn’t for sale'); end if;
  if it.price = 0 or exists (select 1 from zt_room_owned where user_id = auth.uid() and type = p_type) then
    return jsonb_build_object('ok', false, 'reason', 'You already have this'); end if;
  select * into p from zt_profiles where id = auth.uid() for update;
  if p.points < it.price then return jsonb_build_object('ok', false, 'reason', 'Not enough aura'); end if;
  update zt_profiles set points = points - it.price where id = p.id;
  insert into zt_room_owned (user_id, type, paid) values (p.id, p_type, it.price);
  perform zt_audit('bot_room_item', jsonb_build_object('type', p_type, 'price', it.price));
  return jsonb_build_object('ok', true, 'balance', p.points - it.price);
end $$;
revoke execute on function public.zt_bot_room_buy_item(text) from public, anon;
grant execute on function public.zt_bot_room_buy_item(text) to authenticated;

-- the shop list, with what you own
create or replace function public.zt_bot_room_shop() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('type', i.type, 'name', i.name, 'price', i.price,
    'owned', i.price = 0 or o.type is not null) order by i.sort, i.name), '[]')
  from zt_room_items i left join zt_room_owned o on o.type = i.type and o.user_id = auth.uid()
  where i.active or o.type is not null $$;
revoke execute on function public.zt_bot_room_shop() from public, anon;
grant execute on function public.zt_bot_room_shop() to authenticated;

-- saving checks that you own everything you placed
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
    if not exists (select 1 from zt_room_items i where i.type = it->>'type' and (i.price = 0
        or exists (select 1 from zt_room_owned o where o.user_id = auth.uid() and o.type = i.type))) then
      return jsonb_build_object('ok', false, 'reason', 'Buy that first: ' || coalesce((select name from zt_room_items where type = it->>'type'), it->>'type')); end if;
  end loop;
  update zt_bot_home set layout = p_layout, updated_at = now() where owner_id = auth.uid();
  return jsonb_build_object('ok', true);
end $$;
