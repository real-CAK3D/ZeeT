insert into public.zt_shop_items (id, slot, name, price, tier) values
  ('hd_blobs', 'header_fx', 'Lava blobs', 40000, 'rare'),
  ('hd_stars', 'header_fx', 'Starfield', 60000, 'rare'),
  ('hd_tide', 'header_fx', 'Waves', 80000, 'epic'),
  ('hd_grid', 'header_fx', 'Synth grid', 120000, 'epic'),
  ('hd_bubbles', 'header_fx', 'Bubbles', 150000, 'epic')
on conflict (id) do nothing;
