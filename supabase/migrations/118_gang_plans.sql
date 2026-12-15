-- Gang plans: plan a hangout (a football game, a movie, a park meetup) and your gang (accepted
-- friends) sees it on the Gang map, with who's going and who's there.
-- "I'm here" checks your spot once against the plan's spot (within 300 m) and saves only the
-- status, never your location.

create table if not exists public.zt_plans (
  id bigint generated always as identity primary key,
  created_by uuid not null default auth.uid() references public.zt_profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  place text check (char_length(place) <= 120),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at <= starts_at + interval '24 hours'),
  check ((lat is null) = (lng is null))
);
create index if not exists zt_plans_ends on public.zt_plans (ends_at);
create index if not exists zt_plans_owner on public.zt_plans (created_by);
alter table public.zt_plans enable row level security;

create or replace function public.zt_plan_visible(p_owner uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_owner = auth.uid()
      or (zt_is_friend(auth.uid(), p_owner) and not zt_is_blocked(auth.uid(), p_owner))
$$;
revoke all on function public.zt_plan_visible(uuid) from public, anon;
grant execute on function public.zt_plan_visible(uuid) to authenticated;

create policy zt_plans_read on public.zt_plans for select to authenticated
  using (ends_at > now() - interval '1 day' and zt_plan_visible(created_by));
create policy zt_plans_ins on public.zt_plans for insert to authenticated
  with check (created_by = auth.uid() and starts_at > now() - interval '1 hour' and starts_at < now() + interval '90 days'
    and (select count(*) from public.zt_plans x where x.created_by = auth.uid() and x.ends_at > now()) < 10);
create policy zt_plans_upd on public.zt_plans for update to authenticated
  using (created_by = auth.uid()) with check (created_by = auth.uid());
create policy zt_plans_del on public.zt_plans for delete to authenticated using (created_by = auth.uid());

create table if not exists public.zt_plan_people (
  plan_id bigint not null references public.zt_plans (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.zt_profiles (id) on delete cascade,
  status text not null check (status in ('going', 'here')),
  updated_at timestamptz not null default now(),
  primary key (plan_id, user_id)
);
alter table public.zt_plan_people enable row level security;

-- you see who's going on plans you can see; you can only say "going" yourself ("here" needs the check-in)
create policy zt_plan_people_read on public.zt_plan_people for select to authenticated
  using (exists (select 1 from public.zt_plans p where p.id = plan_id));
create policy zt_plan_people_ins on public.zt_plan_people for insert to authenticated
  with check (user_id = auth.uid() and status = 'going' and exists (select 1 from public.zt_plans p where p.id = plan_id and p.ends_at > now()));
create policy zt_plan_people_upd on public.zt_plan_people for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and status = 'going');
create policy zt_plan_people_del on public.zt_plan_people for delete to authenticated using (user_id = auth.uid());

-- "I'm here": from 30 min before the start to the end, within 300 m of the plan's spot
create or replace function public.zt_plan_checkin(p_plan bigint, p_lat double precision, p_lng double precision)
returns text language plpgsql security definer set search_path = public as $$
declare p zt_plans; dist double precision;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into p from zt_plans where id = p_plan;
  if not found or not zt_plan_visible(p.created_by) then return 'gone'; end if;
  if now() < p.starts_at - interval '30 minutes' then return 'early'; end if;
  if now() > p.ends_at then return 'over'; end if;
  if p.lat is not null then
    if p_lat is null or p_lng is null then return 'far'; end if;
    dist := 6371000 * 2 * asin(sqrt(power(sin(radians(p_lat - p.lat) / 2), 2)
      + cos(radians(p.lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - p.lng) / 2), 2)));
    if dist > 300 then return 'far'; end if;
  end if;
  insert into zt_plan_people (plan_id, user_id, status) values (p_plan, auth.uid(), 'here')
    on conflict (plan_id, user_id) do update set status = 'here', updated_at = now();
  return 'here';
end $$;
revoke all on function public.zt_plan_checkin(bigint, double precision, double precision) from public, anon;
grant execute on function public.zt_plan_checkin(bigint, double precision, double precision) to authenticated;
