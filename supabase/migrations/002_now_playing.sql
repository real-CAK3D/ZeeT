alter table public.zt_profiles
  add column if not exists listening jsonb,
  add column if not exists game jsonb,
  add column if not exists steam_id text check (steam_id is null or steam_id ~ '^[0-9]{17}$'),
  add column if not exists show_listening boolean not null default true,
  add column if not exists show_game boolean not null default true;
alter publication supabase_realtime add table public.zt_profiles;
