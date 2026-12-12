-- v0.27: visit your gang's Bot Rooms (with room chat), invite your gang over, the command board,
-- the game console room item, and cards signed by your own bot.

-- ---------- the game console (free starter thing: it sits on the coffee table) ----------
insert into public.zt_room_items (type, name, price, sort) values ('game_console', 'Game console', 0, 11)
on conflict (type) do update set name = excluded.name, price = excluded.price;

-- ---------- who may come into someone's Bot Room: the owner and their gang (not blocked) ----------
create or replace function public.zt_botroom_can(p_owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and exists (select 1 from zt_bot_home h where h.owner_id = p_owner and h.bought_at is not null)
     and (p_owner = auth.uid() or (zt_is_friend(auth.uid(), p_owner) and not zt_is_blocked(p_owner, auth.uid()) and not zt_is_blocked(auth.uid(), p_owner)))
$$;

/** realtime topic zt-botroom-<owner uuid> (presence only: who's in the room) */
create or replace function public.zt_botroom_topic_ok(t text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if t not like 'zt-botroom-%' then return false; end if;
  return zt_botroom_can(substr(t, 12)::uuid);
exception when others then return false;
end $$;

alter policy zt_rt_read on realtime.messages using (
  (realtime.topic() = ('zt-user-'::text || (( select auth.uid() as uid))::text))
  or ((coalesce(zt_restriction(( select auth.uid() as uid)), ''::text) <> 'ban'::text)
      and ((zt_topic_rank(realtime.topic()) > 0) or (zt_ctl_rank(realtime.topic()) > 0) or (realtime.topic() = 'zt-lobby'::text) or zt_botroom_topic_ok(realtime.topic()))));

alter policy zt_rt_write on realtime.messages with check (
  (((zt_topic_rank(realtime.topic()) > 0) and (coalesce(zt_restriction(( select auth.uid() as uid)), ''::text) <> all (array['ban'::text, 'timeout'::text])))
   or ((realtime.topic() ~~ 'zt-user-%'::text) and zt_can_ping(realtime.topic()))
   or ((realtime.topic() = 'zt-lobby'::text) and (coalesce(zt_restriction(( select auth.uid() as uid)), ''::text) <> 'ban'::text))
   or (zt_botroom_topic_ok(realtime.topic()) and realtime.messages.extension = 'presence'
       and (coalesce(zt_restriction(( select auth.uid() as uid)), ''::text) <> all (array['ban'::text, 'timeout'::text])))));

/** your gang members who have a Bot Room you can visit */
create or replace function public.zt_gang_rooms() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name, 'handle', p.handle, 'avatar', p.avatar, 'avatar_url', p.avatar_url, 'color', p.color,
           'bot', coalesce(nullif(b.name, ''), p.display_name || '''s Bot')) order by p.display_name), '[]')
  from zt_profiles p join zt_bot_home h on h.owner_id = p.id and h.bought_at is not null
  left join zt_bots b on b.owner_id = p.id
  where p.id <> auth.uid() and zt_is_friend(auth.uid(), p.id)
    and not zt_is_blocked(p.id, auth.uid()) and not zt_is_blocked(auth.uid(), p.id)
$$;

/** someone's Bot Room, to visit */
create or replace function public.zt_bot_room_visit(p_owner uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not zt_botroom_can(p_owner) then jsonb_build_object('ok', false, 'reason', 'You can only visit your gang''s Bot Rooms')
  else (select jsonb_build_object('ok', true, 'id', p.id, 'name', p.display_name, 'color', p.color, 'bought_at', h.bought_at, 'layout', coalesce(h.layout, '{}'::jsonb),
          'bot', jsonb_build_object('name', coalesce(nullif(b.name, ''), p.display_name || '''s Bot'), 'face', coalesce(b.face, 'bot'), 'vibe', coalesce(b.vibe, 'hype')))
        from zt_profiles p join zt_bot_home h on h.owner_id = p.id left join zt_bots b on b.owner_id = p.id where p.id = p_owner) end
$$;

-- ---------- room chat: saved for 3 days, sent through zt_botroom_say so the rules always apply ----------
create table if not exists public.zt_botroom_msgs (
  id bigserial primary key,
  owner_id uuid not null references public.zt_profiles(id) on delete cascade,
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  name text not null default '',
  color text not null default '',
  text text not null check (char_length(text) between 1 and 300),
  created_at timestamptz not null default now());
create index if not exists zt_botroom_msgs_owner on public.zt_botroom_msgs (owner_id, id desc);
alter table public.zt_botroom_msgs enable row level security;
drop policy if exists zt_botroom_msgs_read on public.zt_botroom_msgs;
create policy zt_botroom_msgs_read on public.zt_botroom_msgs for select to authenticated using (zt_botroom_can(owner_id));
alter table public.zt_botroom_msgs replica identity full;
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'zt_botroom_msgs') then
    alter publication supabase_realtime add table public.zt_botroom_msgs;
  end if;
end $$;

create or replace function public.zt_botroom_say(p_owner uuid, p_text text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t text := left(trim(coalesce(p_text, '')), 300); me zt_profiles; owner_name text;
begin
  if not zt_botroom_can(p_owner) then return jsonb_build_object('ok', false, 'reason', 'You can’t chat in this room'); end if;
  if zt_restriction(auth.uid()) is not null then return jsonb_build_object('ok', false, 'reason', 'You can’t chat right now'); end if;
  if t = '' then return jsonb_build_object('ok', false, 'reason', 'Say something first'); end if;
  if (select count(*) from zt_botroom_msgs where user_id = auth.uid() and created_at > now() - interval '10 seconds') >= 5 then
    return jsonb_build_object('ok', false, 'reason', 'Slow down a little'); end if;
  select * into me from zt_profiles where id = auth.uid();
  select display_name into owner_name from zt_profiles where id = p_owner;
  insert into zt_botroom_msgs (owner_id, user_id, name, color, text) values (p_owner, auth.uid(), me.display_name, coalesce(me.color, ''), t);
  insert into zt_chat_log (channel, place_id, place_name, from_id, from_name, kind, body)
  values ('botroom', p_owner::text, 'Bot Room of ' || coalesce(owner_name, '?'), auth.uid(), zt_my_label(), 'text', zt_log_body('text', t));
  delete from zt_botroom_msgs where owner_id = p_owner and (created_at < now() - interval '3 days'
    or id in (select id from zt_botroom_msgs where owner_id = p_owner order by id desc offset 200));
  return jsonb_build_object('ok', true);
end $$;

/** "come hang in my Bot Room" to someone in your gang */
create or replace function public.zt_botroom_invite(p_friend uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare nm text;
begin
  if not zt_has_bot(auth.uid()) then return jsonb_build_object('ok', false, 'reason', 'Unlock your Bot Room first'); end if;
  if not zt_is_friend(auth.uid(), p_friend) or zt_is_blocked(p_friend, auth.uid()) then return jsonb_build_object('ok', false, 'reason', 'You can only invite your gang'); end if;
  if zt_restriction(auth.uid()) is not null then return jsonb_build_object('ok', false, 'reason', 'You can’t send invites right now'); end if;
  if exists (select 1 from zt_inbox where user_id = p_friend and from_id = auth.uid() and kind = 'botroom' and created_at > now() - interval '5 minutes') then
    return jsonb_build_object('ok', false, 'reason', 'Already invited. Give them a sec'); end if;
  select display_name into nm from zt_profiles where id = auth.uid();
  perform zt_inbox_add(p_friend, 'botroom', nm || ' invited you to their Bot Room', 'Pull up and bring your bot. You can chat in the room.', 'botroom:' || auth.uid(), auth.uid());
  perform zt_queue_push(p_friend, 'botroom', nm || ' invited you to their Bot Room', 'Pull up and bring your bot', 'botroom-' || auth.uid(), '/?botroom=' || auth.uid());
  return jsonb_build_object('ok', true);
end $$;

-- ---------- the command board: share your commands, staff check them first ----------
create table if not exists public.zt_cmd_board (
  id bigserial primary key,
  author_id uuid not null references public.zt_profiles(id) on delete cascade,
  name text not null check (name ~ '^[a-z0-9]{2,16}$'),
  kind text not null default 'reply' check (kind in ('reply', 'counter')),
  template text not null check (char_length(template) between 1 and 300),
  about text not null default '' check (char_length(about) <= 120),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'retired')),
  note text not null default '',
  adds int not null default 0,
  created_at timestamptz not null default now(),
  reviewed_by uuid references public.zt_profiles(id) on delete set null,
  reviewed_at timestamptz);
create index if not exists zt_cmd_board_status on public.zt_cmd_board (status, adds desc);
alter table public.zt_cmd_board enable row level security; -- read through the functions below

create or replace function public.zt_cmd_board_staff() returns boolean
language sql stable security definer set search_path = public as $$ select zt_is_creator() or zt_has_perm('manage_app') $$;

create or replace function public.zt_cmd_board_post(p_name text, p_about text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare c zt_custom_cmds; nm text := lower(trim(coalesce(p_name, '')));
begin
  if not zt_has_bot(auth.uid()) then return jsonb_build_object('ok', false, 'reason', 'Unlock your own bot first'); end if;
  if zt_restriction(auth.uid()) is not null then return jsonb_build_object('ok', false, 'reason', 'You can’t post right now'); end if;
  select * into c from zt_custom_cmds where owner_id = auth.uid() and name = nm;
  if c.id is null then return jsonb_build_object('ok', false, 'reason', 'Make /' || nm || ' first, then share it'); end if;
  if exists (select 1 from zt_cmd_board where author_id = auth.uid() and name = nm and status in ('pending', 'approved')) then
    return jsonb_build_object('ok', false, 'reason', '/' || nm || ' is already on the board or waiting'); end if;
  if (select count(*) from zt_cmd_board where author_id = auth.uid() and status = 'pending') >= 5 then
    return jsonb_build_object('ok', false, 'reason', 'You have 5 waiting already. Hang tight'); end if;
  insert into zt_cmd_board (author_id, name, kind, template, about) values (auth.uid(), nm, c.kind, c.template, left(trim(coalesce(p_about, '')), 120));
  return jsonb_build_object('ok', true);
end $$;

/** p_mode: 'board' (approved), 'mine' (what you posted), 'review' (waiting, staff only) */
create or replace function public.zt_cmd_board_list(p_mode text default 'board') returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if p_mode = 'review' and not zt_cmd_board_staff() then return '[]'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'kind', b.kind, 'template', b.template, 'about', b.about, 'status', b.status, 'note', b.note,
      'adds', b.adds, 'by', p.display_name, 'handle', p.handle, 'mine', b.author_id = auth.uid(), 'created_at', b.created_at,
      'have', exists (select 1 from zt_custom_cmds c where c.owner_id = auth.uid() and c.name = b.name))
      order by case when p_mode = 'board' then b.adds else 0 end desc, b.id desc)
    from zt_cmd_board b join zt_profiles p on p.id = b.author_id
    where case p_mode when 'board' then b.status = 'approved' when 'mine' then b.author_id = auth.uid() and b.status <> 'retired'
                      when 'review' then b.status = 'pending' else false end), '[]');
end $$;

create or replace function public.zt_cmd_board_review(p_id bigint, p_status text, p_note text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare b zt_cmd_board;
begin
  if not zt_cmd_board_staff() then return jsonb_build_object('ok', false, 'reason', 'Staff only'); end if;
  if p_status not in ('approved', 'rejected', 'retired') then return jsonb_build_object('ok', false, 'reason', 'Unknown choice'); end if;
  update zt_cmd_board set status = p_status, note = left(coalesce(p_note, ''), 200), reviewed_by = auth.uid(), reviewed_at = now() where id = p_id returning * into b;
  if b.id is null then return jsonb_build_object('ok', false, 'reason', 'Not found'); end if;
  perform zt_audit('command board ' || p_status, jsonb_build_object('id', b.id, 'name', b.name, 'author', b.author_id));
  if p_status in ('approved', 'rejected') then
    perform zt_inbox_add(b.author_id, 'cmdboard', case when p_status = 'approved' then '/' || b.name || ' is on the command board!' else '/' || b.name || ' didn’t make the board' end,
      case when p_status = 'approved' then 'Anyone with a bot can add it now.' else coalesce(nullif(p_note, ''), 'Staff passed on this one. You can change it and try again.') end, 'cmdboard', null);
  end if;
  return jsonb_build_object('ok', true);
end $$;

/** copy a board command into your own bot's commands */
create or replace function public.zt_cmd_board_add(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare b zt_cmd_board;
begin
  if not zt_has_bot(auth.uid()) then return jsonb_build_object('ok', false, 'reason', 'Unlock your own bot first: buy its Bot Room key in the Swag shop'); end if;
  select * into b from zt_cmd_board where id = p_id and status = 'approved';
  if b.id is null then return jsonb_build_object('ok', false, 'reason', 'That one isn’t on the board'); end if;
  if exists (select 1 from zt_custom_cmds where owner_id = auth.uid() and name = b.name) then return jsonb_build_object('ok', false, 'reason', 'You already have a /' || b.name); end if;
  if (select count(*) from zt_custom_cmds where owner_id = auth.uid()) >= 10 then return jsonb_build_object('ok', false, 'reason', 'Your bot already knows 10 commands. Delete one first'); end if;
  insert into zt_custom_cmds (owner_id, name, kind, template) values (auth.uid(), b.name, b.kind, b.template);
  update zt_cmd_board set adds = adds + 1 where id = b.id;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- a card signed by someone's own bot: is that really their bot? (an unnamed bot is "<name>'s Bot") ----------
create or replace function public.zt_bot_card(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when zt_has_bot(p_user) then (select jsonb_build_object(
      'name', case when coalesce(nullif(trim(b.name), ''), 'ZeeT Bot') = 'ZeeT Bot' then p.display_name || '''s Bot' else b.name end,
      'face', coalesce(b.face, 'bot'), 'verified', coalesce(b.verify_state = 'verified', false))
    from zt_profiles p left join zt_bots b on b.owner_id = p.id where p.id = p_user) end
$$;

-- ---------- Bot Room chat goes in the safety record; invites and board news go in the inbox ----------
alter table public.zt_chat_log drop constraint zt_chat_log_channel_check;
alter table public.zt_chat_log add constraint zt_chat_log_channel_check check (channel = any (array['dm', 'room', 'botroom']));
alter table public.zt_inbox drop constraint zt_inbox_kind_check;
alter table public.zt_inbox add constraint zt_inbox_kind_check check (kind = any (array['gang', 'badge', 'gift', 'vibe', 'ticket', 'idea', 'prize', 'event', 'game', 'call', 'system', 'botroom', 'cmdboard']));
alter table public.zt_push_out drop constraint zt_push_out_kind_check;
alter table public.zt_push_out add constraint zt_push_out_kind_check check (kind = any (array['dm', 'call', 'event', 'ticket', 'prize', 'game', 'botroom']));

revoke all on function public.zt_botroom_can(uuid), public.zt_botroom_topic_ok(text), public.zt_gang_rooms(), public.zt_bot_room_visit(uuid), public.zt_botroom_say(uuid, text),
  public.zt_botroom_invite(uuid), public.zt_cmd_board_staff(), public.zt_cmd_board_post(text, text), public.zt_cmd_board_list(text), public.zt_cmd_board_review(bigint, text, text),
  public.zt_cmd_board_add(bigint), public.zt_bot_card(uuid) from public, anon;
grant execute on function public.zt_botroom_can(uuid), public.zt_botroom_topic_ok(text), public.zt_gang_rooms(), public.zt_bot_room_visit(uuid), public.zt_botroom_say(uuid, text),
  public.zt_botroom_invite(uuid), public.zt_cmd_board_staff(), public.zt_cmd_board_post(text, text), public.zt_cmd_board_list(text), public.zt_cmd_board_review(bigint, text, text),
  public.zt_cmd_board_add(bigint), public.zt_bot_card(uuid) to authenticated;
