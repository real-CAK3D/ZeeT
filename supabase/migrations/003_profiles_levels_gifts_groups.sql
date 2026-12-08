-- ===== profile extras =====
alter table public.zt_profiles
  add column if not exists avatar_url text,
  add column if not exists header_url text,
  add column if not exists about text not null default '' check (char_length(about) <= 500),
  add column if not exists pronouns text not null default '' check (char_length(pronouns) <= 20),
  add column if not exists gamertags jsonb not null default '{}'::jsonb,
  add column if not exists socials jsonb not null default '[]'::jsonb,
  add column if not exists tags_public boolean not null default false,
  add column if not exists card_style text not null default 'default',
  add column if not exists points integer not null default 0,
  add column if not exists active_streak integer not null default 0,
  add column if not exists best_streak integer not null default 0,
  add column if not exists last_active_day date,
  add column if not exists mins_workout integer not null default 0,
  add column if not exists mins_study integer not null default 0,
  add column if not exists mins_gaming integer not null default 0,
  add column if not exists mins_chill integer not null default 0,
  add column if not exists msgs_sent integer not null default 0,
  add column if not exists gifts_sent integer not null default 0,
  add column if not exists gifts_received integer not null default 0,
  add column if not exists showcase text[] not null default '{}';

-- nobody can write their own xp/points/stats: only these columns are user-editable
revoke insert, update on public.zt_profiles from authenticated, anon;
grant insert (id, handle, display_name, avatar, color, birthday) on public.zt_profiles to authenticated;
grant update (display_name, avatar, color, status_text, playing, birthday, ghost, join_sound, last_seen, listening, game, steam_id,
  show_listening, show_game, avatar_url, header_url, about, pronouns, gamertags, socials, tags_public, card_style, showcase) on public.zt_profiles to authenticated;

-- ===== daily stats (quests) =====
create table if not exists public.zt_daily (
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  day date not null default current_date,
  mins_workout integer not null default 0,
  mins_study integer not null default 0,
  mins_any integer not null default 0,
  chat_xp integer not null default 0,
  gifts integer not null default 0,
  claimed text[] not null default '{}',
  checked_in boolean not null default false,
  primary key (user_id, day)
);
alter table public.zt_daily enable row level security;
create policy zt_daily_read on public.zt_daily for select to authenticated using (user_id = auth.uid());

-- ===== gifts =====
create table if not exists public.zt_gifts (
  id bigint generated always as identity primary key,
  from_id uuid references public.zt_profiles(id) on delete set null,
  to_id uuid not null references public.zt_profiles(id) on delete cascade,
  gift text not null,
  cost integer not null,
  note text not null default '' check (char_length(note) <= 120),
  created_at timestamptz not null default now()
);
create index if not exists zt_gifts_to on public.zt_gifts(to_id, created_at desc);
alter table public.zt_gifts enable row level security;
create policy zt_gifts_read on public.zt_gifts for select to authenticated using (true);

-- ===== groups =====
create table if not exists public.zt_groups (
  id uuid primary key default gen_random_uuid(),
  code text unique not null default upper(substr(md5(gen_random_uuid()::text), 1, 7)),
  name text not null check (char_length(name) between 1 and 40),
  emoji text not null default '👥',
  owner_id uuid not null references public.zt_profiles(id) on delete cascade,
  locked boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.zt_group_members (
  group_id uuid not null references public.zt_groups(id) on delete cascade,
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','admin','member')),
  banned boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
alter table public.zt_rooms add column if not exists group_id uuid references public.zt_groups(id) on delete set null;
alter table public.zt_rooms add column if not exists group_default boolean not null default false;
alter table public.zt_room_members
  add column if not exists hidden boolean not null default false,
  add column if not exists pinned boolean not null default false,
  add column if not exists notify boolean not null default true;

create or replace function public.zt_group_rank(gid uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select zt_role_rank(role) from zt_group_members where group_id = gid and user_id = auth.uid() and not banned), 0) $$;

alter table public.zt_groups enable row level security;
alter table public.zt_group_members enable row level security;
create policy zt_groups_read on public.zt_groups for select to authenticated using (public.zt_group_rank(id) > 0);
create policy zt_groups_upd on public.zt_groups for update to authenticated using (public.zt_group_rank(id) >= 3) with check (public.zt_group_rank(id) >= 3);
create policy zt_groups_del on public.zt_groups for delete to authenticated using (owner_id = auth.uid());
create policy zt_gm_read on public.zt_group_members for select to authenticated using (public.zt_group_rank(group_id) > 0 or user_id = auth.uid());
create policy zt_gm_leave on public.zt_group_members for delete to authenticated using (user_id = auth.uid() and role <> 'owner');

-- members may hide / pin / mute their own room rows
revoke update on public.zt_room_members from authenticated, anon;
grant update (hidden, pinned, notify) on public.zt_room_members to authenticated;
-- a room can only be attached to a group you admin
drop policy if exists zt_rooms_upd on public.zt_rooms;
create policy zt_rooms_upd on public.zt_rooms for update to authenticated using (public.zt_my_rank(id) >= 3)
  with check (public.zt_my_rank(id) >= 3 and (group_id is null or public.zt_group_rank(group_id) >= 3));
create policy zt_members_self on public.zt_room_members for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ===== RPCs =====
create or replace function public.zt_streak_mult(s int) returns numeric language sql immutable as $$
  select case when s >= 30 then 2.0 when s >= 14 then 1.75 when s >= 7 then 1.5 when s >= 3 then 1.2 else 1.0 end $$;
create or replace function public.zt_mode_mult(m text) returns numeric language sql immutable as $$
  select case m when 'workout' then 2.0 when 'study' then 1.5 else 1.0 end $$;

-- daily check-in: keeps the activity streak, pays a bonus once a day
create or replace function public.zt_checkin()
returns jsonb language plpgsql security definer set search_path = public as $$
declare p zt_profiles; s int; bonus int := 0; xpb int := 0;
begin
  select * into p from zt_profiles where id = auth.uid() for update;
  if not found then return null; end if;
  if p.last_active_day = current_date then
    return jsonb_build_object('streak', p.active_streak, 'bonus', 0, 'mult', zt_streak_mult(p.active_streak), 'new', false);
  end if;
  s := case when p.last_active_day = current_date - 1 then p.active_streak + 1 else 1 end;
  bonus := 10 + 5 * least(s, 10);
  xpb := 5;
  if s in (7, 14, 30, 60, 100, 365) then bonus := bonus + s * 10; xpb := xpb + s * 2; end if;
  update zt_profiles set active_streak = s, best_streak = greatest(best_streak, s), last_active_day = current_date,
    points = points + bonus, xp = xp + xpb where id = auth.uid();
  insert into zt_daily(user_id, day, checked_in) values (auth.uid(), current_date, true)
    on conflict (user_id, day) do update set checked_in = true;
  return jsonb_build_object('streak', s, 'bonus', bonus, 'xp', xpb, 'mult', zt_streak_mult(s), 'new', true);
end $$;

-- time in a room: XP + points with mode, streak and with-friends multipliers
drop function if exists public.zt_log_time(uuid, int);
create or replace function public.zt_log_time(p_room uuid, p_seconds int, p_with int default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s int := least(greatest(p_seconds,0), 14400); m text; mins numeric; mult numeric; gained int; st int;
begin
  if zt_my_rank(p_room) = 0 then return null; end if;
  select mode into m from zt_rooms where id = p_room;
  select active_streak into st from zt_profiles where id = auth.uid();
  mins := s / 60.0;
  mult := zt_mode_mult(m) * zt_streak_mult(coalesce(st,0)) * (case when p_with > 0 then 1.25 else 1.0 end);
  gained := floor(mins * mult);
  insert into zt_attendance(room_id, user_id, day, seconds) values (p_room, auth.uid(), current_date, s)
    on conflict (room_id, user_id, day) do update set seconds = zt_attendance.seconds + s;
  update zt_profiles set xp = xp + gained, points = points + gained,
    mins_workout = mins_workout + case when m='workout' then floor(mins) else 0 end,
    mins_study = mins_study + case when m='study' then floor(mins) else 0 end,
    mins_gaming = mins_gaming + case when m='gaming' then floor(mins) else 0 end,
    mins_chill = mins_chill + case when m='chill' then floor(mins) else 0 end
  where id = auth.uid();
  insert into zt_daily(user_id, day, mins_any, mins_workout, mins_study) values (auth.uid(), current_date, floor(mins),
    case when m='workout' then floor(mins) else 0 end, case when m='study' then floor(mins) else 0 end)
  on conflict (user_id, day) do update set mins_any = zt_daily.mins_any + excluded.mins_any,
    mins_workout = zt_daily.mins_workout + excluded.mins_workout, mins_study = zt_daily.mins_study + excluded.mins_study;
  return jsonb_build_object('xp', gained, 'mult', mult);
end $$;

-- chatting: 1 XP per message, max 30 a day
create or replace function public.zt_chat_xp()
returns void language plpgsql security definer set search_path = public as $$
declare d zt_daily;
begin
  insert into zt_daily(user_id, day) values (auth.uid(), current_date) on conflict do nothing;
  select * into d from zt_daily where user_id = auth.uid() and day = current_date for update;
  update zt_profiles set msgs_sent = msgs_sent + 1 where id = auth.uid();
  if d.chat_xp < 30 then
    update zt_daily set chat_xp = chat_xp + 1 where user_id = auth.uid() and day = current_date;
    update zt_profiles set xp = xp + 1 where id = auth.uid();
  end if;
end $$;

-- daily quests
create or replace function public.zt_claim_quest(p_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d zt_daily; ok boolean; reward int;
begin
  select * into d from zt_daily where user_id = auth.uid() and day = current_date for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'Nothing done yet today'); end if;
  if p_id = any(d.claimed) then return jsonb_build_object('ok', false, 'reason', 'Already claimed'); end if;
  case p_id
    when 'workout15' then ok := d.mins_workout >= 15; reward := 60;
    when 'study30' then ok := d.mins_study >= 30; reward := 50;
    when 'hangout20' then ok := d.mins_any >= 20; reward := 25;
    when 'chat10' then ok := d.chat_xp >= 10; reward := 15;
    when 'gift1' then ok := d.gifts >= 1; reward := 10;
    when 'checkin' then ok := d.checked_in; reward := 5;
    else return jsonb_build_object('ok', false, 'reason', 'Unknown quest');
  end case;
  if not ok then return jsonb_build_object('ok', false, 'reason', 'Not done yet'); end if;
  update zt_daily set claimed = claimed || p_id where user_id = auth.uid() and day = current_date;
  update zt_profiles set points = points + reward, xp = xp + reward / 2 where id = auth.uid();
  return jsonb_build_object('ok', true, 'reward', reward);
end $$;

-- gifts: price list lives on the server
create or replace function public.zt_gift_cost(g text) returns int language sql immutable as $$
  select case g when 'heart' then 20 when 'rose' then 10 when 'star' then 40 when 'coffee' then 25 when 'pizza' then 50
    when 'teddy' then 60 when 'fire' then 75 when 'cake' then 80 when 'trophy' then 100 when 'rocket' then 150
    when 'crown' then 250 when 'diamond' then 500 when 'unicorn' then 1000 else null end $$;

create or replace function public.zt_send_gift(p_to uuid, p_gift text, p_note text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare c int := zt_gift_cost(p_gift); bal int;
begin
  if c is null then return jsonb_build_object('ok', false, 'reason', 'Unknown gift'); end if;
  if p_to = auth.uid() then return jsonb_build_object('ok', false, 'reason', 'Gift someone else!'); end if;
  if zt_is_blocked(auth.uid(), p_to) then return jsonb_build_object('ok', false, 'reason', 'Can''t send to this person'); end if;
  if not zt_is_friend(auth.uid(), p_to) and not exists (
    select 1 from zt_room_members a join zt_room_members b on a.room_id = b.room_id
    where a.user_id = auth.uid() and b.user_id = p_to and not a.banned and not b.banned) then
    return jsonb_build_object('ok', false, 'reason', 'You can only gift friends or people in your rooms');
  end if;
  select points into bal from zt_profiles where id = auth.uid() for update;
  if bal < c then return jsonb_build_object('ok', false, 'reason', 'Not enough points'); end if;
  update zt_profiles set points = points - c, gifts_sent = gifts_sent + 1, xp = xp + c / 10 where id = auth.uid();
  update zt_profiles set gifts_received = gifts_received + 1 where id = p_to;
  insert into zt_gifts(from_id, to_id, gift, cost, note) values (auth.uid(), p_to, p_gift, c, left(coalesce(p_note,''), 120));
  insert into zt_daily(user_id, day, gifts) values (auth.uid(), current_date, 1)
    on conflict (user_id, day) do update set gifts = zt_daily.gifts + 1;
  return jsonb_build_object('ok', true, 'balance', bal - c);
end $$;

-- groups
create or replace function public.zt_create_group(p_name text, p_emoji text)
returns public.zt_groups language plpgsql security definer set search_path = public as $$
declare g zt_groups;
begin
  insert into zt_groups(name, emoji, owner_id) values (p_name, coalesce(p_emoji, '👥'), auth.uid()) returning * into g;
  insert into zt_group_members(group_id, user_id, role) values (g.id, auth.uid(), 'owner');
  return g;
end $$;

create or replace function public.zt_join_group(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g zt_groups; m zt_group_members;
begin
  select * into g from zt_groups where code = upper(trim(p_code));
  if not found then return jsonb_build_object('ok', false, 'reason', 'No group with that code'); end if;
  select * into m from zt_group_members where group_id = g.id and user_id = auth.uid();
  if found and m.banned then return jsonb_build_object('ok', false, 'reason', 'You were removed from this group'); end if;
  if found then return jsonb_build_object('ok', true, 'group_id', g.id, 'name', g.name); end if;
  if g.locked then return jsonb_build_object('ok', false, 'reason', 'This group is invite-only right now'); end if;
  insert into zt_group_members(group_id, user_id) values (g.id, auth.uid());
  insert into zt_room_members(room_id, user_id) select id, auth.uid() from zt_rooms where group_id = g.id and group_default
    on conflict do nothing;
  return jsonb_build_object('ok', true, 'group_id', g.id, 'name', g.name);
end $$;

-- add a friend straight into a group
create or replace function public.zt_group_add(p_group uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if zt_group_rank(p_group) < 3 then raise exception 'not allowed'; end if;
  if not zt_is_friend(auth.uid(), p_user) then raise exception 'You can only add friends'; end if;
  insert into zt_group_members(group_id, user_id) values (p_group, p_user) on conflict (group_id, user_id) do update set banned = false;
  insert into zt_room_members(room_id, user_id) select id, p_user from zt_rooms where group_id = p_group and group_default on conflict do nothing;
end $$;

-- choose exactly which of the group's rooms a member can be in
create or replace function public.zt_group_set_access(p_group uuid, p_user uuid, p_rooms uuid[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if zt_group_rank(p_group) < 3 then raise exception 'not allowed'; end if;
  if not exists (select 1 from zt_group_members where group_id = p_group and user_id = p_user) then raise exception 'not in group'; end if;
  insert into zt_room_members(room_id, user_id)
    select r.id, p_user from zt_rooms r where r.group_id = p_group and r.id = any(p_rooms)
    on conflict (room_id, user_id) do update set banned = false, hidden = false;
  delete from zt_room_members rm using zt_rooms r
    where rm.room_id = r.id and r.group_id = p_group and rm.user_id = p_user and not (r.id = any(p_rooms)) and rm.role in ('member','mod');
end $$;

create or replace function public.zt_group_moderate(p_group uuid, p_user uuid, p_action text)
returns void language plpgsql security definer set search_path = public as $$
declare me int := zt_group_rank(p_group); them int;
begin
  select zt_role_rank(role) into them from zt_group_members where group_id = p_group and user_id = p_user;
  if me < 3 or me <= coalesce(them, 0) then raise exception 'not allowed'; end if;
  if p_action = 'kick' or p_action = 'ban' then
    delete from zt_room_members rm using zt_rooms r where rm.room_id = r.id and r.group_id = p_group and rm.user_id = p_user and rm.role <> 'owner';
    if p_action = 'kick' then delete from zt_group_members where group_id = p_group and user_id = p_user;
    else update zt_group_members set banned = true where group_id = p_group and user_id = p_user; end if;
  elsif p_action = 'admin' then
    if me < 4 then raise exception 'only the owner'; end if;
    update zt_group_members set role = 'admin' where group_id = p_group and user_id = p_user;
  elsif p_action = 'member' then
    update zt_group_members set role = 'member' where group_id = p_group and user_id = p_user;
  else raise exception 'unknown action'; end if;
end $$;

-- invite a friend straight into one room (mods and up)
create or replace function public.zt_invite_to_room(p_room uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if zt_my_rank(p_room) < 2 then raise exception 'Only mods can add people directly'; end if;
  if not zt_is_friend(auth.uid(), p_user) then raise exception 'You can only add friends'; end if;
  insert into zt_room_members(room_id, user_id) values (p_room, p_user)
    on conflict (room_id, user_id) do update set hidden = false where not zt_room_members.banned;
end $$;

-- public stats for a profile card
create or replace function public.zt_profile_extra(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'friends', (select count(*) from zt_friends where status='accepted' and (from_id = p_user or to_id = p_user)),
    'mutual', (select count(*) from zt_friends a join zt_friends b on
                (case when a.from_id = auth.uid() then a.to_id else a.from_id end) = (case when b.from_id = p_user then b.to_id else b.from_id end)
               where a.status='accepted' and b.status='accepted' and auth.uid() in (a.from_id, a.to_id) and p_user in (b.from_id, b.to_id)),
    'rooms_shared', (select count(*) from zt_room_members a join zt_room_members b on a.room_id = b.room_id where a.user_id = auth.uid() and b.user_id = p_user),
    'is_friend', zt_is_friend(auth.uid(), p_user)
  ) $$;

revoke execute on function public.zt_checkin, public.zt_log_time(uuid,int,int), public.zt_chat_xp, public.zt_claim_quest, public.zt_send_gift,
  public.zt_create_group, public.zt_join_group, public.zt_group_add, public.zt_group_set_access, public.zt_group_moderate,
  public.zt_invite_to_room, public.zt_profile_extra from anon, public;
grant execute on function public.zt_checkin, public.zt_log_time(uuid,int,int), public.zt_chat_xp, public.zt_claim_quest, public.zt_send_gift,
  public.zt_create_group, public.zt_join_group, public.zt_group_add, public.zt_group_set_access, public.zt_group_moderate,
  public.zt_invite_to_room, public.zt_profile_extra to authenticated;

-- ===== storage for profile photos / headers =====
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('zeet-media', 'zeet-media', true, 3145728, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do nothing;
create policy zt_media_ins on storage.objects for insert to authenticated with check (bucket_id = 'zeet-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy zt_media_upd on storage.objects for update to authenticated using (bucket_id = 'zeet-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy zt_media_del on storage.objects for delete to authenticated using (bucket_id = 'zeet-media' and (storage.foldername(name))[1] = auth.uid()::text);
