insert into public.zt_updates (version, title, items) values
('0.46.0', 'Connect Discord', '[{"k":"new","t":"Connect Discord with one tap: sign in with Discord and your card shows what you''re playing on PC, Xbox and PlayStation. No more copying your user ID"},{"k":"new","t":"Settings → Gamer cards has a Level up your card box: Connect Discord for what you play, add Exophase for your trophies and stats"},{"k":"better","t":"Only you can link your Discord now. Typed-in IDs are gone, so if you linked one before, tap Connect Discord again"}]')
on conflict (version) do nothing;
