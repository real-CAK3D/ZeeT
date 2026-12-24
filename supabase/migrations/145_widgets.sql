-- v0.60: more home screen widgets (Android app 1.4): Chats, My stats, Who's on, Shortcuts.
-- They all use the phone's existing widget key (zt_drop_devices). The phone tells the server which widgets it has,
-- so a new room message only wakes phones that show the Chats widget (at most once every 30 seconds per phone).
alter table public.zt_drop_devices add column if not exists widgets text[] not null default '{drop}';
alter table public.zt_drop_devices add column if not exists chat_wake_at timestamptz;

-- what the widgets show, for one person. Called only by the zt-drop function (service role) after it checked the phone's key.
create or replace function public.zt_widget_data(p_uid uuid, p_today date) returns jsonb
language sql stable security definer set search_path = public as $$
  with me as (select * from zt_profiles where id = p_uid),
  blocked as (
    select blocked_id id from zt_blocks where user_id = p_uid
    union select user_id from zt_blocks where blocked_id = p_uid),
  my_rooms as (
    select r.id, r.name, r.emoji, r.code from zt_room_members m join zt_rooms r on r.id = m.room_id
    where m.user_id = p_uid and not coalesce(m.banned, false) and not coalesce(m.hidden, false) and not r.is_call),
  chat as (
    select x.name, x.text, x.kind, x.created_at, r.name room, r.code
    from zt_room_msgs x join my_rooms r on r.id = x.room_id
    where x.kind in ('text', 'gif', 'sticker') and (x.user_id is null or x.user_id not in (select id from blocked))
    order by x.id desc limit 4),
  gang as (
    select p.display_name, p.status_text, p.game, p.playing,
      (not coalesce(p.ghost, false) and (p.last_seen > now() - interval '5 minutes' or p.presence_at > now() - interval '3 minutes')) online
    from zt_friends f join zt_profiles p on p.id = case when f.from_id = p_uid then f.to_id else f.from_id end
    where f.status = 'accepted' and (f.from_id = p_uid or f.to_id = p_uid)
      and p.id not in (select id from blocked) and p.banned_at is null)
  select jsonb_build_object(
    'chat', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'room', room, 'code', code, 'at', created_at,
        'text', case kind when 'gif' then 'sent a GIF' when 'sticker' then 'sent a sticker' else left(text, 140) end)) from chat), '[]'::jsonb),
    'stats', (select jsonb_build_object('name', display_name, 'level', floor(sqrt(greatest(xp, 0) / 10.0))::int + 1, 'xp', xp,
        'aura', points, 'zp', coalesce(zp, 0), 'zc', round(coalesce(zc, 0), 2), 'streak', coalesce(active_streak, 0),
        'daily', reward_day is distinct from p_today) from me),
    'gang', jsonb_build_object(
      'total', (select count(*) from gang),
      'online', coalesce((select jsonb_agg(jsonb_build_object('name', display_name,
          'doing', coalesce(nullif(game->>'name', ''), nullif(playing, ''), nullif(status_text, ''), 'Online')))
        from (select * from gang where online limit 6) g), '[]'::jsonb)));
$$;
revoke all on function public.zt_widget_data(uuid, date) from public, anon, authenticated;

-- a new room message: wake the Chats widget on room members' phones (not the sender's), 30 s apart per phone
create or replace function public.zt_widget_chat_wake() returns trigger language plpgsql security definer set search_path = public as $$
declare uids uuid[];
begin
  if new.kind not in ('text', 'gif', 'sticker') then return new; end if;
  if (select is_call from zt_rooms where id = new.room_id) then return new; end if;
  with d as (
    update zt_drop_devices dv set chat_wake_at = now()
    where 'chat' = any(dv.widgets) and dv.fcm is not null and (dv.chat_wake_at is null or dv.chat_wake_at < now() - interval '30 seconds')
      and dv.user_id <> coalesce(new.user_id, '00000000-0000-0000-0000-000000000000'::uuid)
      and dv.user_id in (select user_id from zt_room_members where room_id = new.room_id and not coalesce(banned, false))
    returning dv.user_id)
  select array_agg(distinct user_id) into uids from d;
  if uids is not null then
    perform net.http_post(
      url := 'https://rmshsswlodfvdffnlqdy.supabase.co/functions/v1/zt-drop',
      body := jsonb_build_object('wake_chat', to_jsonb(uids)),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-secret', (select hook_secret from zt_push_keys where id = 1)),
      timeout_milliseconds := 8000);
  end if;
  return new;
end $$;
revoke all on function public.zt_widget_chat_wake() from public, anon, authenticated;
drop trigger if exists zt_widget_chat_wake on public.zt_room_msgs;
create trigger zt_widget_chat_wake after insert on public.zt_room_msgs for each row execute function public.zt_widget_chat_wake();
