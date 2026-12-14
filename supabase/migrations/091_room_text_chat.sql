-- Rooms get a text chat like a Discord channel: messages are saved in the room (30 days, newest 500),
-- readable by its members, and sent through zt_room_say so mutes, bans, timeouts and slow-down always apply.
-- Call chat in a room is the same conversation (the call sends through zt_room_say with the same message id).
create table if not exists public.zt_room_msgs (
  id bigserial primary key,
  room_id uuid not null references public.zt_rooms(id) on delete cascade,
  client_id text not null check (char_length(client_id) between 1 and 80),
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  name text not null default '',
  avatar text not null default '',
  bubble text not null default '',
  kind text not null default 'text' check (kind in ('text', 'gif', 'sticker', 'game')),
  text text not null default '' check (char_length(text) <= 2000),
  data text check (data is null or char_length(data) <= 600),
  game jsonb check (game is null or length(game::text) <= 3000),
  created_at timestamptz not null default now(),
  unique (room_id, client_id));
create index if not exists zt_room_msgs_room on public.zt_room_msgs (room_id, id desc);
alter table public.zt_room_msgs enable row level security;
drop policy if exists zt_room_msgs_read on public.zt_room_msgs;
create policy zt_room_msgs_read on public.zt_room_msgs for select to authenticated
  using (zt_my_rank(room_id) > 0 and not zt_is_blocked(auth.uid(), user_id));
alter table public.zt_room_msgs replica identity full;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'zt_room_msgs') then
    alter publication supabase_realtime add table public.zt_room_msgs;
  end if;
end $$;

create or replace function public.zt_room_say(p_room uuid, p_client text, p_kind text, p_text text, p_data text default null, p_game jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t text := left(trim(coalesce(p_text, '')), 2000); k text := coalesce(p_kind, 'text'); me zt_profiles; rn text; mu timestamptz;
begin
  if auth.uid() is null or zt_my_rank(p_room) <= 0 then return jsonb_build_object('ok', false, 'reason', 'You’re not in this room'); end if;
  if zt_restriction(auth.uid()) is not null then return jsonb_build_object('ok', false, 'reason', 'You can’t send messages right now'); end if;
  select muted_until into mu from zt_room_members where room_id = p_room and user_id = auth.uid();
  if mu is not null and mu > now() then return jsonb_build_object('ok', false, 'reason', 'You’re muted in this room for now'); end if;
  if k not in ('text', 'gif', 'sticker', 'game') then return jsonb_build_object('ok', false, 'reason', 'Can’t send that here'); end if;
  if k = 'gif' and not coalesce(p_data ~ '^https://([a-z0-9-]+\.)*klipy\.(com|co)/' and length(p_data) <= 600, false) then return jsonb_build_object('ok', false, 'reason', 'Bad GIF'); end if;
  if k = 'sticker' and not coalesce(p_data ~ '^zeet:(bot|vibe|word)/[a-z0-9]{1,12}$', false) then return jsonb_build_object('ok', false, 'reason', 'Bad sticker'); end if;
  if k in ('text', 'game') and t = '' then return jsonb_build_object('ok', false, 'reason', 'Say something first'); end if;
  if (select count(*) from zt_room_msgs where user_id = auth.uid() and created_at > now() - interval '10 seconds') >= 6 then
    return jsonb_build_object('ok', false, 'reason', 'Slow down a little'); end if;
  select * into me from zt_profiles where id = auth.uid();
  select name into rn from zt_rooms where id = p_room;
  insert into zt_room_msgs (room_id, client_id, user_id, name, avatar, bubble, kind, text, data, game)
  values (p_room, left(p_client, 80), auth.uid(), coalesce(me.display_name, ''), coalesce(me.avatar, ''), coalesce(me.flair ->> 'bubble', ''), k, t,
          case when k in ('gif', 'sticker') then p_data end, case when k = 'game' then p_game end)
  on conflict (room_id, client_id) do nothing;
  if not found then return jsonb_build_object('ok', true); end if;
  insert into zt_chat_log (channel, place_id, place_name, from_id, from_name, kind, body)
  values ('room', p_room::text, 'Room ' || coalesce(rn, '?'), auth.uid(), zt_my_label(), case when k = 'game' then 'text' else k end, zt_log_body(k, t));
  delete from zt_room_msgs where room_id = p_room and (created_at < now() - interval '30 days'
    or id in (select id from zt_room_msgs where room_id = p_room order by id desc offset 500));
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.zt_room_say(uuid, text, text, text, text, jsonb) from public, anon;
grant execute on function public.zt_room_say(uuid, text, text, text, text, jsonb) to authenticated;
