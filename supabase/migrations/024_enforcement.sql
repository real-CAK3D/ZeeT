-- v0.10.2: make app-wide moderation reach rooms, tidy push/tickets/reminders/signals/stickers.

-- 1. Realtime: banned users can't use room channels or the lobby; banned or timed-out users
--    can't send in rooms; restricted users can't ping other people (nudges, rings, typing).
--    Staff may ping the person who opened a ticket they handle (so replies reach strangers).
drop policy if exists zt_rt_read on realtime.messages;
create policy zt_rt_read on realtime.messages for select to authenticated using (
  realtime.topic() = 'zt-user-' || (select auth.uid())::text
  or (coalesce(zt_restriction((select auth.uid())), '') <> 'ban'
      and (zt_topic_rank(realtime.topic()) > 0 or realtime.topic() = 'zt-lobby'))
);
drop policy if exists zt_rt_write on realtime.messages;
create policy zt_rt_write on realtime.messages for insert to authenticated with check (
  (zt_topic_rank(realtime.topic()) > 0 and coalesce(zt_restriction((select auth.uid())), '') not in ('ban', 'timeout'))
  or (realtime.topic() like 'zt-user-%' and zt_can_ping(realtime.topic()))
  or (realtime.topic() = 'zt-lobby' and coalesce(zt_restriction((select auth.uid())), '') <> 'ban')
);

create or replace function public.zt_can_ping(p_topic text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare target uuid; me uuid := auth.uid();
begin
  begin
    target := substring(p_topic from 9)::uuid;
  exception when others then return false;
  end;
  if target = me then return true; end if;
  -- staff answering someone's ticket can always reach them
  if exists (select 1 from zt_tickets t where t.opener_id = target and t.status <> 'closed' and zt_ticket_staff(t)) then return true; end if;
  if zt_restriction(me) is not null then return false; end if;
  if zt_is_blocked(me, target) then return false; end if;
  return exists(select 1 from zt_friends where (from_id = me and to_id = target) or (from_id = target and to_id = me))
    or exists(select 1 from zt_room_members a join zt_room_members b on a.room_id = b.room_id
              where a.user_id = me and b.user_id = target)
    or exists(select 1 from zt_group_members a join zt_group_members b on a.group_id = b.group_id
              where a.user_id = me and b.user_id = target);
end $$;

-- 2. Ticket replies from staff also send a phone notification (no reply text in it).
alter table public.zt_push_out drop constraint if exists zt_push_out_kind_check;
alter table public.zt_push_out add constraint zt_push_out_kind_check check (kind in ('dm', 'call', 'event', 'ticket'));

create or replace function public.zt_ticket_reply(p_id bigint, p_body text, p_internal boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare t zt_tickets; staff boolean;
begin
  select * into t from zt_tickets where id = p_id;
  if not found then raise exception 'Ticket not found'; end if;
  staff := zt_ticket_staff(t);
  if not staff and t.opener_id is distinct from auth.uid() then raise exception 'Not allowed'; end if;
  if not staff and t.status = 'closed' then raise exception 'This ticket is closed. Open a new one if you still need help.'; end if;
  insert into zt_ticket_msgs (ticket_id, author_id, author_name, body, internal)
  values (p_id, auth.uid(), zt_my_label(), left(trim(p_body), 4000), staff and coalesce(p_internal, false));
  update zt_tickets set updated_at = now(),
    status = case when staff and status = 'open' then 'claimed' when not staff and status = 'resolved' then 'open' else status end,
    assignee_id = case when staff and assignee_id is null then auth.uid() else assignee_id end
  where id = p_id;
  if staff and not coalesce(p_internal, false) and t.opener_id is not null and t.opener_id <> auth.uid() then
    perform zt_queue_push(t.opener_id, 'ticket', '🛟 Staff replied', 'Open ZeeT to read the reply to your ticket', 'ticket-' || p_id, '/?ticket=' || p_id);
  end if;
end $$;

-- 3. Event reminders: skip people who muted the room, and remind again after a reschedule.
create or replace function public.zt_event_reminders() returns void
language plpgsql security definer set search_path = public as $$
declare e record; m record;
begin
  for e in select ev.*, r.name room_name, r.code from zt_events ev join zt_rooms r on r.id = ev.room_id
           where not ev.reminded and ev.starts_at between now() and now() + interval '15 minutes' loop
    update zt_events set reminded = true where id = e.id;
    for m in select rm.user_id from zt_room_members rm
             where rm.room_id = e.room_id and not rm.banned and coalesce(rm.notify, true)
               and not exists (select 1 from zt_rsvps v where v.event_id = e.id and v.user_id = rm.user_id and v.answer = 'no') loop
      perform zt_queue_push(m.user_id, 'event', '⏰ ' || e.title,
        'Starts ' || to_char(e.starts_at - now(), 'FMMI') || ' min from now in ' || e.room_name, 'event-' || e.id, '/?join=' || e.code);
    end loop;
  end loop;
end $$;

create or replace function public.zt_event_resched() returns trigger language plpgsql set search_path = public as $$
begin
  if new.starts_at is distinct from old.starts_at then new.reminded := false; end if;
  return new;
end $$;
drop trigger if exists zt_event_resched on public.zt_events;
create trigger zt_event_resched before update of starts_at on public.zt_events
  for each row execute function public.zt_event_resched();

-- 4. Only real reactions / poll votes / read receipts get past a mute, and they must be small.
drop policy if exists zt_mail_ins_mod on public.zt_mailbox;
create policy zt_mail_ins_mod on public.zt_mailbox as restrictive for insert to authenticated with check (
  zt_restriction((select auth.uid())) is null
  or (
    coalesce((payload ->> 'signal')::boolean, false)
    and payload ->> 'kind' in ('react', 'vote', 'read')
    and length(payload::text) < 300
    and coalesce(length(payload ->> 'emoji'), 0) <= 16
    and not (payload ? 'text')
  )
);

-- 5. Stickers must live in ZeeT's own storage (a link elsewhere would reveal people's IP addresses).
alter table public.zt_stickers drop constraint if exists zt_stickers_url_check;
alter table public.zt_stickers add constraint zt_stickers_url_check
  check (url like 'https://rmshsswlodfvdffnlqdy.supabase.co/storage/v1/object/public/zeet-media/%' and length(url) < 600);

-- 6. Room chat safety log refuses restricted users (the app blocks them too).
create or replace function public.zt_log_room_chat(p_room uuid, p_text text, p_kind text default 'text')
returns void language plpgsql security definer set search_path = public as $$
declare rn text;
begin
  if auth.uid() is null or zt_restriction(auth.uid()) is not null then return; end if;
  select name into rn from zt_rooms where id = p_room;
  if rn is null then return; end if;
  insert into zt_chat_log (channel, place_id, place_name, from_id, from_name, kind, body)
  values ('room', p_room::text, 'Room ' || rn, auth.uid(), zt_my_label(), coalesce(p_kind, 'text'), zt_log_body(p_kind, p_text));
end $$;

-- 7. Register this device for push even if it was last used by another account
--    (the endpoint is a secret only that browser knows).
create or replace function public.zt_push_register(p_endpoint text, p_p256dh text, p_auth text, p_dms boolean, p_calls boolean, p_events boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 then raise exception 'Bad endpoint'; end if;
  insert into zt_push_subs (endpoint, user_id, p256dh, auth, dms, calls, events)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, p_dms, p_calls, p_events)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
    dms = excluded.dms, calls = excluded.calls, events = excluded.events;
end $$;
revoke execute on function public.zt_push_register(text, text, text, boolean, boolean, boolean) from public, anon;
grant execute on function public.zt_push_register(text, text, text, boolean, boolean, boolean) to authenticated;
