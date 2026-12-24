-- v0.60: chat slow mode. Spam doesn't farm Aura (chat XP is capped at 30 a day), but it floods chats,
-- pings everyone in a room and inflates "messages sent" (Yapper / Loudmouth badges). So:
--  * the server refuses more than 10 messages in 10 seconds from one person (rooms and DMs; DM signals like
--    read receipts and reactions don't count)
--  * "messages sent" counts at most 300 a day
create index if not exists zt_room_msgs_user_at on public.zt_room_msgs (user_id, created_at desc);
create index if not exists zt_mailbox_from_at on public.zt_mailbox (from_id, created_at desc);

create or replace function public.zt_slowmode() returns trigger language plpgsql security definer set search_path = public as $$
declare n int; who uuid;
begin
  if tg_table_name = 'zt_mailbox' then
    if coalesce((new.payload->>'signal')::boolean, false) then return new; end if;
    who := new.from_id;
    select count(*) into n from zt_mailbox where from_id = who and created_at > now() - interval '10 seconds' and not coalesce((payload->>'signal')::boolean, false);
  else
    who := new.user_id;
    if who is null then return new; end if; -- bots and system lines
    select count(*) into n from zt_room_msgs where user_id = who and created_at > now() - interval '10 seconds';
  end if;
  if n >= 10 then raise exception 'Slow down, you''re sending too fast' using errcode = 'P0001'; end if;
  return new;
end $$;
drop trigger if exists zt_slowmode on public.zt_room_msgs;
create trigger zt_slowmode before insert on public.zt_room_msgs for each row execute function public.zt_slowmode();
drop trigger if exists zt_slowmode on public.zt_mailbox;
create trigger zt_slowmode before insert on public.zt_mailbox for each row execute function public.zt_slowmode();

alter table public.zt_daily add column if not exists msgs int not null default 0;
create or replace function public.zt_chat_xp() returns void
language plpgsql security definer set search_path = public as $$
declare d zt_daily;
begin
  insert into zt_daily(user_id, day) values (auth.uid(), current_date) on conflict do nothing;
  select * into d from zt_daily where user_id = auth.uid() and day = current_date for update;
  if d.msgs >= 300 then return; end if; -- "messages sent" can't be farmed past 300 a day
  update zt_daily set msgs = msgs + 1, chat_xp = least(chat_xp + 1, 30) where user_id = auth.uid() and day = current_date;
  update zt_profiles set msgs_sent = msgs_sent + 1 where id = auth.uid();
  if d.chat_xp < 30 then
    update zt_profiles set xp = xp + 1, points = points + 10, points_earned = points_earned + 10 where id = auth.uid();
  end if;
end $$;
