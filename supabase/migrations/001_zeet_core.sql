-- ZeeT core schema (lives in TheGarden project, every object prefixed zt_)
-- Messages (DMs + room chat) are stored on devices; the server only holds
-- undelivered DMs in zt_mailbox until the recipient pulls them.

create table if not exists public.zt_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  handle text unique not null check (handle ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null default 'Friend' check (char_length(display_name) between 1 and 32),
  avatar text not null default '😎',
  color text not null default '#7c5cff',
  status_text text not null default '' check (char_length(status_text) <= 80),
  playing text not null default '' check (char_length(playing) <= 60),
  friend_code text unique not null default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  birthday date,
  xp integer not null default 0,
  ghost boolean not null default false,
  join_sound text not null default 'pop',
  last_seen timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.zt_friends (
  from_id uuid not null references public.zt_profiles(id) on delete cascade,
  to_id uuid not null references public.zt_profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted')),
  created_at timestamptz not null default now(),
  primary key (from_id, to_id),
  check (from_id <> to_id)
);

create table if not exists public.zt_blocks (
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  blocked_id uuid not null references public.zt_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, blocked_id)
);

create table if not exists public.zt_reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references public.zt_profiles(id) on delete cascade,
  target_id uuid references public.zt_profiles(id) on delete set null,
  room_id uuid,
  reason text not null check (char_length(reason) <= 500),
  created_at timestamptz not null default now()
);

create table if not exists public.zt_rooms (
  id uuid primary key default gen_random_uuid(),
  code text unique not null default upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  name text not null check (char_length(name) between 1 and 40),
  emoji text not null default '💬',
  mode text not null default 'chill' check (mode in ('chill','study','workout','gaming')),
  theme text not null default 'auto',
  owner_id uuid not null references public.zt_profiles(id) on delete cascade,
  locked boolean not null default false,
  dropin boolean not null default true,
  join_deadline timestamptz,
  invite_expires_at timestamptz,
  invite_max_uses integer,
  invite_uses integer not null default 0,
  rules text not null default '' check (char_length(rules) <= 600),
  created_at timestamptz not null default now()
);

create table if not exists public.zt_room_members (
  room_id uuid not null references public.zt_rooms(id) on delete cascade,
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','admin','mod','member')),
  banned boolean not null default false,
  muted_until timestamptz,
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create table if not exists public.zt_knocks (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.zt_rooms(id) on delete cascade,
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved','denied')),
  created_at timestamptz not null default now(),
  unique (room_id, user_id)
);

create table if not exists public.zt_mod_log (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.zt_rooms(id) on delete cascade,
  actor_id uuid references public.zt_profiles(id) on delete set null,
  target_id uuid references public.zt_profiles(id) on delete set null,
  action text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.zt_board_posts (
  id bigint generated always as identity primary key,
  author_id uuid not null references public.zt_profiles(id) on delete cascade,
  room_id uuid references public.zt_rooms(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  poll jsonb,
  pinned boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.zt_board_reactions (
  post_id bigint not null references public.zt_board_posts(id) on delete cascade,
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) <= 8),
  primary key (post_id, user_id, emoji)
);

create table if not exists public.zt_poll_votes (
  post_id bigint not null references public.zt_board_posts(id) on delete cascade,
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  choice integer not null check (choice between 0 and 9),
  primary key (post_id, user_id)
);

create table if not exists public.zt_events (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.zt_rooms(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  starts_at timestamptz not null,
  created_by uuid not null references public.zt_profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.zt_rsvps (
  event_id bigint not null references public.zt_events(id) on delete cascade,
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  answer text not null check (answer in ('yes','maybe','no')),
  primary key (event_id, user_id)
);

create table if not exists public.zt_attendance (
  room_id uuid not null references public.zt_rooms(id) on delete cascade,
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  day date not null default current_date,
  seconds integer not null default 0,
  primary key (room_id, user_id, day)
);

create table if not exists public.zt_mailbox (
  id bigint generated always as identity primary key,
  to_id uuid not null references public.zt_profiles(id) on delete cascade,
  from_id uuid not null references public.zt_profiles(id) on delete cascade,
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists zt_mailbox_to on public.zt_mailbox(to_id);
create index if not exists zt_members_user on public.zt_room_members(user_id);
create index if not exists zt_board_room on public.zt_board_posts(room_id, created_at desc);

-- ---------- helpers ----------
create or replace function public.zt_role_rank(r text) returns int language sql immutable as $$
  select case r when 'owner' then 4 when 'admin' then 3 when 'mod' then 2 when 'member' then 1 else 0 end $$;

create or replace function public.zt_my_rank(rid uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select zt_role_rank(role) from zt_room_members
     where room_id = rid and user_id = auth.uid() and not banned), 0) $$;

create or replace function public.zt_is_friend(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from zt_friends where status='accepted' and
    ((from_id=a and to_id=b) or (from_id=b and to_id=a))) $$;

create or replace function public.zt_is_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from zt_blocks where (user_id=a and blocked_id=b) or (user_id=b and blocked_id=a)) $$;

-- ---------- RLS ----------
alter table public.zt_profiles enable row level security;
alter table public.zt_friends enable row level security;
alter table public.zt_blocks enable row level security;
alter table public.zt_reports enable row level security;
alter table public.zt_rooms enable row level security;
alter table public.zt_room_members enable row level security;
alter table public.zt_knocks enable row level security;
alter table public.zt_mod_log enable row level security;
alter table public.zt_board_posts enable row level security;
alter table public.zt_board_reactions enable row level security;
alter table public.zt_poll_votes enable row level security;
alter table public.zt_events enable row level security;
alter table public.zt_rsvps enable row level security;
alter table public.zt_attendance enable row level security;
alter table public.zt_mailbox enable row level security;

-- profiles: any signed-in ZeeT user can see profiles (needed to add friends by code); edit own
create policy zt_profiles_read on public.zt_profiles for select to authenticated using (true);
create policy zt_profiles_ins on public.zt_profiles for insert to authenticated with check (id = auth.uid());
create policy zt_profiles_upd on public.zt_profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- friends
create policy zt_friends_read on public.zt_friends for select to authenticated using (auth.uid() in (from_id, to_id));
create policy zt_friends_ins on public.zt_friends for insert to authenticated
  with check (from_id = auth.uid() and status = 'pending' and not public.zt_is_blocked(from_id, to_id));
create policy zt_friends_upd on public.zt_friends for update to authenticated using (to_id = auth.uid()) with check (to_id = auth.uid());
create policy zt_friends_del on public.zt_friends for delete to authenticated using (auth.uid() in (from_id, to_id));

-- blocks / reports
create policy zt_blocks_all on public.zt_blocks for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy zt_reports_ins on public.zt_reports for insert to authenticated with check (reporter_id = auth.uid());

-- rooms: visible to members; created by owner; settings changed by admin+
create policy zt_rooms_read on public.zt_rooms for select to authenticated using (public.zt_my_rank(id) > 0 or owner_id = auth.uid());
create policy zt_rooms_ins on public.zt_rooms for insert to authenticated with check (owner_id = auth.uid());
create policy zt_rooms_upd on public.zt_rooms for update to authenticated using (public.zt_my_rank(id) >= 3) with check (public.zt_my_rank(id) >= 3);
create policy zt_rooms_del on public.zt_rooms for delete to authenticated using (owner_id = auth.uid());

-- members: members see each other; changes go through RPCs
create policy zt_members_read on public.zt_room_members for select to authenticated using (public.zt_my_rank(room_id) > 0 or user_id = auth.uid());
create policy zt_members_leave on public.zt_room_members for delete to authenticated using (user_id = auth.uid() and role <> 'owner');

-- knocks: knocker sees own; mods see room knocks
create policy zt_knocks_read on public.zt_knocks for select to authenticated using (user_id = auth.uid() or public.zt_my_rank(room_id) >= 2);

create policy zt_modlog_read on public.zt_mod_log for select to authenticated using (public.zt_my_rank(room_id) >= 2);

-- board: room_id null = public board for everyone; else room members
create policy zt_board_read on public.zt_board_posts for select to authenticated
  using (room_id is null or public.zt_my_rank(room_id) > 0);
create policy zt_board_ins on public.zt_board_posts for insert to authenticated
  with check (author_id = auth.uid() and (room_id is null or public.zt_my_rank(room_id) > 0));
create policy zt_board_del on public.zt_board_posts for delete to authenticated
  using (author_id = auth.uid() or (room_id is not null and public.zt_my_rank(room_id) >= 2));
create policy zt_board_upd on public.zt_board_posts for update to authenticated
  using (room_id is not null and public.zt_my_rank(room_id) >= 2);

create policy zt_breact_read on public.zt_board_reactions for select to authenticated using (true);
create policy zt_breact_ins on public.zt_board_reactions for insert to authenticated with check (user_id = auth.uid());
create policy zt_breact_del on public.zt_board_reactions for delete to authenticated using (user_id = auth.uid());

create policy zt_votes_read on public.zt_poll_votes for select to authenticated using (true);
create policy zt_votes_ins on public.zt_poll_votes for insert to authenticated with check (user_id = auth.uid());
create policy zt_votes_upd on public.zt_poll_votes for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy zt_votes_del on public.zt_poll_votes for delete to authenticated using (user_id = auth.uid());

-- events
create policy zt_events_read on public.zt_events for select to authenticated using (public.zt_my_rank(room_id) > 0);
create policy zt_events_ins on public.zt_events for insert to authenticated with check (created_by = auth.uid() and public.zt_my_rank(room_id) > 0);
create policy zt_events_del on public.zt_events for delete to authenticated using (created_by = auth.uid() or public.zt_my_rank(room_id) >= 2);
create policy zt_rsvps_read on public.zt_rsvps for select to authenticated using (true);
create policy zt_rsvps_all on public.zt_rsvps for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- attendance: members of a room see the room's attendance (streak board)
create policy zt_att_read on public.zt_attendance for select to authenticated using (user_id = auth.uid() or public.zt_my_rank(room_id) > 0);

-- mailbox: recipient reads + deletes; sender inserts if friends and not blocked
create policy zt_mail_read on public.zt_mailbox for select to authenticated using (to_id = auth.uid());
create policy zt_mail_del on public.zt_mailbox for delete to authenticated using (to_id = auth.uid());
create policy zt_mail_ins on public.zt_mailbox for insert to authenticated
  with check (from_id = auth.uid() and public.zt_is_friend(from_id, to_id) and not public.zt_is_blocked(from_id, to_id));

-- ---------- RPCs ----------
-- create a room and become owner
create or replace function public.zt_create_room(p_name text, p_emoji text, p_mode text, p_dropin boolean default true)
returns public.zt_rooms language plpgsql security definer set search_path = public as $$
declare r zt_rooms;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into zt_rooms(name, emoji, mode, owner_id, dropin) values (p_name, coalesce(p_emoji,'💬'), coalesce(p_mode,'chill'), auth.uid(), coalesce(p_dropin,true)) returning * into r;
  insert into zt_room_members(room_id, user_id, role) values (r.id, auth.uid(), 'owner');
  return r;
end $$;

-- join with a code: returns {status: joined|knocking|denied, room_id, reason}
create or replace function public.zt_join_room(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r zt_rooms; m zt_room_members; k zt_knocks;
begin
  if auth.uid() is null then return jsonb_build_object('status','denied','reason','Sign in first'); end if;
  select * into r from zt_rooms where code = upper(trim(p_code));
  if not found then return jsonb_build_object('status','denied','reason','No room with that code'); end if;
  select * into m from zt_room_members where room_id = r.id and user_id = auth.uid();
  if found then
    if m.banned then return jsonb_build_object('status','denied','reason','You were removed from this room'); end if;
    if r.join_deadline is not null and now() > r.join_deadline and m.role = 'member' then
      return jsonb_build_object('status','denied','reason','The join deadline has passed','room_id', r.id);
    end if;
    return jsonb_build_object('status','joined','room_id', r.id);
  end if;
  if r.join_deadline is not null and now() > r.join_deadline then
    return jsonb_build_object('status','denied','reason','The join deadline has passed'); end if;
  if r.invite_expires_at is not null and now() > r.invite_expires_at then
    return jsonb_build_object('status','denied','reason','This invite has expired'); end if;
  if r.invite_max_uses is not null and r.invite_uses >= r.invite_max_uses then
    return jsonb_build_object('status','denied','reason','This invite has been used up'); end if;
  if r.locked then
    insert into zt_knocks(room_id, user_id, status) values (r.id, auth.uid(), 'pending')
      on conflict (room_id, user_id) do update set status = case when zt_knocks.status='denied' and zt_knocks.created_at > now() - interval '2 minutes' then 'denied' else 'pending' end, created_at = case when zt_knocks.status='denied' and zt_knocks.created_at > now() - interval '2 minutes' then zt_knocks.created_at else now() end
      returning * into k;
    if k.status = 'denied' then return jsonb_build_object('status','denied','reason','Your request was declined, try again in a bit'); end if;
    return jsonb_build_object('status','knocking','room_id', r.id, 'room_name', r.name);
  end if;
  insert into zt_room_members(room_id, user_id, role) values (r.id, auth.uid(), 'member');
  update zt_rooms set invite_uses = invite_uses + 1 where id = r.id;
  return jsonb_build_object('status','joined','room_id', r.id);
end $$;

create or replace function public.zt_answer_knock(p_knock bigint, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare k zt_knocks;
begin
  select * into k from zt_knocks where id = p_knock;
  if not found or zt_my_rank(k.room_id) < 2 then raise exception 'not allowed'; end if;
  update zt_knocks set status = case when p_approve then 'approved' else 'denied' end where id = p_knock;
  if p_approve then
    insert into zt_room_members(room_id, user_id, role) values (k.room_id, k.user_id, 'member') on conflict do nothing;
    update zt_rooms set invite_uses = invite_uses + 1 where id = k.room_id;
  end if;
  insert into zt_mod_log(room_id, actor_id, target_id, action) values (k.room_id, auth.uid(), k.user_id, case when p_approve then 'let in' else 'declined knock' end);
end $$;

-- moderation: kick | ban | unban | mute(minutes) | role(new_role)
create or replace function public.zt_moderate(p_room uuid, p_target uuid, p_action text, p_arg text default null)
returns void language plpgsql security definer set search_path = public as $$
declare me int := zt_my_rank(p_room); them int; tr text;
begin
  select role into tr from zt_room_members where room_id = p_room and user_id = p_target;
  them := zt_role_rank(tr);
  if me < 2 or (me <= them and p_action <> 'role') then raise exception 'not allowed'; end if;
  if p_action = 'kick' then delete from zt_room_members where room_id = p_room and user_id = p_target;
  elsif p_action = 'ban' then update zt_room_members set banned = true where room_id = p_room and user_id = p_target;
  elsif p_action = 'unban' then update zt_room_members set banned = false where room_id = p_room and user_id = p_target;
  elsif p_action = 'mute' then update zt_room_members set muted_until = now() + make_interval(mins => coalesce(p_arg,'5')::int) where room_id = p_room and user_id = p_target;
  elsif p_action = 'unmute' then update zt_room_members set muted_until = null where room_id = p_room and user_id = p_target;
  elsif p_action = 'role' then
    if p_arg not in ('admin','mod','member') then raise exception 'bad role'; end if;
    if me < 3 or them >= me or zt_role_rank(p_arg) >= me then raise exception 'not allowed'; end if;
    update zt_room_members set role = p_arg where room_id = p_room and user_id = p_target;
  else raise exception 'unknown action'; end if;
  insert into zt_mod_log(room_id, actor_id, target_id, action, detail) values (p_room, auth.uid(), p_target, p_action, coalesce(p_arg,''));
end $$;

-- attendance + XP (1 xp per minute, capped per call at 4h)
create or replace function public.zt_log_time(p_room uuid, p_seconds int)
returns void language plpgsql security definer set search_path = public as $$
declare s int := least(greatest(p_seconds,0), 14400);
begin
  if zt_my_rank(p_room) = 0 then return; end if;
  insert into zt_attendance(room_id, user_id, day, seconds) values (p_room, auth.uid(), current_date, s)
    on conflict (room_id, user_id, day) do update set seconds = zt_attendance.seconds + s;
  update zt_profiles set xp = xp + s / 60 where id = auth.uid();
end $$;

-- friend by code
create or replace function public.zt_add_friend(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t zt_profiles; existing zt_friends;
begin
  select * into t from zt_profiles where friend_code = upper(trim(p_code)) or handle = lower(trim(p_code));
  if not found then return jsonb_build_object('ok', false, 'reason', 'Nobody with that code'); end if;
  if t.id = auth.uid() then return jsonb_build_object('ok', false, 'reason', 'That''s you!'); end if;
  if zt_is_blocked(auth.uid(), t.id) then return jsonb_build_object('ok', false, 'reason', 'Can''t add this person'); end if;
  select * into existing from zt_friends where from_id = t.id and to_id = auth.uid();
  if found then
    update zt_friends set status = 'accepted' where from_id = t.id and to_id = auth.uid();
    return jsonb_build_object('ok', true, 'status', 'accepted', 'name', t.display_name);
  end if;
  insert into zt_friends(from_id, to_id) values (auth.uid(), t.id) on conflict do nothing;
  return jsonb_build_object('ok', true, 'status', 'pending', 'name', t.display_name);
end $$;

-- ---------- Realtime authorization for private zt channels ----------
-- topics: zt-room-<room uuid>  (members only)   zt-user-<uuid> (anyone signed in may send; only owner listens)
create or replace function public.zt_topic_rank(t text) returns int
language plpgsql stable security definer set search_path = public as $$
begin
  if t not like 'zt-room-%' then return 0; end if;
  return zt_my_rank(substr(t, 9)::uuid);
exception when others then return 0;
end $$;

create policy zt_rt_read on realtime.messages for select to authenticated using (
  public.zt_topic_rank(realtime.topic()) > 0
  or realtime.topic() = 'zt-user-' || auth.uid()::text
  or realtime.topic() = 'zt-lobby'
);
create policy zt_rt_write on realtime.messages for insert to authenticated with check (
  public.zt_topic_rank(realtime.topic()) > 0
  or realtime.topic() like 'zt-user-%'
  or realtime.topic() = 'zt-lobby'
);

grant execute on function public.zt_create_room, public.zt_join_room, public.zt_answer_knock, public.zt_moderate, public.zt_log_time, public.zt_add_friend to authenticated;
