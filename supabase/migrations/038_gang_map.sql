-- Opt-in gang map. Only your gang sees your spot. "Nearby" mode is rounded to ~1 km on the phone
-- before it's sent, so the exact spot never leaves the device. Spots older than a day are hidden.
alter table public.zt_profiles add column if not exists map_avatar jsonb check (map_avatar is null or pg_column_size(map_avatar) < 2048);
grant update (map_avatar) on public.zt_profiles to authenticated;

create table if not exists public.zt_locations (
  user_id uuid primary key references public.zt_profiles(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  precise boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.zt_locations enable row level security;
drop policy if exists zt_loc_read on public.zt_locations;
create policy zt_loc_read on public.zt_locations for select to authenticated using (
  user_id = auth.uid() or (updated_at > now() - interval '1 day' and zt_is_friend(auth.uid(), user_id) and not zt_is_blocked(auth.uid(), user_id))
);
drop policy if exists zt_loc_ins on public.zt_locations;
create policy zt_loc_ins on public.zt_locations for insert to authenticated with check (user_id = auth.uid());
drop policy if exists zt_loc_upd on public.zt_locations;
create policy zt_loc_upd on public.zt_locations for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists zt_loc_del on public.zt_locations;
create policy zt_loc_del on public.zt_locations for delete to authenticated using (user_id = auth.uid());
grant select, insert, update, delete on public.zt_locations to authenticated;
create or replace function public.zt_loc_touch() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists zt_loc_touch on public.zt_locations;
create trigger zt_loc_touch before insert or update on public.zt_locations for each row execute function public.zt_loc_touch();
