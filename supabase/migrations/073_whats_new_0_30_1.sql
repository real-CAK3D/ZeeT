insert into public.zt_updates (version, title, items) values
('0.30.1', 'Little fixes', '[{"k":"fix","t":"The holo shine switch on profile cards moved to the lower-left corner"},{"k":"fix","t":"ZeeT Bot''s speech bubble now points right at him wherever you drag him, and it doesn''t get squished on the right side"},{"k":"fix","t":"The TV video in your Bot Room stays on the screen when you move the camera"},{"k":"fix","t":"Header buttons in Settings no longer pile up on the picture, and the Gang map card text isn''t squeezed anymore"}]')
on conflict (version) do nothing;
