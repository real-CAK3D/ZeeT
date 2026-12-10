-- Verified bots, guest bots in other people's rooms, and the "What's new" log.

-- ---------- verified bots ----------
-- a bot owner asks; a creator verifies. Renaming a verified bot drops the check (it has to be looked at again).
alter table public.zt_bots add column if not exists verify_state text not null default 'none'
  check (verify_state in ('none', 'asked', 'verified', 'declined'));
alter table public.zt_bots add column if not exists verify_note text check (char_length(verify_note) <= 300);
alter table public.zt_bots add column if not exists verified_at timestamptz;
alter table public.zt_bots add column if not exists verified_by uuid references public.zt_profiles(id) on delete set null;

-- zt_is_creator(p_uid) already exists (role membership check)

create or replace function public.zt_bot_verify_ask() returns jsonb
language plpgsql security definer set search_path = public as $$
declare b zt_bots;
begin
  perform zt_bot_get();
  select * into b from zt_bots where owner_id = auth.uid();
  if b.verify_state = 'verified' then raise exception 'Your bot is already verified'; end if;
  if regexp_replace(lower(b.name), '[^a-z]', '', 'g') like '%zeetbot%' then raise exception 'Give your bot its own name first'; end if;
  if zt_restriction(auth.uid()) in ('ban', 'timeout', 'mute') then raise exception 'You can''t ask right now'; end if;
  update zt_bots set verify_state = 'asked', verify_note = null where owner_id = auth.uid();
  return zt_bot_get();
end $$;
revoke all on function public.zt_bot_verify_ask() from public, anon;
grant execute on function public.zt_bot_verify_ask() to authenticated;

-- creators: the queue of bots waiting for a check
create or replace function public.zt_bot_verify_queue() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not zt_is_creator() then raise exception 'Creators only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('owner_id', b.owner_id, 'name', b.name, 'face', b.face, 'vibe', b.vibe, 'xp', b.xp,
      'owner_name', p.display_name, 'owner_handle', p.handle,
      'games', (select count(*) from zt_bot_games g where g.owner_id = b.owner_id and g.status = 'approved'),
      'cmds', (select coalesce(jsonb_agg(c.name || ': ' || c.template), '[]') from zt_custom_cmds c where c.owner_id = b.owner_id))
    order by b.created_at)
    from zt_bots b join zt_profiles p on p.id = b.owner_id where b.verify_state = 'asked'), '[]');
end $$;
revoke all on function public.zt_bot_verify_queue() from public, anon;
grant execute on function public.zt_bot_verify_queue() to authenticated;

create or replace function public.zt_bot_verify(p_owner uuid, p_ok boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare nm text;
begin
  if not zt_is_creator() then raise exception 'Only creators can verify bots'; end if;
  update zt_bots set verify_state = case when p_ok then 'verified' else 'declined' end,
    verify_note = nullif(btrim(coalesce(p_note, '')), ''), verified_at = case when p_ok then now() end, verified_by = case when p_ok then auth.uid() end
  where owner_id = p_owner returning name into nm;
  if not found then raise exception 'Bot not found'; end if;
  if not p_ok then update zt_room_bots set status = 'removed' where owner_id = p_owner and status in ('pending', 'approved'); end if;
  perform zt_inbox_add(p_owner, 'system', case when p_ok then nm || ' is verified!' else nm || ' wasn''t verified' end,
    case when p_ok then 'Now you can ask to bring it into your friends'' rooms' else coalesce(nullif(btrim(coalesce(p_note, '')), ''), 'A creator said not yet') end, 'bot', null);
  perform zt_audit('bot_verify_' || case when p_ok then 'yes' else 'no' end, jsonb_build_object('owner', p_owner, 'name', nm));
end $$;
revoke all on function public.zt_bot_verify(uuid, boolean, text) from public, anon;
grant execute on function public.zt_bot_verify(uuid, boolean, text) to authenticated;

-- renaming a verified bot sends it back for a check
create or replace function public.zt_bot_set(p_name text, p_face text, p_vibe text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare old text;
begin
  perform zt_bot_get();
  if p_name is not null and regexp_replace(lower(p_name), '[^a-z]', '', 'g') like '%zeetbot%' and btrim(p_name) <> 'ZeeT Bot' then
    raise exception 'That name is taken by ZeeT Bot. Pick your own'; end if;
  select name into old from zt_bots where owner_id = auth.uid();
  update zt_bots set name = coalesce(nullif(left(trim(p_name), 24), ''), name),
                     face = coalesce(nullif(left(trim(p_face), 16), ''), face),
                     vibe = coalesce(p_vibe, vibe)
  where owner_id = auth.uid();
  if nullif(left(trim(coalesce(p_name, '')), 24), '') is not null and left(trim(p_name), 24) <> old then
    update zt_bots set verify_state = 'none', verified_at = null, verified_by = null where owner_id = auth.uid() and verify_state <> 'none';
    update zt_room_bots set status = 'removed' where owner_id = auth.uid() and status in ('pending', 'approved');
  end if;
  return zt_bot_get();
end $$;

-- ---------- guest bots ----------
create table if not exists public.zt_room_bots (
  room_id uuid not null references public.zt_rooms(id) on delete cascade,
  owner_id uuid not null references public.zt_profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'removed')),
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.zt_profiles(id) on delete set null,
  primary key (room_id, owner_id)
);
alter table public.zt_room_bots enable row level security; -- read through the functions below only

-- the bots working in a room: the owner's bot (when switched on) + approved guest bots that are still verified and still members
create or replace function public.zt_room_bots(p_room uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x->>'host' desc, x->>'name'), '[]') from (
    select jsonb_build_object('owner_id', b.owner_id, 'name', zt_bot_label(b.owner_id, b.name), 'face', b.face, 'vibe', b.vibe,
      'host', true, 'verified', b.verify_state = 'verified') x
    from zt_rooms r join zt_bots b on b.owner_id = r.owner_id where r.id = p_room and b.in_rooms
    union all
    select jsonb_build_object('owner_id', b.owner_id, 'name', b.name, 'face', b.face, 'vibe', b.vibe, 'host', false, 'verified', true,
      'by', p.display_name)
    from zt_room_bots rb join zt_bots b on b.owner_id = rb.owner_id join zt_profiles p on p.id = rb.owner_id
    where rb.room_id = p_room and rb.status = 'approved' and b.verify_state = 'verified'
      and exists (select 1 from zt_room_members m where m.room_id = p_room and m.user_id = rb.owner_id and not m.banned)
  ) s
  where zt_my_rank(p_room) > 0 $$;
revoke all on function public.zt_room_bots(uuid) from public, anon;
grant execute on function public.zt_room_bots(uuid) to authenticated;

-- requests waiting (room owner/admins see them all; others see their own)
create or replace function public.zt_room_bot_requests(p_room uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('owner_id', rb.owner_id, 'name', b.name, 'face', b.face, 'by', p.display_name,
      'handle', p.handle, 'status', rb.status, 'at', rb.requested_at,
      'games', (select coalesce(jsonb_agg(g.name), '[]') from zt_bot_games g where g.owner_id = rb.owner_id and g.status = 'approved'))
    order by rb.requested_at), '[]')
  from zt_room_bots rb join zt_bots b on b.owner_id = rb.owner_id join zt_profiles p on p.id = rb.owner_id
  where rb.room_id = p_room and rb.status = 'pending' and (zt_my_rank(p_room) >= 3 or rb.owner_id = auth.uid()) $$;
revoke all on function public.zt_room_bot_requests(uuid) from public, anon;
grant execute on function public.zt_room_bot_requests(uuid) to authenticated;

create or replace function public.zt_room_bot_ask(p_room uuid) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); b zt_bots; r zt_rooms; st text;
begin
  select * into r from zt_rooms where id = p_room;
  if not found or zt_my_rank(p_room) < 1 then raise exception 'You have to be in this room first'; end if;
  if r.owner_id = me then raise exception 'It''s your room: switch on "My bot runs my rooms" instead'; end if;
  select * into b from zt_bots where owner_id = me;
  if b.verify_state is distinct from 'verified' then raise exception 'Your bot needs a creator''s verified check first'; end if;
  if zt_restriction(me) in ('ban', 'timeout', 'mute') then raise exception 'You can''t ask right now'; end if;
  select status into st from zt_room_bots where room_id = p_room and owner_id = me;
  if st = 'approved' then raise exception 'Your bot is already in this room'; end if;
  if st = 'pending' then raise exception 'Already asked. Waiting on the room owner'; end if;
  if (select count(*) from zt_room_bots where room_id = p_room and status = 'approved') >= 5 then raise exception 'This room has 5 guest bots already'; end if;
  insert into zt_room_bots (room_id, owner_id) values (p_room, me)
    on conflict (room_id, owner_id) do update set status = 'pending', requested_at = now(), decided_at = null, decided_by = null;
  perform zt_inbox_add(r.owner_id, 'system', zt_name(me) || ' wants to bring ' || b.name || ' into ' || r.name,
    'Open the room''s Bots tab to say yes or no', 'room-bots:' || p_room, me);
  return 'pending';
end $$;
revoke all on function public.zt_room_bot_ask(uuid) from public, anon;
grant execute on function public.zt_room_bot_ask(uuid) to authenticated;

create or replace function public.zt_room_bot_decide(p_room uuid, p_owner uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r zt_rooms; nm text;
begin
  if zt_my_rank(p_room) < 3 then raise exception 'Only the room owner or admins can do that'; end if;
  update zt_room_bots set status = case when p_ok then 'approved' else 'declined' end, decided_at = now(), decided_by = auth.uid()
    where room_id = p_room and owner_id = p_owner and status = 'pending';
  if not found then raise exception 'No request from that bot'; end if;
  select * into r from zt_rooms where id = p_room;
  select name into nm from zt_bots where owner_id = p_owner;
  perform zt_inbox_add(p_owner, 'system', case when p_ok then nm || ' is in ' || r.name || '!' else nm || ' wasn''t let into ' || r.name end,
    case when p_ok then 'Your bot''s games work there now' else 'The room owner said no this time' end, 'rooms', auth.uid());
  insert into zt_mod_log (room_id, actor_id, target_id, action, detail)
    values (p_room, auth.uid(), p_owner, case when p_ok then 'bot_in' else 'bot_no' end, nm);
end $$;
revoke all on function public.zt_room_bot_decide(uuid, uuid, boolean) from public, anon;
grant execute on function public.zt_room_bot_decide(uuid, uuid, boolean) to authenticated;

-- the room owner/admins kick a guest bot, or its owner takes it out
create or replace function public.zt_room_bot_remove(p_room uuid, p_owner uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if zt_my_rank(p_room) < 3 and p_owner <> auth.uid() then raise exception 'Only the room owner, admins or the bot''s owner can do that'; end if;
  update zt_room_bots set status = 'removed', decided_at = now(), decided_by = auth.uid() where room_id = p_room and owner_id = p_owner;
end $$;
revoke all on function public.zt_room_bot_remove(uuid, uuid) from public, anon;
grant execute on function public.zt_room_bot_remove(uuid, uuid) to authenticated;

-- ---------- What's new ----------
create table if not exists public.zt_updates (
  id bigint generated always as identity primary key,
  version text not null unique check (version ~ '^[0-9]+\.[0-9]+(\.[0-9]+)?$'),
  title text not null check (char_length(title) between 2 and 80),
  items jsonb not null default '[]',     -- [{ "k": "new" | "fix" | "better", "t": "text" }]
  published_at timestamptz not null default now(),
  created_by uuid references public.zt_profiles(id) on delete set null
);
alter table public.zt_updates enable row level security;
drop policy if exists zt_updates_read on public.zt_updates;
create policy zt_updates_read on public.zt_updates for select to anon, authenticated using (published_at <= now());
grant select on public.zt_updates to anon, authenticated;

create or replace function public.zt_update_save(p_version text, p_title text, p_items jsonb, p_at timestamptz default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare it jsonb; clean jsonb := '[]'; uid bigint;
begin
  if not zt_is_creator() then raise exception 'Only creators can post updates'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Add at least one line'; end if;
  if jsonb_array_length(p_items) > 40 then raise exception '40 lines max'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    if coalesce(it->>'k', '') not in ('new', 'fix', 'better') or char_length(btrim(coalesce(it->>'t', ''))) not between 2 and 200 then
      raise exception 'Each line needs a type (new, fix, better) and 2-200 letters'; end if;
    clean := clean || jsonb_build_array(jsonb_build_object('k', it->>'k', 't', btrim(it->>'t')));
  end loop;
  insert into zt_updates (version, title, items, published_at, created_by) values (btrim(p_version), btrim(p_title), clean, coalesce(p_at, now()), auth.uid())
  on conflict (version) do update set title = excluded.title, items = excluded.items, published_at = coalesce(p_at, zt_updates.published_at)
  returning id into uid;
  perform zt_audit('update_post', jsonb_build_object('version', p_version));
  return uid;
end $$;
revoke all on function public.zt_update_save(text, text, jsonb, timestamptz) from public, anon;
grant execute on function public.zt_update_save(text, text, jsonb, timestamptz) to authenticated;

create or replace function public.zt_update_delete(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not zt_is_creator() then raise exception 'Only creators can remove updates'; end if;
  delete from zt_updates where id = p_id;
  perform zt_audit('update_delete', jsonb_build_object('id', p_id));
end $$;
revoke all on function public.zt_update_delete(bigint) from public, anon;
grant execute on function public.zt_update_delete(bigint) to authenticated;
