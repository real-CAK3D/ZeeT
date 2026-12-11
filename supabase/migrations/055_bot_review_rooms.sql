-- 055: bot review rooms. A version waiting for a check gets a private sandbox room: only the bot's maker and creators
-- can be in it. The waiting (not live yet) scripts run there, with their own pretend memory ('sbx:' keys), so the maker
-- can show the bot off and a creator can run every command before saying yes.

alter table public.zt_rooms add column if not exists review_of bigint references public.zt_bot_releases(id) on delete set null;
create unique index if not exists zt_rooms_review_of on public.zt_rooms(review_of) where review_of is not null;

-- who may be in a room: anyone, unless it's a review room
create or replace function public.zt_review_room_ok(p_room uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from zt_rooms where id = p_room and review_of is not null)
    or exists (select 1 from zt_rooms r join zt_bot_releases b on b.id = r.review_of where r.id = p_room and b.owner_id = p_user)
    or zt_is_creator(p_user) $$;

-- every way into a room (codes, invites, knocks, groups) goes through zt_room_members
create or replace function public.zt_review_room_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not zt_review_room_ok(new.room_id, new.user_id) then raise exception 'This is a private room for a bot check'; end if;
  return new;
end $$;
drop trigger if exists zt_review_room_guard on public.zt_room_members;
create trigger zt_review_room_guard before insert on public.zt_room_members for each row execute function public.zt_review_room_guard();

-- a friendly no instead of an error when someone tries the code
create or replace function public.zt_join_room(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m text := zt_mod_block_msg(); res jsonb;
begin
  if m is not null then return jsonb_build_object('status', 'denied', 'ok', false, 'reason', m); end if;
  if (select count(*) from zt_join_attempts where user_id = auth.uid() and at > now() - interval '10 minutes') >= 10 then
    return jsonb_build_object('status', 'denied', 'ok', false, 'reason', 'Too many wrong codes. Try again in a few minutes');
  end if;
  if exists (select 1 from zt_rooms r where r.code = upper(trim(p_code)) and not zt_review_room_ok(r.id, auth.uid())) then
    return jsonb_build_object('status', 'denied', 'ok', false, 'reason', 'This is a private room for a bot check');
  end if;
  res := zt_join_room_core(p_code);
  if res->>'reason' = 'No room with that code' then insert into zt_join_attempts (user_id) values (auth.uid()); end if;
  return res;
end $$;

-- open (or make) the review room for a waiting version. The maker or any creator can.
create or replace function public.zt_bot_review_room(p_release bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rel zt_bot_releases; me uuid := auth.uid(); creator boolean := zt_is_creator(auth.uid()); r zt_rooms; label text;
begin
  select * into rel from zt_bot_releases where id = p_release;
  if not found then return jsonb_build_object('ok', false, 'reason', 'No such version'); end if;
  if rel.owner_id <> me and not creator then return jsonb_build_object('ok', false, 'reason', 'Only the bot''s maker and creators can open this'); end if;
  select * into r from zt_rooms where review_of = p_release;
  if not found then
    if rel.status <> 'pending' then return jsonb_build_object('ok', false, 'reason', 'This version was already checked'); end if;
    label := coalesce((select zt_bot_label(owner_id, name) from zt_bots where owner_id = rel.owner_id), 'Bot');
    insert into zt_rooms (name, emoji, mode, owner_id, dropin, review_of)
      values (left(label || ' check', 40), '🔍', 'chill', rel.owner_id, true, p_release) returning * into r;
    insert into zt_room_members (room_id, user_id, role) values (r.id, rel.owner_id, 'owner');
  end if;
  if creator and me <> rel.owner_id then
    insert into zt_room_members (room_id, user_id, role) values (r.id, me, 'admin')
      on conflict (room_id, user_id) do update set hidden = false;
    if rel.status = 'pending' then
      perform zt_inbox_add(rel.owner_id, 'game', 'A creator is checking your bot', 'Hop in the review room to show them how it works', '/?join=' || r.code, me);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'room_id', r.id, 'code', r.code, 'status', rel.status);
end $$;
grant execute on function public.zt_bot_review_room(bigint) to authenticated;

-- the Code tab in a review room: every file of the version, for members only
create or replace function public.zt_review_room_code(p_room uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', rel.id, 'status', rel.status, 'note', rel.note, 'owner_id', rel.owner_id,
      'bot', zt_bot_label(rel.owner_id, b.name), 'files', rel.files, 'manifest', rel.manifest,
      'live', (select l.files from zt_bot_releases l where l.id = b.zts_live and l.id <> rel.id))
  from zt_rooms r join zt_bot_releases rel on rel.id = r.review_of left join zt_bots b on b.owner_id = rel.owner_id
  where r.id = p_room and zt_my_rank(p_room) > 0 $$;
grant execute on function public.zt_review_room_code(uuid) to authenticated;

-- creators see whether a version already has a room
create or replace function public.zt_bot_release_queue() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'owner_id', r.owner_id, 'by', p.display_name, 'handle', p.handle,
      'bot', zt_bot_label(r.owner_id, b.name), 'files', r.files, 'manifest', r.manifest, 'at', r.created_at,
      'live', (select l.files from zt_bot_releases l where l.id = b.zts_live),
      'room', (select x.code from zt_rooms x where x.review_of = r.id)) order by r.id), '[]')
  from zt_bot_releases r join zt_profiles p on p.id = r.owner_id left join zt_bots b on b.owner_id = r.owner_id
  where r.status = 'pending' and zt_is_creator() $$;

-- the bot list for a room: a review room has only the waiting version
create or replace function public.zt_room_zts(p_room uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from zt_rooms where id = p_room and review_of is not null) then
    (select coalesce(jsonb_agg(jsonb_build_object('owner_id', rel.owner_id, 'name', zt_bot_label(rel.owner_id, b.name), 'face', coalesce(b.face, 'bot'),
        'host', true, 'sandbox', true, 'manifest', rel.manifest)), '[]')
     from zt_rooms r join zt_bot_releases rel on rel.id = r.review_of and rel.status = 'pending' left join zt_bots b on b.owner_id = rel.owner_id
     where r.id = p_room and zt_my_rank(p_room) > 0)
  else
    (select coalesce(jsonb_agg(jsonb_build_object('owner_id', b.owner_id, 'name', zt_bot_label(b.owner_id, b.name), 'face', b.face,
        'host', x.host, 'manifest', b.zts_manifest) order by x.host desc), '[]')
     from (
       select r.owner_id, true host from zt_rooms r join zt_bots b on b.owner_id = r.owner_id where r.id = p_room and b.in_rooms
       union
       select rb.owner_id, false from zt_room_bots rb join zt_bots b on b.owner_id = rb.owner_id
       where rb.room_id = p_room and rb.status = 'approved' and b.verify_state = 'verified'
         and exists (select 1 from zt_room_members m where m.room_id = p_room and m.user_id = rb.owner_id and not m.banned)
     ) x join zt_bots b on b.owner_id = x.owner_id
     where b.zts_manifest is not null and zt_my_rank(p_room) > 0)
  end $$;

-- what a run needs: in a review room, the waiting version and its sandbox memory
create or replace function public.zt_zts_ctx(p_room uuid, p_owner uuid, p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with sx as (
    select rel.files, rel.manifest from zt_rooms r join zt_bot_releases rel on rel.id = r.review_of
    where r.id = p_room and rel.status = 'pending' and rel.owner_id = p_owner
  ), review as (select exists (select 1 from zt_rooms where id = p_room and review_of is not null) v)
  select jsonb_build_object(
    'rank', coalesce((select zt_role_rank(role) from zt_room_members where room_id = p_room and user_id = p_user and not banned), 0),
    'room', (select jsonb_build_object('id', id, 'name', name) from zt_rooms where id = p_room),
    'sandbox', exists (select 1 from sx),
    'in_room', exists (select 1 from sx)
      or (not (select v from review) and (
        exists (select 1 from zt_rooms r join zt_bots b on b.owner_id = r.owner_id where r.id = p_room and r.owner_id = p_owner and b.in_rooms)
        or exists (select 1 from zt_room_bots rb join zt_bots b on b.owner_id = rb.owner_id where rb.room_id = p_room and rb.owner_id = p_owner
          and rb.status = 'approved' and b.verify_state = 'verified'
          and exists (select 1 from zt_room_members m where m.room_id = p_room and m.user_id = p_owner and not m.banned)))),
    'bot', (select jsonb_build_object('name', zt_bot_label(b.owner_id, b.name), 'face', b.face) from zt_bots b where b.owner_id = p_owner),
    'files', coalesce((select files from sx), (select r.files from zt_bots b join zt_bot_releases r on r.id = b.zts_live where b.owner_id = p_owner)),
    'manifest', coalesce((select manifest from sx), (select zts_manifest from zt_bots where owner_id = p_owner)),
    'me', (select jsonb_build_object('id', id, 'name', display_name, 'handle', handle) from zt_profiles where id = p_user),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name, 'handle', p.handle)), '[]')
      from (select user_id from zt_room_members where room_id = p_room and not banned limit 300) m join zt_profiles p on p.id = m.user_id),
    'memory', case when exists (select 1 from sx)
      then (select coalesce(jsonb_object_agg(substr(k, 5), v), '{}') from zt_bot_memory where owner_id = p_owner and k like 'sbx:%')
      else (select coalesce(jsonb_object_agg(k, v), '{}') from zt_bot_memory where owner_id = p_owner and k not like 'sbx:%') end) $$;

-- once checked, the sandbox memory goes and the room says so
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
  delete from zt_bot_memory where owner_id = r.owner_id and k like 'sbx:%';
  perform zt_audit('zts_review', jsonb_build_object('release', p_id, 'owner', r.owner_id, 'ok', p_ok));
  return jsonb_build_object('ok', true);
end $$;
