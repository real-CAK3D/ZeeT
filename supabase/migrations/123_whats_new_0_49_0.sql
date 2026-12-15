insert into public.zt_updates (version, title, items) values
('0.49.0', 'Your own invite link', '[{"k": "new", "t": "Your own Discord invite: run /invite in ZeeT Chat and share your link. We keep count of who pulled up"}, {"k": "better", "t": "The invite card on Progress now says exactly when an invite counts: they make a login and use ZeeT on 3 days"}]')
on conflict (version) do nothing;
