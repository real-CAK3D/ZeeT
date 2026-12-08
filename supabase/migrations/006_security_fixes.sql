-- 006: security fixes from the full-app review.

-- 1. Call time is credited at most once per real minute: the server keeps the last log time,
--    each log covers at most ~5.5 minutes (the client logs every 5), and a day caps at 12 hours.
alter table public.zt_profiles add column if not exists last_log_at timestamptz;
revoke update (last_log_at) on public.zt_profiles from authenticated, anon;

create or replace function public.zt_log_time(p_room uuid, p_seconds int, p_with int default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s int; m text; mins numeric; mult numeric; gained int; st int; last timestamptz; today int;
begin
  if zt_my_rank(p_room) = 0 then return null; end if;
  select active_streak, last_log_at into st, last from zt_profiles where id = auth.uid() for update;
  s := least(greatest(coalesce(p_seconds, 0), 0), 330);
  if last is not null then s := least(s, greatest(0, floor(extract(epoch from now() - last))::int + 5)); end if;
  select coalesce(mins_any, 0) into today from zt_daily where user_id = auth.uid() and day = current_date;
  if coalesce(today, 0) >= 720 then s := 0; end if;
  update zt_profiles set last_log_at = now() where id = auth.uid();
  if s < 20 then return jsonb_build_object('xp', 0, 'points', 0, 'mult', 1); end if;
  select mode into m from zt_rooms where id = p_room;
  mins := s / 60.0;
  mult := zt_mode_mult(m) * zt_streak_mult(coalesce(st,0)) * (case when p_with > 0 then 1.25 else 1.0 end);
  gained := floor(mins * mult);
  insert into zt_attendance(room_id, user_id, day, seconds) values (p_room, auth.uid(), current_date, s)
    on conflict (room_id, user_id, day) do update set seconds = zt_attendance.seconds + s;
  update zt_profiles set xp = xp + gained, points = points + gained * 10, points_earned = points_earned + gained * 10,
    mins_workout = mins_workout + case when m='workout' then floor(mins) else 0 end,
    mins_study = mins_study + case when m='study' then floor(mins) else 0 end,
    mins_gaming = mins_gaming + case when m='gaming' then floor(mins) else 0 end,
    mins_chill = mins_chill + case when m='chill' then floor(mins) else 0 end
  where id = auth.uid();
  insert into zt_daily(user_id, day, mins_any, mins_workout, mins_study) values (auth.uid(), current_date, floor(mins),
    case when m='workout' then floor(mins) else 0 end, case when m='study' then floor(mins) else 0 end)
  on conflict (user_id, day) do update set mins_any = zt_daily.mins_any + excluded.mins_any,
    mins_workout = zt_daily.mins_workout + excluded.mins_workout, mins_study = zt_daily.mins_study + excluded.mins_study;
  return jsonb_build_object('xp', gained, 'points', gained * 10, 'mult', mult);
end $$;

-- 2. Friend requests: the recipient may only flip status to accepted (no rewriting who sent it).
revoke update on public.zt_friends from authenticated, anon;
grant update (status) on public.zt_friends to authenticated;
drop policy if exists zt_friends_upd on public.zt_friends;
create policy zt_friends_upd on public.zt_friends for update to authenticated
  using (to_id = auth.uid())
  with check (to_id = auth.uid() and status = 'accepted' and not public.zt_is_blocked(from_id, to_id));

-- 3. Banned members can't delete their row to wipe the ban and rejoin.
drop policy if exists zt_members_leave on public.zt_room_members;
create policy zt_members_leave on public.zt_room_members for delete to authenticated
  using (user_id = auth.uid() and role <> 'owner' and not coalesce(banned, false));
drop policy if exists zt_gm_leave on public.zt_group_members;
create policy zt_gm_leave on public.zt_group_members for delete to authenticated
  using (user_id = auth.uid() and role <> 'owner' and not coalesce(banned, false));

-- 4. Live pings (nudges, rings, gifts, invites) only to people you have a connection with.
create or replace function public.zt_can_ping(p_topic text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare target uuid; me uuid := auth.uid();
begin
  begin
    target := substring(p_topic from 9)::uuid;
  exception when others then return false;
  end;
  if target = me then return true; end if;
  if zt_is_blocked(me, target) then return false; end if;
  return exists(select 1 from zt_friends where (from_id = me and to_id = target) or (from_id = target and to_id = me))
    or exists(select 1 from zt_room_members a join zt_room_members b on a.room_id = b.room_id
              where a.user_id = me and b.user_id = target)
    or exists(select 1 from zt_group_members a join zt_group_members b on a.group_id = b.group_id
              where a.user_id = me and b.user_id = target);
end $$;

drop policy if exists zt_rt_write on realtime.messages;
create policy zt_rt_write on realtime.messages for insert to authenticated with check (
  public.zt_topic_rank(realtime.topic()) > 0
  or (realtime.topic() like 'zt-user-%' and public.zt_can_ping(realtime.topic()))
  or realtime.topic() = 'zt-lobby'
);

-- 5. Board: no self-pinning; mods may only toggle the pin.
drop policy if exists zt_board_ins on public.zt_board_posts;
create policy zt_board_ins on public.zt_board_posts for insert to authenticated
  with check (author_id = auth.uid() and not coalesce(pinned, false) and (room_id is null or public.zt_my_rank(room_id) > 0));
revoke update on public.zt_board_posts from authenticated, anon;
grant update (pinned) on public.zt_board_posts to authenticated;

-- 6. Rooms made outside zt_create_room can't attach themselves to someone else's group.
drop policy if exists zt_rooms_ins on public.zt_rooms;
create policy zt_rooms_ins on public.zt_rooms for insert to authenticated with check (owner_id = auth.uid() and group_id is null);

-- 7. Linter: pin search_path on the small helpers.
alter function public.zt_role_rank(text) set search_path = public;
alter function public.zt_streak_mult(int) set search_path = public;
alter function public.zt_mode_mult(text) set search_path = public;
alter function public.zt_gift_cost(text) set search_path = public;
