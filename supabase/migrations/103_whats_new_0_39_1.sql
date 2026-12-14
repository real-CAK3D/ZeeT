insert into public.zt_updates (version, title, items) values
('0.39.1', 'Calls that fix themselves', '[{"k":"fix","t":"If a call gets stuck connecting, ZeeT now keeps retrying on its own and switches to the relay, so phones on mobile data or the same Wi-Fi can see each other"},{"k":"better","t":"Calls grab the relay passwords while you pick your mic and camera, so they can use it from the first second"},{"k":"better","t":"If someone''s video still never shows up, the app saves a short technical note so we can fix it (no IP addresses, audio or video)"}]')
on conflict (version) do nothing;
