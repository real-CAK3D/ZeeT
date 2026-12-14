-- v0.42.0: an Exophase gamer card on your profile. We keep only the card number and Exophase username,
-- never a free URL, so the app can only ever show a real card.exophase.com image.
alter table public.zt_profiles add column if not exists gamercard jsonb;
alter table public.zt_profiles drop constraint if exists zt_profiles_gamercard_check;
alter table public.zt_profiles add constraint zt_profiles_gamercard_check check (
  gamercard is null or (
    jsonb_typeof(gamercard) = 'object'
    and gamercard - 'src' - 'id' - 'user' = '{}'::jsonb
    and gamercard->>'src' = 'exophase'
    and coalesce(gamercard->>'id', '') ~ '^[0-9]{1,10}$'
    and coalesce(gamercard->>'user', '') ~ '^[A-Za-z0-9_.-]{0,40}$'
  )
);
grant update (gamercard) on public.zt_profiles to authenticated;
