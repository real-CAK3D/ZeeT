insert into public.zt_updates (version, title, items) values
('0.48.0', 'ZeeT events + Discord sync', '[{"k": "new", "t": "ZeeT events: Game Night and Trivia Night show up on Home. When one is live, tap Pull up and hang with your gang"}, {"k": "new", "t": "Ideas and bug reports now sync with the ZeeT Chat Discord both ways, so the team sees them faster"}, {"k": "better", "t": "Discord games are now weekly and drop more Aura per go when your Discord is linked"}, {"k": "new", "t": "The ZeeT Android beta waitlist is open on Discord: run /beta in ZeeT Chat"}]')
on conflict (version) do nothing;
