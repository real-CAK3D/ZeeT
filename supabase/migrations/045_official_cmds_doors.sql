-- 045: official bot commands + room doors.
--  * Your own /commands are yours only: nobody else can run them (no more using a friend's commands).
--  * Official commands are for everyone: ZeeT ships a starter pack, admins can propose more,
--    and a creator has to approve one before anybody can use it.
--  * Room mods can switch any official command off (or back on) in their room.
--  * Doors: room owners and admins add doors that lead to a website, another room or an activity.

-- ---------- official commands ----------
create table if not exists public.zt_official_cmds (
  id bigserial primary key,
  name text not null unique check (name ~ '^[a-z0-9]{2,16}$'),
  kind text not null default 'reply' check (kind in ('reply','counter')),
  template text not null check (char_length(template) between 1 and 300),
  about text not null default '' check (char_length(about) <= 120),
  status text not null default 'pending' check (status in ('pending','approved','rejected','retired')),
  preset boolean not null default false,
  made_by uuid references public.zt_profiles(id) on delete set null,
  reviewed_by uuid references public.zt_profiles(id) on delete set null,
  reviewed_at timestamptz,
  uses int not null default 0,
  created_at timestamptz not null default now());
alter table public.zt_official_cmds enable row level security; -- read through the RPCs below

create table if not exists public.zt_official_counts (
  cmd_id bigint not null references public.zt_official_cmds(id) on delete cascade,
  target uuid not null, n int not null default 0, primary key (cmd_id, target));
alter table public.zt_official_counts enable row level security;

create table if not exists public.zt_room_cmd_off (
  room_id uuid not null references public.zt_rooms(id) on delete cascade,
  cmd_id bigint not null references public.zt_official_cmds(id) on delete cascade,
  by_id uuid references public.zt_profiles(id) on delete set null,
  at timestamptz not null default now(),
  primary key (room_id, cmd_id));
alter table public.zt_room_cmd_off enable row level security;

-- the starter pack everyone gets
insert into public.zt_official_cmds (name, kind, template, about, status, preset, reviewed_at) values
  ('hug',       'reply',   '{me} gave {target} a big hug',                                   'Hug someone', 'approved', true, now()),
  ('highfive',  'reply',   '{me} high-fived {target}. W',                                    'High five', 'approved', true, now()),
  ('fistbump',  'reply',   '{me} fist-bumped {target}',                                      'Fist bump', 'approved', true, now()),
  ('pat',       'reply',   '{me} gave {target} a head pat',                                  'Head pat', 'approved', true, now()),
  ('cheer',     'reply',   '{me} is hyping up {target}! Let''s gooo',                         'Hype someone up', 'approved', true, now()),
  ('gg',        'reply',   '{me} says GG to {target}. Run it back?',                         'Good game', 'approved', true, now()),
  ('bonk',      'reply',   '{me} bonked {target}. Go touch grass',                           'Bonk', 'approved', true, now()),
  ('yeet',      'reply',   '{me} yeeted {target} into the void',                             'Yeet someone', 'approved', true, now()),
  ('vibecheck', 'reply',   'Vibe check on {target}: {pick:immaculate|valid|lowkey mid|goated|chaotic|cooked}', 'Check a vibe', 'approved', true, now()),
  ('rizz',      'reply',   '{target} has {num:0-100}% rizz',                                 'Rizz meter', 'approved', true, now()),
  ('ship',      'reply',   '{me} + {target} = {num:0-100}% match',                           'Ship two people', 'approved', true, now()),
  ('sus',       'reply',   '{target} is {num:0-100}% sus',                                   'Sus meter', 'approved', true, now()),
  ('cap',       'reply',   'Cap meter: {num:0-100}%. {pick:No cap fr|That''s cap|Lowkey cap|Highkey true}', 'Is it cap?', 'approved', true, now()),
  ('goat',      'reply',   '{target} is the GOAT. Certified.',                               'Crown the GOAT', 'approved', true, now()),
  ('mainchar',  'reply',   '{target} is main character today',                               'Main character', 'approved', true, now()),
  ('npc',       'reply',   '{target} is in NPC mode: {pick:standing still|walking into a wall|saying the same line|buffering}', 'NPC check', 'approved', true, now()),
  ('dub',       'counter', 'W for {target}! That''s {count} Ws',                              'Give a W (it counts)', 'approved', true, now()),
  ('fumble',    'counter', '{target} fumbled. {count} Ls so far, run it back?',             'Hand out an L (it counts)', 'approved', true, now())
on conflict (name) do nothing;

-- fill in a command's template (shared by your own and official commands; {count} is done by the caller)
create or replace function public.zt_cmd_fill(p_tpl text, p_me uuid, p_target uuid) returns text
language plpgsql security definer set search_path = public as $$
declare out text := p_tpl; m text[]; lo int; hi int; opts text[];
begin
  out := replace(out, '{me}', zt_game_name(p_me));
  out := replace(out, '{target}', case when p_target is null then 'everyone' else zt_game_name(p_target) end);
  out := replace(out, '{coin}', case when random() < 0.5 then 'heads' else 'tails' end);
  for i in 1..5 loop
    m := regexp_match(out, '\{num:(\d{1,6})-(\d{1,6})\}');
    exit when m is null;
    lo := least(m[1]::int, m[2]::int); hi := greatest(m[1]::int, m[2]::int);
    out := regexp_replace(out, '\{num:\d{1,6}-\d{1,6}\}', (lo + floor(random() * (hi - lo + 1)))::int::text);
  end loop;
  for i in 1..5 loop
    m := regexp_match(out, '\{pick:([^}]{1,200})\}');
    exit when m is null;
    opts := string_to_array(m[1], '|');
    out := regexp_replace(out, '\{pick:[^}]{1,200}\}', replace(opts[1 + floor(random() * array_length(opts, 1))::int], '\', '\\'));
  end loop;
  return out;
end $$;

-- run a command: your own first, then an approved official one (unless the room switched it off)
drop function if exists public.zt_cmd_run(text, uuid);
drop function if exists public.zt_cmd_do(text, uuid);
create or replace function public.zt_cmd_do(p_name text, p_target uuid, p_room uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare me uuid := auth.uid(); nm text := lower(trim(p_name)); c zt_custom_cmds; o zt_official_cmds; out text; cnt int;
begin
  if me is null then return jsonb_build_object('ok', false, 'text', 'Sign in first'); end if;
  if p_target is not null and not zt_game_can(me, p_target) then return jsonb_build_object('ok', false, 'text', 'Only people in your gang or rooms'); end if;
  select * into c from zt_custom_cmds where owner_id = me and name = nm;
  if c.id is not null then
    out := zt_cmd_fill(c.template, me, p_target);
    if c.kind = 'counter' then
      insert into zt_cmd_counts (cmd_id, target, n) values (c.id, coalesce(p_target, me), 1)
      on conflict (cmd_id, target) do update set n = zt_cmd_counts.n + 1 returning n into cnt;
      out := replace(out, '{count}', cnt::text);
    end if;
    update zt_custom_cmds set uses = uses + 1 where id = c.id;
    return jsonb_build_object('ok', true, 'public', true, 'icon', 'sparkles', 'title', '/' || nm, 'text', left(out, 400));
  end if;
  select * into o from zt_official_cmds where name = nm and status = 'approved';
  if o.id is null then return jsonb_build_object('ok', false, 'text', 'No command called /' || nm); end if;
  if p_room is not null and exists (select 1 from zt_room_cmd_off where room_id = p_room and cmd_id = o.id) then
    return jsonb_build_object('ok', false, 'text', '/' || nm || ' is switched off in this room');
  end if;
  out := zt_cmd_fill(o.template, me, p_target);
  if o.kind = 'counter' then
    insert into zt_official_counts (cmd_id, target, n) values (o.id, coalesce(p_target, me), 1)
    on conflict (cmd_id, target) do update set n = zt_official_counts.n + 1 returning n into cnt;
    out := replace(out, '{count}', cnt::text);
  end if;
  update zt_official_cmds set uses = uses + 1 where id = o.id;
  return jsonb_build_object('ok', true, 'public', true, 'icon', 'bot', 'title', '/' || nm, 'text', left(out, 400));
end $$;

create or replace function public.zt_cmd_run(p_name text, p_target uuid default null, p_room uuid default null) returns jsonb
language sql security definer set search_path = public as $$ select zt_game_receipt(zt_cmd_do(p_name, p_target, p_room)) $$;

-- what you can use: your own, then the official ones (with whether this room switched them off)
drop function if exists public.zt_cmd_list();
create or replace function public.zt_cmd_list(p_room uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_agg(x) from (
    select jsonb_build_object('name', c.name, 'kind', c.kind, 'template', c.template, 'uses', c.uses, 'mine', true, 'by', 'You') x
      from zt_custom_cmds c where c.owner_id = auth.uid()
    union all
    select jsonb_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'template', o.template, 'about', o.about, 'uses', o.uses,
             'mine', false, 'official', true, 'by', 'ZeeT',
             'off', p_room is not null and exists (select 1 from zt_room_cmd_off f where f.room_id = p_room and f.cmd_id = o.id))
      from zt_official_cmds o
      where o.status = 'approved' and not exists (select 1 from zt_custom_cmds c where c.owner_id = auth.uid() and c.name = o.name)
  ) s), '[]')
$$;

-- staff: admins propose, creators approve / reject / retire
create or replace function public.zt_ocmd_propose(p_name text, p_kind text, p_template text, p_about text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare nm text := lower(trim(coalesce(p_name, ''))); boss boolean := zt_is_creator(); st text;
begin
  if not (boss or zt_has_perm('manage_app')) then return jsonb_build_object('ok', false, 'reason', 'Only admins can add official commands'); end if;
  if nm !~ '^[a-z0-9]{2,16}$' then return jsonb_build_object('ok', false, 'reason', 'Names are 2 to 16 letters or numbers'); end if;
  if nm = any(zt_builtin_cmds()) then return jsonb_build_object('ok', false, 'reason', '/' || nm || ' is a built-in command'); end if;
  if char_length(trim(coalesce(p_template, ''))) < 1 then return jsonb_build_object('ok', false, 'reason', 'Write what it says'); end if;
  if exists (select 1 from zt_official_cmds where name = nm and status in ('approved','pending')) then
    return jsonb_build_object('ok', false, 'reason', '/' || nm || ' already exists or is waiting for approval');
  end if;
  st := case when boss then 'approved' else 'pending' end;
  insert into zt_official_cmds (name, kind, template, about, status, made_by, reviewed_by, reviewed_at)
  values (nm, case when p_kind = 'counter' then 'counter' else 'reply' end, left(trim(p_template), 300), left(trim(coalesce(p_about, '')), 120), st, auth.uid(),
          case when boss then auth.uid() end, case when boss then now() end)
  on conflict (name) do update set kind = excluded.kind, template = excluded.template, about = excluded.about, status = excluded.status,
    made_by = excluded.made_by, reviewed_by = excluded.reviewed_by, reviewed_at = excluded.reviewed_at, created_at = now();
  perform zt_audit('official command ' || st, jsonb_build_object('name', nm));
  return jsonb_build_object('ok', true, 'status', st);
end $$;

create or replace function public.zt_ocmd_review(p_id bigint, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare nm text;
begin
  if not zt_is_creator() then raise exception 'Only a creator can approve official commands'; end if;
  if p_status not in ('approved','rejected','retired') then raise exception 'Unknown status'; end if;
  update zt_official_cmds set status = p_status, reviewed_by = auth.uid(), reviewed_at = now() where id = p_id returning name into nm;
  if nm is null then raise exception 'Command not found'; end if;
  perform zt_audit('official command ' || p_status, jsonb_build_object('name', nm));
end $$;

create or replace function public.zt_ocmd_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (zt_is_creator() or zt_has_perm('manage_app')) then raise exception 'not allowed'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'template', o.template, 'about', o.about,
      'status', o.status, 'preset', o.preset, 'uses', o.uses, 'by', p.display_name, 'at', o.created_at)
    order by (o.status = 'pending') desc, o.name)
    from zt_official_cmds o left join zt_profiles p on p.id = o.made_by), '[]');
end $$;

-- room mods switch official commands on or off for their room
create or replace function public.zt_room_cmd_set(p_room uuid, p_cmd bigint, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare nm text;
begin
  if zt_my_rank(p_room) < 2 then raise exception 'Only room mods can change this'; end if;
  select name into nm from zt_official_cmds where id = p_cmd;
  if nm is null then raise exception 'Command not found'; end if;
  if p_on then delete from zt_room_cmd_off where room_id = p_room and cmd_id = p_cmd;
  else insert into zt_room_cmd_off (room_id, cmd_id, by_id) values (p_room, p_cmd, auth.uid()) on conflict do nothing; end if;
  insert into zt_mod_log (room_id, actor_id, action, detail) values (p_room, auth.uid(), case when p_on then 'command on' else 'command off' end, '/' || nm);
end $$;

-- ---------- doors ----------
create table if not exists public.zt_room_doors (
  id bigserial primary key,
  room_id uuid not null references public.zt_rooms(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 30),
  kind text not null check (kind in ('url','room','game')),
  target text not null check (char_length(target) between 1 and 300),
  icon text not null default 'door' check (icon ~ '^[a-z-]{1,20}$'),
  color text not null default '#8b5cf6' check (color ~ '^#[0-9a-fA-F]{6}$'),
  position int not null default 0,
  made_by uuid references public.zt_profiles(id) on delete set null,
  created_at timestamptz not null default now());
create index if not exists zt_room_doors_room on public.zt_room_doors (room_id, position);
alter table public.zt_room_doors enable row level security;
drop policy if exists zt_room_doors_read on public.zt_room_doors;
create policy zt_room_doors_read on public.zt_room_doors for select to authenticated using (public.zt_my_rank(room_id) >= 1);
grant select on public.zt_room_doors to authenticated;

create or replace function public.zt_door_save(p_room uuid, p_id bigint, p_label text, p_kind text, p_target text, p_icon text default 'door', p_color text default '#8b5cf6')
returns bigint language plpgsql security definer set search_path = public as $$
declare t text := trim(coalesce(p_target, '')); rid bigint; me_room text;
begin
  if zt_my_rank(p_room) < 3 then raise exception 'Only the room owner or admins can add doors'; end if;
  if char_length(trim(coalesce(p_label, ''))) not between 1 and 30 then raise exception 'Give the door a name (up to 30 letters)'; end if;
  if p_kind = 'url' then
    if t !~ '^https://[^\s<>"]+\.[^\s<>"]+$' or char_length(t) > 290 then raise exception 'Websites need a full https:// link'; end if;
  elsif p_kind = 'room' then
    t := upper(t);
    select code into me_room from zt_rooms where id = p_room;
    if t !~ '^[A-Z0-9]{6}$' then raise exception 'Room codes are 6 letters or numbers'; end if;
    if t = me_room then raise exception 'That door would lead back to this room'; end if;
    if not exists (select 1 from zt_rooms where code = t) then raise exception 'No room has that code'; end if;
  elsif p_kind = 'game' then
    if t not in ('games','watch','board','polls','timer','workout','sounds','todo') then raise exception 'Pick one of the activities'; end if;
  else raise exception 'Unknown door type'; end if;
  if p_id is null then
    if (select count(*) from zt_room_doors where room_id = p_room) >= 12 then raise exception 'A room can have up to 12 doors'; end if;
    insert into zt_room_doors (room_id, label, kind, target, icon, color, position, made_by)
    values (p_room, trim(p_label), p_kind, t, coalesce(nullif(p_icon, ''), 'door'), coalesce(nullif(p_color, ''), '#8b5cf6'),
            coalesce((select max(position) + 1 from zt_room_doors where room_id = p_room), 0), auth.uid())
    returning id into rid;
  else
    update zt_room_doors set label = trim(p_label), kind = p_kind, target = t, icon = coalesce(nullif(p_icon, ''), 'door'), color = coalesce(nullif(p_color, ''), '#8b5cf6')
    where id = p_id and room_id = p_room returning id into rid;
    if rid is null then raise exception 'Door not found'; end if;
  end if;
  insert into zt_mod_log (room_id, actor_id, action, detail) values (p_room, auth.uid(), case when p_id is null then 'door added' else 'door changed' end, trim(p_label));
  return rid;
end $$;

create or replace function public.zt_door_delete(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare d zt_room_doors;
begin
  select * into d from zt_room_doors where id = p_id;
  if d.id is null then return; end if;
  if zt_my_rank(d.room_id) < 3 then raise exception 'Only the room owner or admins can remove doors'; end if;
  delete from zt_room_doors where id = p_id;
  insert into zt_mod_log (room_id, actor_id, action, detail) values (d.room_id, auth.uid(), 'door removed', d.label);
end $$;

-- ---------- grants ----------
do $$ declare f text; begin
  foreach f in array array['zt_cmd_fill(text,uuid,uuid)','zt_cmd_do(text,uuid,uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['zt_cmd_run(text,uuid,uuid)','zt_cmd_list(uuid)','zt_ocmd_propose(text,text,text,text)','zt_ocmd_review(bigint,text)',
    'zt_ocmd_list()','zt_room_cmd_set(uuid,bigint,boolean)','zt_door_save(uuid,bigint,text,text,text,text,text)','zt_door_delete(bigint)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
