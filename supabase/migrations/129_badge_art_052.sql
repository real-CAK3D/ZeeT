-- the four new badges get matching art; Lanyard steps back behind ZeeT Bot
update public.zt_badges set art = '/badges/c/booster.png' where key = 'zeet-booster';
update public.zt_badges set art = '/badges/c/hype.png', name = 'Hype Squad' where key = 'zeet-hype';
update public.zt_badges set art = '/badges/c/promoter.png' where key = 'zeet-promoter';
update public.zt_badges set art = '/badges/c/ambassador.png' where key = 'zeet-ambassador';
update public.zt_admin_services set name = 'ZeeT Bot (Discord status)', category = 'Now playing', site_url = 'https://discord.com/developers/applications', dashboard_url = 'https://discord.gg/epneXG5BYm',
  notes = 'The main way ZeeT sees Xbox, PlayStation, PC games, Spotify and streams: people connect Discord and join ZeeT Chat. Lanyard still runs as a quiet backup for anyone ZeeT Bot can''t see. Nothing to set up.' where name = 'Lanyard (Discord presence)';
insert into public.zt_updates (version, title, items) values ('0.52.0', 'Badges got a glow up', '[
 {"k":"new","t":"Server Booster, Hype Squad, Promoter and ZeeT Ambassador got real badge art that matches the rest"},
 {"k":"better","t":"45 badges re-cut. No more bits of the badge next door stuck to the top and bottom"},
 {"k":"better","t":"Badge pics update right away now, your phone was holding on to the old ones"},
 {"k":"better","t":"ZeeT Bot in ZeeT Chat is the main way to show what you play. Connect Discord, pull up to the server, done"},
 {"k":"better","t":"Fixed spots where text got squashed into a skinny column"}]'::jsonb);
