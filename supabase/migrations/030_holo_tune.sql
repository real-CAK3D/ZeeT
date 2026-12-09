-- per-person holo card tuning from the live editor (shine, pattern size, glare, border, foil colour, tilt)
alter table public.zt_profiles add column if not exists holo jsonb not null default '{}'::jsonb;
alter table public.zt_profiles drop constraint if exists zt_profiles_holo_small;
alter table public.zt_profiles add constraint zt_profiles_holo_small check (pg_column_size(holo) < 1024);
grant update (holo) on public.zt_profiles to authenticated;
