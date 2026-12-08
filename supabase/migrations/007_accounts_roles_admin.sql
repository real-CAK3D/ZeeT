-- 007: username + password accounts, app-wide roles/badges, creator codes, admin stats,
-- the creators' services tracker, and per-user now-playing connections.

-- ---------- profile columns ----------
alter table public.zt_profiles add column if not exists app_role text
  check (app_role in ('creator','admin','mod','helper','vip','tester'));
alter table public.zt_profiles add column if not exists has_login boolean not null default false;
alter table public.zt_profiles add column if not exists discord_id text check (discord_id ~ '^\d{15,21}$');
grant update (discord_id) on public.zt_profiles to authenticated;

create or replace function public.zt_app_rank(r text) returns int language sql immutable set search_path = public as $$
  select case r when 'creator' then 5 when 'admin' then 4 when 'mod' then 3 when 'helper' then 2
    when 'vip' then 1 when 'tester' then 1 else 0 end $$;
create or replace function public.zt_my_app_rank() returns int language sql stable security definer set search_path = public as $$
  select coalesce((select zt_app_rank(app_role) from zt_profiles where id = auth.uid()), 0) $$;

-- ---------- username + password ----------
-- Each account gets a private sign-in address built from its id, so the username can change freely.
create or replace function public.zt_login_email(p_username text) returns text
language sql stable security definer set search_path = public as $$
  select id::text || '@zeet.local' from zt_profiles where handle = lower(trim(p_username)) and has_login $$;
grant execute on function public.zt_login_email(text) to anon, authenticated;

create or replace function public.zt_set_login(p_username text, p_password text, p_current text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare me uuid := auth.uid(); u text := lower(trim(p_username)); cur_hash text; had boolean;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if not exists (select 1 from zt_profiles where id = me) then raise exception 'Make a profile first'; end if;
  if u !~ '^[a-z0-9_]{3,20}$' then raise exception 'Username must be 3-20 letters, numbers or _'; end if;
  if p_password is null or length(p_password) < 6 then raise exception 'Password must be at least 6 characters'; end if;
  if length(p_password) > 72 then raise exception 'Password is too long'; end if;
  if exists (select 1 from zt_profiles where handle = u and id <> me) then raise exception 'That username is taken'; end if;
  select has_login into had from zt_profiles where id = me;
  select encrypted_password into cur_hash from auth.users where id = me;
  if had and coalesce(cur_hash, '') <> '' then
    if p_current is null or extensions.crypt(p_current, cur_hash) <> cur_hash then raise exception 'Your current password is wrong'; end if;
  end if;
  update auth.users set email = me::text || '@zeet.local',
    encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)),
    email_confirmed_at = coalesce(email_confirmed_at, now()), is_anonymous = false, updated_at = now()
  where id = me;
  insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at, last_sign_in_at)
  values (me::text, me, jsonb_build_object('sub', me::text, 'email', me::text || '@zeet.local', 'email_verified', true), 'email', now(), now(), now())
  on conflict do nothing;
  update zt_profiles set handle = u, has_login = true where id = me;
  return jsonb_build_object('ok', true, 'username', u);
end $$;

create or replace function public.zt_change_username(p_username text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); u text := lower(trim(p_username));
begin
  if u !~ '^[a-z0-9_]{3,20}$' then raise exception 'Username must be 3-20 letters, numbers or _'; end if;
  if exists (select 1 from zt_profiles where handle = u and id <> me) then raise exception 'That username is taken'; end if;
  update zt_profiles set handle = u where id = me;
  return jsonb_build_object('ok', true, 'username', u);
end $$;

-- ---------- role codes (how the creators claim their badge) ----------
create table if not exists public.zt_role_codes (
  code_hash text primary key,
  role text not null check (role in ('creator','admin','mod','helper','vip','tester')),
  note text, used_by uuid references public.zt_profiles(id) on delete set null, used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.zt_role_codes enable row level security; -- no policies: only the functions below touch it

create or replace function public.zt_redeem_code(p_code text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare h text := encode(extensions.digest(upper(regexp_replace(coalesce(p_code,''), '[^A-Za-z0-9]', '', 'g')), 'sha256'), 'hex'); r zt_role_codes;
begin
  select * into r from zt_role_codes where code_hash = h and used_by is null for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'That code is not valid or was already used'); end if;
  update zt_role_codes set used_by = auth.uid(), used_at = now() where code_hash = h;
  update zt_profiles set app_role = r.role where id = auth.uid();
  return jsonb_build_object('ok', true, 'role', r.role);
end $$;

-- ---------- staff: set roles ----------
create or replace function public.zt_set_app_role(p_user uuid, p_role text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare mine int := zt_my_app_rank(); theirs int;
begin
  if mine < 4 then raise exception 'Admins only'; end if;
  if p_role is not null and p_role not in ('admin','mod','helper','vip','tester') then raise exception 'Unknown role'; end if;
  select zt_app_rank(app_role) into theirs from zt_profiles where id = p_user;
  if theirs >= mine then raise exception 'You can''t change someone at or above your level'; end if;
  if zt_app_rank(p_role) >= mine then raise exception 'You can only give roles below your own'; end if;
  update zt_profiles set app_role = p_role where id = p_user;
  return jsonb_build_object('ok', true);
end $$;

-- staff can read reports
drop policy if exists zt_reports_staff on public.zt_reports;
create policy zt_reports_staff on public.zt_reports for select to authenticated using (public.zt_my_app_rank() >= 3);

-- ---------- admin stats ----------
create or replace function public.zt_admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public, storage as $$
declare out jsonb;
begin
  if zt_my_app_rank() < 4 then raise exception 'Admins only'; end if;
  select jsonb_build_object(
    'users', (select count(*) from zt_profiles),
    'with_login', (select count(*) from zt_profiles where has_login),
    'new_1d', (select count(*) from zt_profiles where created_at > now() - interval '1 day'),
    'new_7d', (select count(*) from zt_profiles where created_at > now() - interval '7 days'),
    'active_1d', (select count(*) from zt_profiles where last_seen > now() - interval '1 day'),
    'active_7d', (select count(*) from zt_profiles where last_seen > now() - interval '7 days'),
    'rooms', (select count(*) from zt_rooms),
    'groups', (select count(*) from zt_groups),
    'friendships', (select count(*) from zt_friends where status = 'accepted'),
    'posts', (select count(*) from zt_board_posts),
    'messages', (select coalesce(sum(msgs_sent),0) from zt_profiles),
    'mail_waiting', (select count(*) from zt_mailbox),
    'call_min_1d', (select coalesce(sum(seconds),0)/60 from zt_attendance where day = current_date),
    'call_min_7d', (select coalesce(sum(seconds),0)/60 from zt_attendance where day > current_date - 7),
    'call_min_all', (select coalesce(sum(seconds),0)/60 from zt_attendance),
    'points_live', (select coalesce(sum(points),0) from zt_profiles),
    'points_earned', (select coalesce(sum(points_earned),0) from zt_profiles),
    'points_on_flair', (select coalesce(sum(flair_value),0) from zt_profiles),
    'items_owned', (select count(*) from zt_owned),
    'gifts', (select count(*) from zt_gifts),
    'reports', (select count(*) from zt_reports),
    'top_items', (select coalesce(jsonb_agg(t), '[]') from (select item_id, count(*) n from zt_owned group by item_id order by n desc limit 5) t),
    'daily', (select coalesce(jsonb_agg(d order by d.day), '[]') from (
        select g.day::date as day,
          (select count(distinct user_id) from zt_attendance a where a.day = g.day::date) as callers,
          (select coalesce(sum(seconds),0)/60 from zt_attendance a where a.day = g.day::date) as minutes,
          (select count(*) from zt_profiles p where p.created_at::date = g.day::date) as signups
        from generate_series(current_date - 13, current_date, interval '1 day') g(day)) d),
    'media_files', (select count(*) from storage.objects where bucket_id = 'zeet-media'),
    'media_bytes', (select coalesce(sum((metadata->>'size')::bigint),0) from storage.objects where bucket_id = 'zeet-media'),
    'zeet_db_bytes', (select coalesce(sum(pg_total_relation_size(c.oid)),0) from pg_class c join pg_namespace n on n.oid = c.relnamespace
                      where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'zt\_%'),
    'db_bytes', pg_database_size(current_database())
  ) into out;
  return out;
end $$;

-- ---------- creators' services tracker ----------
create table if not exists public.zt_admin_services (
  id bigserial primary key,
  name text not null,
  category text,
  site_url text,
  dashboard_url text,
  login_hint text,
  key_label text,
  key_value text,
  secret_value text,
  renews_on date,
  cost text,
  notes text,
  sort int not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.zt_admin_services enable row level security;
drop policy if exists zt_admin_services_creators on public.zt_admin_services;
create policy zt_admin_services_creators on public.zt_admin_services for all to authenticated
  using (public.zt_my_app_rank() >= 5) with check (public.zt_my_app_rank() >= 5);

insert into public.zt_admin_services (name, category, site_url, dashboard_url, key_label, key_value, cost, notes, sort)
select * from (values
  ('Supabase (TheGarden)', 'Database & sign-in', 'https://supabase.com', 'https://supabase.com/dashboard/project/rmshsswlodfvdffnlqdy', 'Project id', 'rmshsswlodfvdffnlqdy', 'Free tier', 'Shared with the other TheGarden apps. ZeeT tables start with zt_.', 1),
  ('Vercel', 'Hosting', 'https://vercel.com', 'https://vercel.com/cak3ds-projects/zeet', 'Project', 'zeet', 'Hobby (free)', 'Live at zeetchat.vercel.app. Every push to GitHub main deploys.', 2),
  ('GitHub', 'Code', 'https://github.com', 'https://github.com/real-CAK3D/ZeeT', 'Repo', 'real-CAK3D/ZeeT', 'Free', null, 3),
  ('Spotify for Developers', 'Now playing', 'https://developer.spotify.com', 'https://developer.spotify.com/dashboard', 'Client ID', '7f185579307e4473b8cd83cdf273e35f', 'Free', 'Personal tier: only 5 Spotify users (added under User Management). Everyone else can use their own Spotify app.', 4),
  ('Steam Web API', 'Now playing', 'https://steamcommunity.com/dev', 'https://steamcommunity.com/dev/apikey', 'Web API key', null, 'Free', 'Optional: each user can add their own key in ZeeT.', 5),
  ('Lanyard (Discord presence)', 'Now playing', 'https://github.com/Phineas/lanyard', 'https://discord.gg/lanyard', null, null, 'Free', 'Shows Xbox / PlayStation / PC games from Discord. Users join the Lanyard Discord server once.', 6)
) v(name, category, site_url, dashboard_url, key_label, key_value, cost, notes, sort)
where not exists (select 1 from public.zt_admin_services);

-- ---------- per-user private connection settings ----------
create table if not exists public.zt_user_secrets (
  user_id uuid primary key references public.zt_profiles(id) on delete cascade,
  steam_key text check (steam_key ~ '^[A-Fa-f0-9]{32}$'),
  spotify_client_id text check (spotify_client_id ~ '^[A-Za-z0-9]{32}$'),
  updated_at timestamptz not null default now()
);
alter table public.zt_user_secrets enable row level security;
drop policy if exists zt_user_secrets_self on public.zt_user_secrets;
create policy zt_user_secrets_self on public.zt_user_secrets for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
