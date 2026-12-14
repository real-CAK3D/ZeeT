insert into public.zt_updates (version, title, items) values
('0.42.0', 'Flex your gamer card', '[{"k":"new","t":"Gamer cards: paste your Exophase gamercard code in Settings, Profile and it shows on the back of your profile card with your trophies, hours and recent games. Tap it to open your Exophase page"}]')
on conflict (version) do nothing;
