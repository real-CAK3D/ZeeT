-- Messenger-style calls between gang members: ring, answer/decline, missed calls with a push.
-- Each pair gets one private hidden "call room" that the normal call engine runs in.
alter table public.zt_rooms add column if not exists is_call boolean not null default false;

create table if not exists public.zt_calls (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.zt_profiles(id) on delete cascade,
  to_id uuid not null references public.zt_profiles(id) on delete cascade,
  room_id uuid not null references public.zt_rooms(id) on delete cascade,
  video boolean not null default true,
  status text not null default 'ringing' check (status in ('ringing', 'accepted', 'declined', 'missed', 'cancelled', 'ended')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz
);
create index if not exists zt_calls_to on public.zt_calls (to_id, created_at desc);
create index if not exists zt_calls_from on public.zt_calls (from_id, created_at desc);
alter table public.zt_calls enable row level security;
drop policy if exists zt_calls_mine on public.zt_calls;
create policy zt_calls_mine on public.zt_calls for select to authenticated using (auth.uid() in (from_id, to_id));
-- changes only through the functions below

create or replace function public.zt_call_start(p_to uuid, p_video boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me zt_profiles; rid uuid; cid uuid;
begin
  select * into me from zt_profiles where id = auth.uid();
  if me.id is null then raise exception 'Make a profile first'; end if;
  if p_to = me.id then return jsonb_build_object('ok', false, 'reason', 'You can''t call yourself'); end if;
  if me.banned_at is not null or coalesce(me.timeout_until, now()) > now() then return jsonb_build_object('ok', false, 'reason', 'You can''t call right now'); end if;
  if not exists (select 1 from zt_friends where status = 'accepted' and ((from_id = me.id and to_id = p_to) or (from_id = p_to and to_id = me.id))) then
    return jsonb_build_object('ok', false, 'reason', 'You can only call people in your gang');
  end if;
  -- too many unanswered calls in a row looks like spam
  if (select count(*) from zt_calls where from_id = me.id and to_id = p_to and created_at > now() - interval '10 minutes' and status in ('missed', 'declined', 'cancelled')) >= 5 then
    return jsonb_build_object('ok', false, 'reason', 'Give them a minute before calling again');
  end if;
  -- anything still ringing between us is over
  update zt_calls set status = 'missed', ended_at = now() where status = 'ringing' and created_at < now() - interval '45 seconds';
  update zt_calls set status = 'cancelled', ended_at = now() where status = 'ringing' and from_id = me.id;
  -- one hidden room per pair
  select r.id into rid from zt_rooms r
    where r.is_call and exists (select 1 from zt_room_members m where m.room_id = r.id and m.user_id = me.id)
      and exists (select 1 from zt_room_members m where m.room_id = r.id and m.user_id = p_to)
      and (select count(*) from zt_room_members m where m.room_id = r.id) = 2
    limit 1;
  if rid is null then
    insert into zt_rooms (name, emoji, mode, owner_id, dropin, locked, is_call)
      values ('Call', '📞', 'chill', me.id, true, true, true) returning id into rid;
    insert into zt_room_members (room_id, user_id, role, hidden) values (rid, me.id, 'owner', true), (rid, p_to, 'member', true)
      on conflict do nothing;
  end if;
  insert into zt_calls (from_id, to_id, room_id, video) values (me.id, p_to, rid, coalesce(p_video, true)) returning id into cid;
  perform zt_queue_push(p_to, 'call', me.display_name || ' is calling', case when p_video then 'Video call · tap to answer' else 'Voice call · tap to answer' end, 'call-' || cid, '/?call=' || cid);
  return jsonb_build_object('ok', true, 'id', cid, 'room_id', rid);
end $$;

-- the person being called answers or declines; either side can end or cancel
create or replace function public.zt_call_set(p_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c zt_calls; nm text;
begin
  select * into c from zt_calls where id = p_id for update;
  if c.id is null or auth.uid() not in (c.from_id, c.to_id) then return jsonb_build_object('ok', false, 'reason', 'No such call'); end if;
  if p_status in ('accepted', 'declined') then
    if auth.uid() <> c.to_id then return jsonb_build_object('ok', false, 'reason', 'Only the person being called can answer'); end if;
    if c.status <> 'ringing' or c.created_at < now() - interval '45 seconds' then return jsonb_build_object('ok', false, 'reason', 'That call already ended', 'status', c.status); end if;
    update zt_calls set status = p_status, answered_at = case when p_status = 'accepted' then now() end, ended_at = case when p_status = 'declined' then now() end where id = p_id;
  elsif p_status in ('missed', 'cancelled') then
    if auth.uid() <> c.from_id or c.status <> 'ringing' then return jsonb_build_object('ok', false, 'reason', 'Not ringing', 'status', c.status); end if;
    update zt_calls set status = p_status, ended_at = now() where id = p_id;
    select display_name into nm from zt_profiles where id = c.from_id;
    perform zt_queue_push(c.to_id, 'call', 'Missed call from ' || nm, case when c.video then 'Missed video call' else 'Missed voice call' end || ' · tap to call back', 'missed-' || c.id, '/?dm=' || c.from_id);
  elsif p_status = 'ended' then
    update zt_calls set status = 'ended', ended_at = now() where id = p_id and status = 'accepted';
  else
    return jsonb_build_object('ok', false, 'reason', 'Unknown status');
  end if;
  return jsonb_build_object('ok', true);
end $$;

revoke execute on function public.zt_call_start(uuid, boolean) from public, anon;
revoke execute on function public.zt_call_set(uuid, text) from public, anon;
grant execute on function public.zt_call_start(uuid, boolean) to authenticated;
grant execute on function public.zt_call_set(uuid, text) to authenticated;
