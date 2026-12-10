-- Room bots + bot games.
-- ZeeT Bot answers / commands everywhere. A room owner can switch on "my bot runs my rooms": then in the rooms
-- they own, their bot answers instead, and it can run the games they made (once a creator approves each game).
alter table public.zt_bots add column if not exists in_rooms boolean not null default false;

create or replace function public.zt_bot_rooms(p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform zt_bot_get();
  update zt_bots set in_rooms = coalesce(p_on, false) where owner_id = auth.uid();
  return zt_bot_get();
end $$;
revoke all on function public.zt_bot_rooms(boolean) from public, anon;
grant execute on function public.zt_bot_rooms(boolean) to authenticated;

-- games people build for their bot. kinds:
--   quiz:     { items: [{ q, a }] }          the bot asks, first right /answer wins
--   wheel:    { items: [ "outcome", ... ] }  the bot spins and lands on one
--   wyr:      { items: [{ a, b }] }          would you rather, as a poll
--   scramble: { items: [ "word", ... ] }     unscramble the word
create table if not exists public.zt_bot_games (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.zt_profiles(id) on delete cascade,
  name text not null check (name ~ '^[a-z0-9]{3,16}$'),
  about text not null default '' check (char_length(about) <= 80),
  kind text not null check (kind in ('quiz', 'wheel', 'wyr', 'scramble')),
  data jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  staff_note text check (char_length(staff_note) <= 300),
  plays int not null default 0,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.zt_profiles(id) on delete set null,
  unique (owner_id, name)
);
alter table public.zt_bot_games enable row level security;
drop policy if exists zt_bot_games_sel on public.zt_bot_games;
-- everyone can load approved games (they run in the owner's rooms for everyone there); owners see their own; staff see all
create policy zt_bot_games_sel on public.zt_bot_games for select to authenticated
  using (status = 'approved' or owner_id = (select auth.uid()) or public.zt_has_perm('manage_app'));
grant select on public.zt_bot_games to authenticated;

-- the bot a room uses: its owner's bot when they switched it on, else null (ZeeT Bot)
create or replace function public.zt_room_bot(p_room uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('owner_id', b.owner_id, 'name', b.name, 'face', b.face, 'vibe', b.vibe)
  from zt_rooms r join zt_bots b on b.owner_id = r.owner_id
  where r.id = p_room and b.in_rooms $$;
revoke all on function public.zt_room_bot(uuid) from public, anon;
grant execute on function public.zt_room_bot(uuid) to authenticated;

-- check a game's content: right shape, sane sizes, plain text only
create or replace function public.zt_bot_game_check(p_kind text, p_data jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare items jsonb := p_data->'items'; n int; it jsonb; out jsonb := '[]';
begin
  if jsonb_typeof(items) <> 'array' then raise exception 'Add some items'; end if;
  n := jsonb_array_length(items);
  if n < 3 then raise exception 'Add at least 3 items'; end if;
  if n > 50 then raise exception '50 items max'; end if;
  for it in select * from jsonb_array_elements(items) loop
    if p_kind = 'quiz' then
      if char_length(btrim(coalesce(it->>'q', ''))) not between 3 and 140 or char_length(btrim(coalesce(it->>'a', ''))) not between 1 and 40 then
        raise exception 'Each question needs a question (3-140 letters) and an answer (1-40)'; end if;
      out := out || jsonb_build_array(jsonb_build_object('q', btrim(it->>'q'), 'a', btrim(it->>'a')));
    elsif p_kind = 'wyr' then
      if char_length(btrim(coalesce(it->>'a', ''))) not between 2 and 80 or char_length(btrim(coalesce(it->>'b', ''))) not between 2 and 80 then
        raise exception 'Each would-you-rather needs two choices (2-80 letters)'; end if;
      out := out || jsonb_build_array(jsonb_build_object('a', btrim(it->>'a'), 'b', btrim(it->>'b')));
    elsif p_kind = 'scramble' then
      if jsonb_typeof(it) <> 'string' or btrim(it #>> '{}') !~ '^[A-Za-z]{3,14}$' then raise exception 'Scramble words are 3-14 letters, no spaces'; end if;
      out := out || jsonb_build_array(lower(btrim(it #>> '{}')));
    else -- wheel
      if jsonb_typeof(it) <> 'string' or char_length(btrim(it #>> '{}')) not between 1 and 60 then raise exception 'Wheel spots are 1-60 letters'; end if;
      out := out || jsonb_build_array(btrim(it #>> '{}'));
    end if;
  end loop;
  return jsonb_build_object('items', out);
end $$;

-- make or edit a game (editing an approved game sends it back for review)
create or replace function public.zt_bot_game_save(p_name text, p_about text, p_kind text, p_data jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); nm text := lower(btrim(coalesce(p_name, ''))); clean jsonb; gid bigint;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if zt_restriction(me) in ('ban', 'timeout', 'mute') then raise exception 'You can''t make games right now'; end if;
  if nm !~ '^[a-z0-9]{3,16}$' then raise exception 'Command name: 3-16 letters or numbers, no spaces'; end if;
  if p_kind not in ('quiz', 'wheel', 'wyr', 'scramble') then raise exception 'Pick a game type'; end if;
  clean := zt_bot_game_check(p_kind, p_data);
  if (select count(*) from zt_bot_games where owner_id = me) >= 20 and not exists (select 1 from zt_bot_games where owner_id = me and name = nm) then
    raise exception '20 games max. Delete one first'; end if;
  insert into zt_bot_games (owner_id, name, about, kind, data) values (me, nm, left(btrim(coalesce(p_about, '')), 80), p_kind, clean)
  on conflict (owner_id, name) do update set about = excluded.about, kind = excluded.kind, data = excluded.data,
    status = 'pending', staff_note = null, reviewed_at = null, reviewed_by = null
  returning id into gid;
  return gid;
end $$;
revoke all on function public.zt_bot_game_save(text, text, text, jsonb) from public, anon;
grant execute on function public.zt_bot_game_save(text, text, text, jsonb) to authenticated;

create or replace function public.zt_bot_game_delete(p_id bigint) returns void
language sql security definer set search_path = public as $$ delete from zt_bot_games where id = p_id and owner_id = auth.uid() $$;
revoke all on function public.zt_bot_game_delete(bigint) from public, anon;
grant execute on function public.zt_bot_game_delete(bigint) to authenticated;

-- creators approve or turn down games
create or replace function public.zt_bot_game_review(p_id bigint, p_ok boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); g zt_bot_games;
begin
  if not exists (select 1 from zt_role_members m join zt_roles r on r.id = m.role_id where m.user_id = me and r.key = 'creator') then
    raise exception 'Only creators can approve bot games'; end if;
  update zt_bot_games set status = case when p_ok then 'approved' else 'rejected' end, staff_note = nullif(btrim(coalesce(p_note, '')), ''),
    reviewed_at = now(), reviewed_by = me where id = p_id returning * into g;
  if not found then raise exception 'Game not found'; end if;
  perform zt_inbox_add(g.owner_id, 'game', case when p_ok then 'Your bot game /' || g.name || ' is approved!' else 'Your bot game /' || g.name || ' needs changes' end,
    case when p_ok then 'Turn on "My bot runs my rooms" and type /' || g.name || ' in a room you own' else coalesce(g.staff_note, 'A creator turned it down') end,
    'bot', null);
  perform zt_audit('bot_game_' || case when p_ok then 'approve' else 'reject' end, jsonb_build_object('game', p_id, 'name', g.name, 'owner', g.owner_id));
end $$;
revoke all on function public.zt_bot_game_review(bigint, boolean, text) from public, anon;
grant execute on function public.zt_bot_game_review(bigint, boolean, text) to authenticated;

create or replace function public.zt_bot_game_played(p_id bigint) returns void
language sql security definer set search_path = public as $$ update zt_bot_games set plays = plays + 1 where id = p_id and status = 'approved' $$;
revoke all on function public.zt_bot_game_played(bigint) from public, anon;
grant execute on function public.zt_bot_game_played(bigint) to authenticated;

-- a user's bot can't pass as the official ZeeT Bot: in a room it goes by "<owner>'s Bot" until renamed
create or replace function public.zt_bot_label(p_owner uuid, p_name text) returns text
language sql stable security definer set search_path = public as $$
  select case when p_name is null or btrim(p_name) = '' or regexp_replace(lower(p_name), '[^a-z]', '', 'g') like '%zeetbot%'
    then left(coalesce((select display_name from zt_profiles where id = p_owner), 'My') || '''s Bot', 24) else p_name end $$;

create or replace function public.zt_room_bot(p_room uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('owner_id', b.owner_id, 'name', zt_bot_label(b.owner_id, b.name), 'face', b.face, 'vibe', b.vibe)
  from zt_rooms r join zt_bots b on b.owner_id = r.owner_id
  where r.id = p_room and b.in_rooms $$;

create or replace function public.zt_bot_set(p_name text, p_face text, p_vibe text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform zt_bot_get();
  if p_name is not null and regexp_replace(lower(p_name), '[^a-z]', '', 'g') like '%zeetbot%' and btrim(p_name) <> 'ZeeT Bot' then
    raise exception 'That name is taken by ZeeT Bot. Pick your own'; end if;
  update zt_bots set name = coalesce(nullif(left(trim(p_name), 24), ''), name),
                     face = coalesce(nullif(left(trim(p_face), 16), ''), face),
                     vibe = coalesce(p_vibe, vibe)
  where owner_id = auth.uid();
  return zt_bot_get();
end $$;
