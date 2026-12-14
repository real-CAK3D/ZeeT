-- v0.43.0: up to 3 Exophase cards (each with a platform label), and our own ZeeT gamer card (on/off).
create or replace function public.zt_gamercards_ok(g jsonb) returns boolean language sql immutable as $$
  select g is null or (
    jsonb_typeof(g) = 'array' and jsonb_array_length(g) <= 3
    and not exists (
      select 1 from jsonb_array_elements(g) e
      where jsonb_typeof(e) <> 'object'
        or e - 'src' - 'id' - 'user' - 'label' <> '{}'::jsonb
        or e->>'src' is distinct from 'exophase'
        or coalesce(e->>'id', '') !~ '^[0-9]{1,10}$'
        or coalesce(e->>'user', '') !~ '^[A-Za-z0-9_.-]{0,40}$'
        or coalesce(e->>'label', '') not in ('', 'PSN', 'Xbox', 'Steam', 'Google Play', 'Nintendo', 'Retro', 'Other')
    )
  )
$$;
alter table public.zt_profiles add column if not exists gamercards jsonb;
alter table public.zt_profiles add column if not exists zcard boolean not null default true;
alter table public.zt_profiles drop constraint if exists zt_profiles_gamercards_check;
alter table public.zt_profiles add constraint zt_profiles_gamercards_check check (zt_gamercards_ok(gamercards));
-- move the single card people already added into the list
update public.zt_profiles set gamercards = jsonb_build_array(gamercard || '{"label":""}'::jsonb)
  where gamercard is not null and gamercards is null;
grant update (gamercards, zcard) on public.zt_profiles to authenticated;
