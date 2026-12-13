insert into public.zt_updates (version, title, items) values
('0.34.1', 'Cleaner badges', '[{"k":"fix","t":"Every badge is cut out again from the original art: no more bits of other badges poking into the picture, and points and crowns that were clipped are whole again"}]')
on conflict (version) do nothing;
