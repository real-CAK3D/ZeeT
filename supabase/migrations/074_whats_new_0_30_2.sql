insert into public.zt_updates (version, title, items) values
('0.30.2', 'Snack time for the pets', '[{"k":"new","t":"Tap your robo cat or dog and pick Pet or Food. Your bot kneels down and fills their bowl, and they chow down"},{"k":"new","t":"The snake gets a mouse dropped in its tank. Watch it slide over and gulp it down"},{"k":"new","t":"The bird gets a fresh scoop of seed and hops down to peck at it"},{"k":"fix","t":"Tapping a pet works even when your bot is standing right in front of it"}]')
on conflict (version) do nothing;
