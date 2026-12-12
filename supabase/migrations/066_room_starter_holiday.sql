-- v0.28: more room stuff, and holiday stuff that's only in the shop around its holiday.
-- Holiday items carry a window (MM-DD, may wrap the new year). Owned ones stay yours all year.
alter table public.zt_room_items add column if not exists season text, add column if not exists avail_from text, add column if not exists avail_to text;

create or replace function public.zt_room_in_season(p_from text, p_to text) returns boolean
language sql stable set search_path = public as $$
  select case when p_from is null or p_to is null then true
    when p_from <= p_to then to_char(now(), 'MM-DD') between p_from and p_to
    else to_char(now(), 'MM-DD') >= p_from or to_char(now(), 'MM-DD') <= p_to end
$$;
revoke all on function public.zt_room_in_season(text, text) from public, anon;
grant execute on function public.zt_room_in_season(text, text) to authenticated;

insert into public.zt_room_items (type, name, price, sort, season, avail_from, avail_to) values
  ('fish_bowl', 'Fish bowl', 600, 78, null, null, null),
  ('reef_tank', 'Reef tank', 2400, 79, null, null, null),
  ('jelly_tank', 'Jellyfish tank', 2000, 80, null, null, null),
  ('disco_ball', 'Disco ball', 1300, 81, null, null, null),
  ('robo_cat', 'Robo cat', 1600, 82, null, null, null),
  ('punching_bag', 'Punching bag', 900, 83, null, null, null),
  ('telescope', 'Telescope', 1100, 84, null, null, null),
  ('easel', 'Paint easel', 700, 85, null, null, null),
  ('bonsai', 'Bonsai', 450, 86, null, null, null),
  ('sunflower', 'Sunflowers', 350, 87, null, null, null),
  ('christmas_tree', 'Christmas tree', 2000, 100, 'xmas', '11-20', '01-06'),
  ('presents', 'Presents', 500, 101, 'xmas', '11-20', '01-06'),
  ('stocking', 'Stockings', 300, 102, 'xmas', '11-20', '01-06'),
  ('xmas_lights', 'Holiday lights', 500, 103, 'xmas', '11-20', '01-06'),
  ('snowman', 'Snowman', 600, 104, 'xmas', '11-20', '01-06'),
  ('ny_balloons', 'New Year balloons', 400, 105, 'newyear', '12-26', '01-07'),
  ('ny_banner', 'New Year banner', 400, 106, 'newyear', '12-26', '01-07'),
  ('red_lanterns', 'Red lanterns', 500, 107, 'lunar', '01-15', '02-25'),
  ('heart_balloons', 'Heart balloons', 400, 108, 'valentine', '02-01', '02-16'),
  ('rose_vase', 'Roses', 350, 109, 'valentine', '02-01', '02-16'),
  ('clover_pot', 'Lucky clover', 300, 110, 'stpat', '03-08', '03-18'),
  ('egg_basket', 'Egg basket', 350, 111, 'spring', '03-15', '04-30'),
  ('beach_chair', 'Beach chair', 600, 112, 'summer', '06-01', '08-31'),
  ('palm_tree', 'Palm tree', 900, 113, 'summer', '06-01', '08-31'),
  ('pumpkin', 'Jack-o''-lantern', 300, 114, 'halloween', '10-01', '11-02'),
  ('ghost', 'Friendly ghost', 500, 115, 'halloween', '10-01', '11-02'),
  ('spider_web', 'Spider web', 250, 116, 'halloween', '10-01', '11-02'),
  ('candy_bowl', 'Candy bowl', 300, 117, 'halloween', '10-01', '11-02'),
  ('fall_wreath', 'Fall wreath', 300, 118, 'fall', '11-01', '11-30')
on conflict (type) do update set name = excluded.name, season = excluded.season, avail_from = excluded.avail_from, avail_to = excluded.avail_to;

create or replace function public.zt_bot_room_shop() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('type', i.type, 'name', i.name, 'price', i.price,
    'owned', i.price = 0 or o.type is not null, 'season', i.season, 'available', zt_room_in_season(i.avail_from, i.avail_to)) order by i.sort, i.name), '[]')
  from zt_room_items i left join zt_room_owned o on o.type = i.type and o.user_id = auth.uid()
  where i.active or o.type is not null
$$;

create or replace function public.zt_bot_room_buy_item(p_type text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it zt_room_items; p zt_profiles;
begin
  if not zt_has_bot(auth.uid()) then return jsonb_build_object('ok', false, 'reason', 'Unlock your Bot Room first'); end if;
  select * into it from zt_room_items where type = p_type and active;
  if not found then return jsonb_build_object('ok', false, 'reason', 'That isn’t for sale'); end if;
  if it.price = 0 or exists (select 1 from zt_room_owned where user_id = auth.uid() and type = p_type) then
    return jsonb_build_object('ok', false, 'reason', 'You already have this'); end if;
  if not zt_room_in_season(it.avail_from, it.avail_to) then
    return jsonb_build_object('ok', false, 'reason', 'That one comes back around its holiday'); end if;
  select * into p from zt_profiles where id = auth.uid() for update;
  if p.points < it.price then return jsonb_build_object('ok', false, 'reason', 'Not enough aura'); end if;
  update zt_profiles set points = points - it.price where id = p.id;
  insert into zt_room_owned (user_id, type, paid) values (p.id, p_type, it.price);
  perform zt_audit('bot_room_item', jsonb_build_object('type', p_type, 'price', it.price));
  return jsonb_build_object('ok', true, 'balance', p.points - it.price);
end $$;
