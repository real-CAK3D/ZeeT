-- v0.24.0 (posted at release)
insert into public.zt_updates (version, title, items) values
('0.24.0', 'Your own bot has a key', '[{"k":"new","t":"ZeeT Bot is the app''s bot: he shows you around, runs everyone''s /commands in every room, and you can chat with him any time"},{"k":"new","t":"Visit ZeeT Bot''s room: no key needed. He chills, watches TV and codes in there"},{"k":"new","t":"Your very own bot sleeps behind its Bot Room door. After your first full day on ZeeT, the key goes on sale in the Swag shop"},{"k":"new","t":"Buy the key with aura to open the door and wake up your bot: name it, write its commands, let it run your rooms, decorate its room and chat with it"}]')
on conflict (version) do nothing;
