-- livelier frames, avatar fx and React Bits-style name fx
insert into public.zt_shop_items (id, slot, name, price, tier) values
  ('fr_heart', 'frame', 'Heartbeat', 30000, 'rare'),
  ('fr_aurora', 'frame', 'Aurora', 90000, 'epic'),
  ('fr_electric', 'frame', 'High voltage', 300000, 'legendary'),
  ('af_jelly', 'avatar_fx', 'Jelly', 7500, 'common'),
  ('af_spin3d', 'avatar_fx', 'Spin cycle', 30000, 'rare'),
  ('af_glitch', 'avatar_fx', 'Glitched', 40000, 'rare'),
  ('af_bubbles', 'avatar_fx', 'Bubbly', 60000, 'epic'),
  ('af_stars', 'avatar_fx', 'Starstruck', 90000, 'epic'),
  ('nf_gradient', 'name_fx', 'Gradient flow', 40000, 'rare'),
  ('nf_neon', 'name_fx', 'Neon sign', 60000, 'rare'),
  ('nf_split', 'name_fx', 'Split bounce', 90000, 'epic'),
  ('nf_blur', 'name_fx', 'Blur in', 120000, 'epic'),
  ('nf_type', 'name_fx', 'Typewriter', 140000, 'epic'),
  ('nf_decrypt', 'name_fx', 'Decrypted', 250000, 'legendary')
on conflict (id) do nothing;
