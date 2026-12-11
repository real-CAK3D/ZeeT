-- v0.22.0 (posted at release)
insert into public.zt_updates (version, title, items) values
('0.22.0', 'Bot review rooms', '[{"k":"new","t":"Review rooms: when your bot is waiting for a check, you and a creator get a private room to try it together"},{"k":"new","t":"The waiting version runs in the review room, so the creator can use every command and button before saying yes"},{"k":"new","t":"Code tab in review rooms: read every file and copy one or all of them"},{"k":"better","t":"Test runs in a review room use pretend memory, so your real bot''s coins and counters stay the same"},{"k":"better","t":"Creators can approve or ask for changes right from the review room"}]')
on conflict (version) do nothing;
