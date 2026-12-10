-- In-app inbox (the bell): one place for everything that happened to you while you were away.
-- Rows are written only by the server (triggers and functions), never by the app.
-- DMs are NOT copied here: messages only live on devices, so the inbox never holds message text.
create table if not exists public.zt_inbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  kind text not null check (kind in ('gang', 'badge', 'gift', 'vibe', 'ticket', 'idea', 'prize', 'event', 'game', 'call', 'system')),
  title text not null check (char_length(title) <= 120),
  body text not null default '' check (char_length(body) <= 300),
  link text not null default '' check (char_length(link) <= 200),   -- in-app route, e.g. 'friends', 'settings:ideas', '/?dm=<id>'
  from_id uuid references public.zt_profiles(id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists zt_inbox_user on public.zt_inbox(user_id, created_at desc);
create index if not exists zt_inbox_unread on public.zt_inbox(user_id) where read_at is null;
alter table public.zt_inbox enable row level security;
drop policy if exists zt_inbox_own on public.zt_inbox;
create policy zt_inbox_own on public.zt_inbox for select to authenticated using (user_id = (select auth.uid()));
grant select on public.zt_inbox to authenticated;
alter publication supabase_realtime add table public.zt_inbox;

create or replace function public.zt_inbox_add(p_user uuid, p_kind text, p_title text, p_body text, p_link text, p_from uuid default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or not exists (select 1 from zt_profiles where id = p_user) then return; end if;
  if p_from is not null and zt_is_blocked(p_from, p_user) then return; end if;
  insert into zt_inbox (user_id, kind, title, body, link, from_id)
  values (p_user, p_kind, left(p_title, 120), left(coalesce(p_body, ''), 300), left(coalesce(p_link, ''), 200), p_from);
  -- keep the newest 300 per person
  delete from zt_inbox where user_id = p_user and id in (select id from zt_inbox where user_id = p_user order by id desc offset 300);
end $$;
revoke all on function public.zt_inbox_add(uuid, text, text, text, text, uuid) from public, anon, authenticated;

create or replace function public.zt_inbox_read(p_id bigint default null) returns void
language sql security definer set search_path = public as $$
  update zt_inbox set read_at = now() where user_id = auth.uid() and read_at is null and (p_id is null or id = p_id) $$;
revoke all on function public.zt_inbox_read(bigint) from public, anon;
grant execute on function public.zt_inbox_read(bigint) to authenticated;

create or replace function public.zt_inbox_clear() returns void
language sql security definer set search_path = public as $$ delete from zt_inbox where user_id = auth.uid() $$;
revoke all on function public.zt_inbox_clear() from public, anon;
grant execute on function public.zt_inbox_clear() to authenticated;

create or replace function public.zt_name(p uuid) returns text language sql stable security definer set search_path = public as $$
  select coalesce((select display_name from zt_profiles where id = p), 'Someone') $$;
revoke all on function public.zt_name(uuid) from public, anon, authenticated;

-- gang requests and accepts
create or replace function public.zt_inbox_friends() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform zt_inbox_add(new.to_id, 'gang', zt_name(new.from_id) || ' wants to join your gang', 'Tap to see the request', 'friends', new.from_id);
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    perform zt_inbox_add(new.from_id, 'gang', zt_name(new.to_id) || ' is in your gang now', 'Say wsg!', '/?dm=' || new.to_id, new.to_id);
  end if;
  return new;
end $$;
drop trigger if exists zt_inbox_friends on public.zt_friends;
create trigger zt_inbox_friends after insert or update on public.zt_friends for each row execute function public.zt_inbox_friends();

-- new badge
create or replace function public.zt_inbox_badge() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform zt_inbox_add(new.user_id, 'badge', 'New badge: ' || coalesce((select name from zt_badges where key = new.badge_key), new.badge_key),
    coalesce((select description from zt_badges where key = new.badge_key), ''), 'badge:' || new.badge_key, null);
  return new;
end $$;
drop trigger if exists zt_inbox_badge on public.zt_user_badges;
create trigger zt_inbox_badge after insert on public.zt_user_badges for each row execute function public.zt_inbox_badge();

-- gifts
create or replace function public.zt_inbox_gift() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform zt_inbox_add(new.to_id, 'gift', zt_name(new.from_id) || ' sent you a gift', coalesce(nullif(new.note, ''), new.gift), 'profile:me', new.from_id);
  return new;
end $$;
drop trigger if exists zt_inbox_gift on public.zt_gifts;
create trigger zt_inbox_gift after insert on public.zt_gifts for each row execute function public.zt_inbox_gift();

-- replies to your vibes
create or replace function public.zt_inbox_vibe_reply() returns trigger language plpgsql security definer set search_path = public as $$
declare owner uuid := (select user_id from zt_vibes where id = new.vibe_id);
begin
  if owner is not null and owner <> new.user_id then
    perform zt_inbox_add(owner, 'vibe', zt_name(new.user_id) || ' replied to your vibe', left(new.text, 120), 'home', new.user_id);
  end if;
  return new;
end $$;
drop trigger if exists zt_inbox_vibe_reply on public.zt_vibe_replies;
create trigger zt_inbox_vibe_reply after insert on public.zt_vibe_replies for each row execute function public.zt_inbox_vibe_reply();

-- staff replied to your ticket
create or replace function public.zt_inbox_ticket() returns trigger language plpgsql security definer set search_path = public as $$
declare t zt_tickets;
begin
  if new.internal or new.system then return new; end if;
  select * into t from zt_tickets where id = new.ticket_id;
  if found and new.author_id is distinct from t.opener_id then
    perform zt_inbox_add(t.opener_id, 'ticket', 'Staff replied: ' || left(t.subject, 60), left(new.body, 140), 'settings:support', null);
  end if;
  return new;
end $$;
drop trigger if exists zt_inbox_ticket on public.zt_ticket_msgs;
create trigger zt_inbox_ticket after insert on public.zt_ticket_msgs for each row execute function public.zt_inbox_ticket();

-- ideas moving along
create or replace function public.zt_inbox_idea() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.stage is distinct from old.stage then
    if new.stage = 'cocoon' then
      perform zt_inbox_add(new.user_id, 'idea', 'Your caterpillar is a cocoon!', '"' || left(new.title, 60) || '" is out for the gang to vote on', 'settings:ideas', null);
    elsif new.stage = 'butterfly' then
      perform zt_inbox_add(new.user_id, 'idea', 'Your idea is in ZeeT!', '"' || left(new.title, 60) || '" became a butterfly. +' || to_char(new.bonus, 'FM999,999,999') || ' aura and the Life Cycle badge', 'settings:ideas', null);
    elsif new.stage = 'nope' then
      perform zt_inbox_add(new.user_id, 'idea', 'Not this time', '"' || left(new.title, 60) || '"' || coalesce(': ' || new.staff_note, ''), 'settings:ideas', null);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists zt_inbox_idea on public.zt_ideas;
create trigger zt_inbox_idea after update on public.zt_ideas for each row execute function public.zt_inbox_idea();

-- everything the server already pushes to phones (prizes, events, game turns, calls) also lands in the inbox,
-- even for people with phone notifications off. DMs are skipped (they never leave devices).
create or replace function public.zt_queue_push(p_to uuid, p_kind text, p_title text, p_body text, p_tag text, p_url text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_kind in ('prize', 'event', 'game', 'call')
     and not exists (select 1 from zt_inbox where user_id = p_to and title = left(p_title, 120) and created_at > now() - interval '20 seconds')
     and not (p_kind = 'prize' and p_tag like 'idea-%') then   -- ideas write their own inbox line
    perform zt_inbox_add(p_to, p_kind, p_title, p_body, p_url, null);
  end if;
  if not exists (select 1 from zt_push_subs where user_id = p_to) then return; end if;
  if exists (select 1 from zt_push_out where tag = p_tag and to_id = p_to and created_at > now() - interval '20 seconds') then return; end if;
  insert into zt_push_out (to_id, kind, title, body, tag, url) values (p_to, p_kind, left(p_title, 80), left(p_body, 140), p_tag, p_url);
end $$;
revoke all on function public.zt_queue_push(uuid, text, text, text, text, text) from public, anon, authenticated;
