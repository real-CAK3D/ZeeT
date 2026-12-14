insert into public.zt_updates (version, title, items) values
('0.43.0', 'The ZeeT gamer card just dropped', '[{"k":"new","t":"Your own ZeeT gamer card: level, title, badges, gaming time, streak, what you are playing and your platforms and socials, all in your card colors. It is on the back of your profile card"},{"k":"new","t":"Save your card as a picture and post it anywhere"},{"k":"better","t":"Add up to 3 Exophase cards, each with a label like PSN, Xbox or Google Play"}]')
on conflict (version) do nothing;
