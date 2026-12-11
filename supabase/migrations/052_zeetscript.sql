-- 052: ZeeTScript (ZTS). Each bot gets a little file tree of scripts (commands/, buttons/, events/, lib/).
-- Owners edit drafts; a creator checks a submitted version before it goes live; the zt-bot edge function runs the live
-- version (server-side, so nobody can fake a bot's reply) and keeps the bot's memory.

-- ---------- drafts ----------
create table if not exists public.zt_bot_code (
  owner_id uuid not null references public.zt_profiles(id) on delete cascade,
  path text not null check (path ~ '^(commands|buttons|lib)/[a-z0-9_-]{1,24}\.zts$' or path in ('events/join.zts', 'events/message.zts')),
  body text not null check (octet_length(body) <= 4000),
  updated_at timestamptz not null default now(),
  primary key (owner_id, path));
alter table public.zt_bot_code enable row level security;
drop policy if exists zt_bot_code_own on public.zt_bot_code;
create policy zt_bot_code_own on public.zt_bot_code for select to authenticated using (owner_id = (select auth.uid()));

-- ---------- versions sent for a check ----------
create table if not exists public.zt_bot_releases (
  id bigserial primary key,
  owner_id uuid not null references public.zt_profiles(id) on delete cascade,
  files jsonb not null,
  manifest jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'live', 'declined', 'old', 'pulled')),
  note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.zt_profiles(id) on delete set null);
create index if not exists zt_bot_releases_owner on public.zt_bot_releases (owner_id, id desc);
create index if not exists zt_bot_releases_pending on public.zt_bot_releases (status) where status = 'pending';
alter table public.zt_bot_releases enable row level security;

alter table public.zt_bots add column if not exists zts_live bigint references public.zt_bot_releases(id) on delete set null;
alter table public.zt_bots add column if not exists zts_manifest jsonb;

-- ---------- the bot's memory (only the server writes it) ----------
create table if not exists public.zt_bot_memory (
  owner_id uuid not null references public.zt_profiles(id) on delete cascade,
  k text not null check (char_length(k) <= 120),
  v text not null check (char_length(v) <= 300),
  updated_at timestamptz not null default now(),
  primary key (owner_id, k));
alter table public.zt_bot_memory enable row level security;

-- ZTS cards carry buttons/fields/theme; the receipt keeps them so friends' apps can check those too
alter table public.zt_game_log add column if not exists extra jsonb;

-- ---------- drafts: save / import / delete / list ----------
create or replace function public.zt_bot_code_save(p_path text, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return jsonb_build_object('ok', false, 'reason', 'Sign in first'); end if;
  if not (p_path ~ '^(commands|buttons|lib)/[a-z0-9_-]{1,24}\.zts$' or p_path in ('events/join.zts', 'events/message.zts')) then
    return jsonb_build_object('ok', false, 'reason', 'Files go in commands/, buttons/, lib/ or events/ (join.zts, message.zts)'); end if;
  if octet_length(coalesce(p_body, '')) > 4000 then return jsonb_build_object('ok', false, 'reason', 'Files are 4000 bytes max'); end if;
  if not exists (select 1 from zt_bot_code where owner_id = me and path = p_path)
     and (select count(*) from zt_bot_code where owner_id = me) >= 60 then
    return jsonb_build_object('ok', false, 'reason', '60 files max'); end if;
  if p_path like 'commands/%' and not exists (select 1 from zt_bot_code where owner_id = me and path = p_path)
     and (select count(*) from zt_bot_code where owner_id = me and path like 'commands/%') >= 25 then
    return jsonb_build_object('ok', false, 'reason', '25 commands max'); end if;
  insert into zt_bots (owner_id) values (me) on conflict do nothing;
  insert into zt_bot_code (owner_id, path, body) values (me, p_path, coalesce(p_body, ''))
    on conflict (owner_id, path) do update set body = excluded.body, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.zt_bot_code_delete(p_path text) returns jsonb
language sql security definer set search_path = public as $$
  with d as (delete from zt_bot_code where owner_id = auth.uid() and path = p_path returning 1)
  select jsonb_build_object('ok', exists (select 1 from d)) $$;

-- add many files at once (templates). p_files = [{path, body}]; existing files are kept unless p_overwrite
create or replace function public.zt_bot_code_import(p_files jsonb, p_overwrite boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f jsonb; r jsonb; added int := 0; skipped text[] := '{}';
begin
  if jsonb_typeof(p_files) <> 'array' or jsonb_array_length(p_files) > 30 then return jsonb_build_object('ok', false, 'reason', 'Bad file list'); end if;
  for f in select * from jsonb_array_elements(p_files) loop
    if not p_overwrite and exists (select 1 from zt_bot_code where owner_id = auth.uid() and path = f->>'path') then
      skipped := skipped || (f->>'path'); continue; end if;
    r := zt_bot_code_save(f->>'path', f->>'body');
    if not (r->>'ok')::boolean then return r || jsonb_build_object('path', f->>'path', 'added', added); end if;
    added := added + 1;
  end loop;
  return jsonb_build_object('ok', true, 'added', added, 'skipped', to_jsonb(skipped));
end $$;

-- the Studio: my drafts + where my versions stand
create or replace function public.zt_bot_code_mine() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'files', (select coalesce(jsonb_agg(jsonb_build_object('path', path, 'body', body, 'at', updated_at) order by path), '[]') from zt_bot_code where owner_id = auth.uid()),
    'live', (select jsonb_build_object('id', r.id, 'at', r.reviewed_at, 'files', r.files, 'manifest', r.manifest) from zt_bots b join zt_bot_releases r on r.id = b.zts_live where b.owner_id = auth.uid()),
    'latest', (select jsonb_build_object('id', id, 'status', status, 'note', note, 'at', created_at) from zt_bot_releases where owner_id = auth.uid() order by id desc limit 1),
    'memory', (select count(*) from zt_bot_memory where owner_id = auth.uid() and k ~ '^(b|u|r):')) $$;

-- turn my bot's scripts off (or back on with the last approved version)
create or replace function public.zt_bot_zts_pull() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update zt_bot_releases set status = 'pulled' where owner_id = auth.uid() and status = 'live';
  update zt_bots set zts_live = null, zts_manifest = null where owner_id = auth.uid();
  return jsonb_build_object('ok', true);
end $$;

-- ---------- memory: the owner can look and wipe ----------
create or replace function public.zt_bot_memory_mine() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('k', k, 'v', v, 'at', updated_at) order by k), '[]')
  from (select * from zt_bot_memory where owner_id = auth.uid() and k ~ '^(b|u|r|c):' order by k limit 500) m $$;
create or replace function public.zt_bot_memory_wipe(p_key text default null) returns jsonb
language sql security definer set search_path = public as $$
  with d as (delete from zt_bot_memory where owner_id = auth.uid() and (p_key is null or k = p_key) returning 1)
  select jsonb_build_object('ok', true, 'removed', (select count(*) from d)) $$;

-- ---------- creators check versions ----------
create or replace function public.zt_bot_release_queue() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'owner_id', r.owner_id, 'by', p.display_name, 'handle', p.handle,
      'bot', zt_bot_label(r.owner_id, b.name), 'files', r.files, 'manifest', r.manifest, 'at', r.created_at,
      'live', (select l.files from zt_bot_releases l where l.id = b.zts_live)) order by r.id), '[]')
  from zt_bot_releases r join zt_profiles p on p.id = r.owner_id left join zt_bots b on b.owner_id = r.owner_id
  where r.status = 'pending' and zt_is_creator() $$;

create or replace function public.zt_bot_release_review(p_id bigint, p_ok boolean, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r zt_bot_releases;
begin
  if not zt_is_creator() then return jsonb_build_object('ok', false, 'reason', 'Creators only'); end if;
  select * into r from zt_bot_releases where id = p_id and status = 'pending' for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'Already checked'); end if;
  if r.owner_id = auth.uid() and not exists (select 1 from zt_role_members m join zt_roles x on x.id = m.role_id where m.user_id = auth.uid() and x.key = 'owner') then
    return jsonb_build_object('ok', false, 'reason', 'Another creator has to check your own bot'); end if;
  if p_ok then
    update zt_bot_releases set status = 'old' where owner_id = r.owner_id and status = 'live';
    update zt_bot_releases set status = 'live', note = left(p_note, 300), reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
    insert into zt_bots (owner_id) values (r.owner_id) on conflict do nothing;
    update zt_bots set zts_live = p_id, zts_manifest = r.manifest where owner_id = r.owner_id;
    perform zt_inbox_add(r.owner_id, 'game', 'Your bot''s scripts are live!', coalesce(nullif(left(p_note, 200), ''), 'A creator checked them. Your commands work in your rooms now'), 'studio', auth.uid());
  else
    update zt_bot_releases set status = 'declined', note = left(p_note, 300), reviewed_at = now(), reviewed_by = auth.uid() where id = p_id;
    perform zt_inbox_add(r.owner_id, 'game', 'Your bot''s scripts need changes', coalesce(nullif(left(p_note, 200), ''), 'Open the Studio to fix them and send again'), 'studio', auth.uid());
  end if;
  perform zt_audit('zts_review', jsonb_build_object('release', p_id, 'owner', r.owner_id, 'ok', p_ok));
  return jsonb_build_object('ok', true);
end $$;

-- ---------- what ZTS bots offer in a room (commands for the / menu, triggers, join) ----------
create or replace function public.zt_room_zts(p_room uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('owner_id', b.owner_id, 'name', zt_bot_label(b.owner_id, b.name), 'face', b.face,
      'host', x.host, 'manifest', b.zts_manifest) order by x.host desc), '[]')
  from (
    select r.owner_id, true host from zt_rooms r join zt_bots b on b.owner_id = r.owner_id where r.id = p_room and b.in_rooms
    union
    select rb.owner_id, false from zt_room_bots rb join zt_bots b on b.owner_id = rb.owner_id
    where rb.room_id = p_room and rb.status = 'approved' and b.verify_state = 'verified'
      and exists (select 1 from zt_room_members m where m.room_id = p_room and m.user_id = rb.owner_id and not m.banned)
  ) x join zt_bots b on b.owner_id = x.owner_id
  where b.zts_manifest is not null and zt_my_rank(p_room) > 0 $$;

-- ---------- server only (zt-bot edge function, service role) ----------
-- everything a run needs in one go
create or replace function public.zt_zts_ctx(p_room uuid, p_owner uuid, p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'rank', coalesce((select zt_role_rank(role) from zt_room_members where room_id = p_room and user_id = p_user and not banned), 0),
    'room', (select jsonb_build_object('id', id, 'name', name) from zt_rooms where id = p_room),
    'in_room', exists (select 1 from zt_rooms r join zt_bots b on b.owner_id = r.owner_id where r.id = p_room and r.owner_id = p_owner and b.in_rooms)
      or exists (select 1 from zt_room_bots rb join zt_bots b on b.owner_id = rb.owner_id where rb.room_id = p_room and rb.owner_id = p_owner
        and rb.status = 'approved' and b.verify_state = 'verified'
        and exists (select 1 from zt_room_members m where m.room_id = p_room and m.user_id = p_owner and not m.banned)),
    'bot', (select jsonb_build_object('name', zt_bot_label(b.owner_id, b.name), 'face', b.face) from zt_bots b where b.owner_id = p_owner),
    'files', (select r.files from zt_bots b join zt_bot_releases r on r.id = b.zts_live where b.owner_id = p_owner),
    'manifest', (select zts_manifest from zt_bots where owner_id = p_owner),
    'me', (select jsonb_build_object('id', id, 'name', display_name, 'handle', handle) from zt_profiles where id = p_user),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name, 'handle', p.handle)), '[]')
      from (select user_id from zt_room_members where room_id = p_room and not banned limit 300) m join zt_profiles p on p.id = m.user_id),
    'memory', (select coalesce(jsonb_object_agg(k, v), '{}') from zt_bot_memory where owner_id = p_owner)) $$;

-- save memory changes, log the card, send the DM. Returns the receipt id.
create or replace function public.zt_zts_commit(p_owner uuid, p_user uuid, p_set jsonb, p_del text[], p_card jsonb, p_dm text, p_bot text) returns bigint
language plpgsql security definer set search_path = public as $$
declare lid bigint;
begin
  if p_set is not null and p_set <> '{}'::jsonb then
    insert into zt_bot_memory (owner_id, k, v)
      select p_owner, left(e.key, 120), left(e.value, 300) from jsonb_each_text(p_set) e
      on conflict (owner_id, k) do update set v = excluded.v, updated_at = now();
  end if;
  if p_del is not null and cardinality(p_del) > 0 then delete from zt_bot_memory where owner_id = p_owner and k = any(p_del); end if;
  if p_dm is not null and p_dm <> '' then
    perform zt_inbox_add(p_user, 'game', left(coalesce(p_bot, 'A bot') || ' says', 80), left(p_dm, 300), null, p_owner);
  end if;
  if p_card is not null then
    insert into zt_game_log (by_id, title, text, icon, extra) values (p_user, coalesce(p_card->>'title', ''), coalesce(p_card->>'text', ''), p_card->>'icon', p_card->'extra')
      returning id into lid;
  end if;
  return lid;
end $$;

-- old cooldowns/trigger timers tidy themselves
create or replace function public.zt_zts_tidy() returns void
language sql security definer set search_path = public as $$
  delete from zt_bot_memory where k ~ '^(cd|tm|rl):' and updated_at < now() - interval '8 days' $$;

-- ---------- grants ----------
do $$ declare f text; begin
  foreach f in array array['zt_bot_code_save(text,text)', 'zt_bot_code_delete(text)', 'zt_bot_code_import(jsonb,boolean)', 'zt_bot_code_mine()',
    'zt_bot_zts_pull()', 'zt_bot_memory_mine()', 'zt_bot_memory_wipe(text)', 'zt_bot_release_queue()', 'zt_bot_release_review(bigint,boolean,text)', 'zt_room_zts(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['zt_zts_ctx(uuid,uuid,uuid)', 'zt_zts_commit(uuid,uuid,jsonb,text[],jsonb,text,text)', 'zt_zts_tidy()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
