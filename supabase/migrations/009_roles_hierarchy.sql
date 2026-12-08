-- 009: Discord-style roles. Creators and admins can make roles, order them in a hierarchy,
-- pick colours / icons / badge art / effects, choose permissions, and give people several roles.
-- Plus an app-wide settings row (announcement banner, welcome text, feature switches).

-- ---------- roles ----------
create table if not exists public.zt_roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9_]{2,24}$'),
  name text not null check (char_length(name) between 1 and 32),
  icon text not null default '⭐' check (char_length(icon) <= 16),
  image_url text check (image_url is null or image_url ~ '^(/badges/[a-z0-9_]+\.png|https://[^ ]+)$'),
  color text not null default '#a78bfa' check (color ~ '^#[0-9a-fA-F]{6}$'),
  position int not null,
  perms text[] not null default '{}',
  show_badge boolean not null default true,
  effect text not null default 'glow' check (effect in ('none','glow','pulse','shine','rainbow')),
  description text not null default '' check (char_length(description) <= 140),
  system boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.zt_role_members (
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  role_id uuid not null references public.zt_roles(id) on delete cascade,
  given_by uuid references public.zt_profiles(id) on delete set null,
  given_at timestamptz not null default now(),
  primary key (user_id, role_id)
);
create index if not exists zt_role_members_role on public.zt_role_members(role_id);
alter table public.zt_roles enable row level security;
alter table public.zt_role_members enable row level security;
drop policy if exists zt_roles_read on public.zt_roles;
create policy zt_roles_read on public.zt_roles for select to anon, authenticated using (true);
drop policy if exists zt_role_members_read on public.zt_role_members;
create policy zt_role_members_read on public.zt_role_members for select to authenticated using (true);
-- no write policies: only the functions below change roles

-- profile cache of the roles (highest first), for fast display everywhere
alter table public.zt_profiles add column if not exists roles text[] not null default '{}';
alter table public.zt_profiles drop constraint if exists zt_profiles_app_role_check;
alter table public.zt_role_codes drop constraint if exists zt_role_codes_role_check;

insert into public.zt_roles (key, name, icon, image_url, color, position, perms, effect, description, system) values
  ('creator',   'Creator',   '👑', '/badges/creator.png',   '#c026ff', 100, '{all}', 'rainbow', 'Made ZeeT', true),
  ('admin',     'Admin',     '🛡️', '/badges/admin.png',     '#ff3355', 90, '{view_stats,manage_roles,view_users,view_reports,manage_reports,manage_app}', 'glow', 'Runs the app with the creators', false),
  ('mod',       'Moderator', '🎧', '/badges/mod.png',       '#22e55b', 70, '{view_users,view_reports,manage_reports}', 'glow', 'Keeps ZeeT friendly', false),
  ('support',   'Support',   '🛟', '/badges/support.png',   '#2ee6e6', 60, '{view_users,view_reports}', 'glow', 'Helps people find their way', false),
  ('developer', 'Developer', '💻', '/badges/developer.png', '#3b82f6', 50, '{view_stats}', 'shine', 'Helps build ZeeT', false),
  ('verified',  'Verified',  '✅', '/badges/verified.png',  '#2f8bff', 40, '{}', 'none', 'The real deal', false),
  ('streamer',  'Streamer',  '📡', '/badges/streamer.png',  '#b44dff', 35, '{}', 'pulse', 'Streams and makes content', false),
  ('vip',       'VIP',       '⭐', '/badges/vip.png',       '#ffc21a', 30, '{}', 'shine', 'Special friend of ZeeT', false),
  ('donor',     'Donor',     '💖', '/badges/donor.png',     '#ff3fc8', 25, '{}', 'pulse', 'Supports ZeeT', false),
  ('tester',    'Tester',    '🧪', '/badges/tester.png',    '#ff8a1a', 20, '{}', 'none', 'Tries new features first', false),
  ('beta',      'Beta',      'β',  '/badges/beta.png',      '#ffd21a', 15, '{}', 'none', 'Here since the beta', false)
on conflict (key) do nothing;

-- ---------- helpers ----------
create or replace function public.zt_my_top() returns int language sql stable security definer set search_path = public as $$
  select coalesce(max(r.position), 0) from zt_role_members m join zt_roles r on r.id = m.role_id where m.user_id = auth.uid() $$;
create or replace function public.zt_top_of(p_user uuid) returns int language sql stable security definer set search_path = public as $$
  select coalesce(max(r.position), 0) from zt_role_members m join zt_roles r on r.id = m.role_id where m.user_id = p_user $$;
create or replace function public.zt_has_perm(p text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from zt_role_members m join zt_roles r on r.id = m.role_id
                 where m.user_id = auth.uid() and ('all' = any(r.perms) or p = any(r.perms))) $$;
create or replace function public.zt_my_perms() returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct x), '{}') from zt_role_members m join zt_roles r on r.id = m.role_id, unnest(r.perms) x
  where m.user_id = auth.uid() $$;
-- keep the old name working for anything that still calls it
create or replace function public.zt_my_app_rank() returns int language sql stable security definer set search_path = public as $$
  select case when zt_has_perm('all') then 5 when zt_has_perm('manage_roles') then 4 when zt_has_perm('view_reports') then 3 else 0 end $$;

-- recompute a person's cached role list + top role
create or replace function public.zt_refresh_roles(p_user uuid) returns void language sql security definer set search_path = public as $$
  update zt_profiles set
    roles = coalesce((select array_agg(r.key order by r.position desc) from zt_role_members m join zt_roles r on r.id = m.role_id where m.user_id = p_user), '{}'),
    app_role = (select r.key from zt_role_members m join zt_roles r on r.id = m.role_id where m.user_id = p_user order by r.position desc limit 1)
  where id = p_user $$;
create or replace function public.zt_role_members_changed() returns trigger language plpgsql security definer set search_path = public as $$
begin perform zt_refresh_roles(coalesce(new.user_id, old.user_id)); return null; end $$;
drop trigger if exists zt_role_members_cache on public.zt_role_members;
create trigger zt_role_members_cache after insert or delete on public.zt_role_members for each row execute function public.zt_role_members_changed();
create or replace function public.zt_roles_changed() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update zt_profiles p set
    roles = coalesce((select array_agg(r.key order by r.position desc) from zt_role_members m join zt_roles r on r.id = m.role_id where m.user_id = p.id), '{}'),
    app_role = (select r.key from zt_role_members m join zt_roles r on r.id = m.role_id where m.user_id = p.id order by r.position desc limit 1)
  where p.roles <> '{}' or p.app_role is not null;
  return null;
end $$;
drop trigger if exists zt_roles_cache on public.zt_roles;
create trigger zt_roles_cache after update of key, position or delete on public.zt_roles for each statement execute function public.zt_roles_changed();

-- carry over anyone who already had a single app_role
insert into public.zt_role_members (user_id, role_id)
select p.id, r.id from public.zt_profiles p join public.zt_roles r on r.key = case p.app_role when 'helper' then 'support' else p.app_role end
where p.app_role is not null on conflict do nothing;

-- ---------- give / take roles ----------
create or replace function public.zt_give_role(p_user uuid, p_role text, p_on boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
declare mine int := zt_my_top(); r zt_roles;
begin
  if not zt_has_perm('manage_roles') then raise exception 'You need the Manage roles permission'; end if;
  select * into r from zt_roles where key = p_role;
  if not found then raise exception 'Unknown role'; end if;
  if r.position >= mine then raise exception 'You can only give roles below your highest role'; end if;
  if p_user <> auth.uid() and zt_top_of(p_user) >= mine then raise exception 'You can''t change someone at or above your highest role'; end if;
  if p_on then
    insert into zt_role_members (user_id, role_id, given_by) values (p_user, r.id, auth.uid()) on conflict do nothing;
  else
    delete from zt_role_members where user_id = p_user and role_id = r.id;
  end if;
  return jsonb_build_object('ok', true);
end $$;
-- old single-role call, kept for compatibility
create or replace function public.zt_set_app_role(p_user uuid, p_role text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if p_role is null then
    perform zt_give_role(p_user, (select key from zt_roles where key = (select app_role from zt_profiles where id = p_user)), false);
  else
    perform zt_give_role(p_user, p_role, true);
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- codes now add a role
create or replace function public.zt_redeem_code(p_code text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare h text := encode(extensions.digest(upper(regexp_replace(coalesce(p_code,''), '[^A-Za-z0-9]', '', 'g')), 'sha256'), 'hex'); c zt_role_codes; rid uuid;
begin
  if auth.uid() is null or not exists (select 1 from zt_profiles where id = auth.uid()) then raise exception 'Make a profile first'; end if;
  select * into c from zt_role_codes where code_hash = h and used_by is null for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'That code is not valid or was already used'); end if;
  select id into rid from zt_roles where key = c.role;
  if rid is null then return jsonb_build_object('ok', false, 'reason', 'That code''s role no longer exists'); end if;
  update zt_role_codes set used_by = auth.uid(), used_at = now() where code_hash = h;
  insert into zt_role_members (user_id, role_id) values (auth.uid(), rid) on conflict do nothing;
  return jsonb_build_object('ok', true, 'role', c.role);
end $$;

-- ---------- create / edit / delete roles ----------
create or replace function public.zt_save_role(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare mine int := zt_my_top(); allp boolean := zt_has_perm('all'); myp text[] := zt_my_perms();
        old zt_roles; newpos int; newperms text[];
        known text[] := '{view_stats,manage_roles,view_users,view_reports,manage_reports,manage_app,manage_services}';
begin
  if not zt_has_perm('manage_roles') then raise exception 'You need the Manage roles permission'; end if;
  newperms := coalesce((select array_agg(distinct x) from jsonb_array_elements_text(coalesce(p->'perms', '[]')) x where x = any(known)), '{}');
  if not allp and not (newperms <@ myp) then raise exception 'You can only hand out permissions you have'; end if;
  newpos := coalesce((p->>'position')::int, 1);
  if p ? 'id' and nullif(p->>'id','') is not null then
    select * into old from zt_roles where id = (p->>'id')::uuid for update;
    if not found then raise exception 'Role not found'; end if;
    if old.system then
      -- the Creator role: creators can restyle it, nobody can change its power or place
      if not allp then raise exception 'Only creators can edit the Creator role'; end if;
      update zt_roles set name = coalesce(p->>'name', name), icon = coalesce(p->>'icon', icon), color = coalesce(p->>'color', color),
        image_url = nullif(p->>'image_url',''), effect = coalesce(p->>'effect', effect), description = coalesce(p->>'description', description),
        show_badge = coalesce((p->>'show_badge')::boolean, show_badge)
      where id = old.id;
      return jsonb_build_object('ok', true, 'id', old.id);
    end if;
    if old.position >= mine then raise exception 'You can only edit roles below your highest role'; end if;
    if newpos >= mine then raise exception 'A role can''t be placed at or above your highest role'; end if;
    update zt_roles set name = p->>'name', icon = coalesce(p->>'icon', icon), color = coalesce(p->>'color', color),
      image_url = nullif(p->>'image_url',''), position = newpos, perms = newperms, effect = coalesce(p->>'effect', effect),
      description = coalesce(p->>'description', ''), show_badge = coalesce((p->>'show_badge')::boolean, true)
    where id = old.id;
    return jsonb_build_object('ok', true, 'id', old.id);
  end if;
  if newpos >= mine then raise exception 'A role can''t be placed at or above your highest role'; end if;
  insert into zt_roles (key, name, icon, color, image_url, position, perms, effect, description, show_badge)
  values (coalesce(nullif(p->>'key',''), 'r_' || substr(md5(random()::text), 1, 8)), p->>'name', coalesce(p->>'icon','⭐'), coalesce(p->>'color','#a78bfa'),
          nullif(p->>'image_url',''), newpos, newperms, coalesce(p->>'effect','glow'), coalesce(p->>'description',''), coalesce((p->>'show_badge')::boolean, true))
  returning jsonb_build_object('ok', true, 'id', id) into p;
  return p;
end $$;

create or replace function public.zt_delete_role(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r zt_roles;
begin
  if not zt_has_perm('manage_roles') then raise exception 'You need the Manage roles permission'; end if;
  select * into r from zt_roles where id = p_id;
  if not found then return jsonb_build_object('ok', true); end if;
  if r.system then raise exception 'The Creator role can''t be deleted'; end if;
  if r.position >= zt_my_top() then raise exception 'You can only delete roles below your highest role'; end if;
  delete from zt_roles where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- swap two roles' places in the hierarchy (move up / down)
create or replace function public.zt_swap_roles(p_a uuid, p_b uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a zt_roles; b zt_roles; mine int := zt_my_top();
begin
  if not zt_has_perm('manage_roles') then raise exception 'You need the Manage roles permission'; end if;
  select * into a from zt_roles where id = p_a; select * into b from zt_roles where id = p_b;
  if a.id is null or b.id is null then raise exception 'Role not found'; end if;
  if a.system or b.system or a.position >= mine or b.position >= mine then raise exception 'You can only move roles below your highest role'; end if;
  update zt_roles set position = case when id = a.id then b.position else a.position end where id in (a.id, b.id);
  return jsonb_build_object('ok', true);
end $$;

-- ---------- permissions now drive the staff policies ----------
drop policy if exists zt_reports_staff on public.zt_reports;
create policy zt_reports_staff on public.zt_reports for select to authenticated using (public.zt_has_perm('view_reports'));
drop policy if exists zt_reports_staff_del on public.zt_reports;
create policy zt_reports_staff_del on public.zt_reports for delete to authenticated using (public.zt_has_perm('manage_reports'));
drop policy if exists zt_admin_services_creators on public.zt_admin_services;
create policy zt_admin_services_creators on public.zt_admin_services for all to authenticated
  using (public.zt_has_perm('manage_services')) with check (public.zt_has_perm('manage_services'));

-- stats: same body as 007, gated by the view_stats permission
do $$
declare src text;
begin
  select pg_get_functiondef('public.zt_admin_stats()'::regprocedure) into src;
  src := replace(src, 'if zt_my_app_rank() < 4 then raise exception ''Admins only''; end if;',
                      'if not zt_has_perm(''view_stats'') then raise exception ''You need the View stats permission''; end if;');
  execute src;
end $$;

-- ---------- app-wide settings ----------
create table if not exists public.zt_app_config (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.zt_app_config (id, data) values (1, jsonb_build_object(
  'announcement', jsonb_build_object('on', false, 'text', '', 'color', '#b026ff', 'link', ''),
  'welcome', 'Video and voice hangouts for you and your friends: study, work out, game, or just chill.',
  'features', jsonb_build_object('shop', true, 'board', true, 'nowplaying', true, 'tour', true, 'newcomer_badge', true),
  'newcomer_days', 7
)) on conflict (id) do nothing;
alter table public.zt_app_config enable row level security;
drop policy if exists zt_app_config_read on public.zt_app_config;
create policy zt_app_config_read on public.zt_app_config for select to anon, authenticated using (true);
drop policy if exists zt_app_config_edit on public.zt_app_config;
create policy zt_app_config_edit on public.zt_app_config for update to authenticated
  using (public.zt_has_perm('manage_app')) with check (public.zt_has_perm('manage_app') and id = 1);
grant select on public.zt_app_config to anon, authenticated;
grant update (data, updated_at, updated_by) on public.zt_app_config to authenticated;
grant select on public.zt_roles, public.zt_role_members to anon, authenticated;
