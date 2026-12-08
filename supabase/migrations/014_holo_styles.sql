-- ===== ZeeT 014: holo card styles for sale (React Bits HoloCard presets) =====
alter table public.zt_shop_items drop constraint if exists zt_shop_items_slot_check;
alter table public.zt_shop_items add constraint zt_shop_items_slot_check
  check (slot in ('frame','avatar_fx','name_color','name_fx','title','card_fx','entrance','bubble','header_fx','holo_fx'));
insert into public.zt_shop_items (id, slot, name, price, tier, req_streak) values
  ('ho_bursts', 'holo_fx', 'Holo bursts', 60000, 'rare', null),
  ('ho_stars', 'holo_fx', 'Holo stars', 80000, 'rare', null),
  ('ho_glitter', 'holo_fx', 'Holo glitter', 100000, 'epic', null),
  ('ho_shards', 'holo_fx', 'Holo shards', 150000, 'epic', null),
  ('ho_swirl', 'holo_fx', 'Holo swirl', 200000, 'epic', null),
  ('ho_rainbow', 'holo_fx', 'Holo rainbow', 300000, 'legendary', null),
  ('ho_cosmos', 'holo_fx', 'Holo cosmos', 450000, 'legendary', null),
  ('ho_gold', 'holo_fx', 'Holo gold', 750000, 'mythic', null)
on conflict (id) do update set slot = excluded.slot, name = excluded.name, price = excluded.price, tier = excluded.tier;
