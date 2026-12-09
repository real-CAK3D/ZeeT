-- Strangers see nothing until someone invites them (or they start their own room/gang).

-- 1) slow down guessing room/group codes: 10 wrong codes in 10 minutes = wait
create table if not exists public.zt_join_attempts (user_id uuid not null, at timestamptz not null default now());
create index if not exists zt_join_attempts_u on public.zt_join_attempts (user_id, at);
alter table public.zt_join_attempts enable row level security;

create or replace function public.zt_join_room(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m text := zt_mod_block_msg(); res jsonb;
begin
  if m is not null then return jsonb_build_object('status', 'denied', 'ok', false, 'reason', m); end if;
  if (select count(*) from zt_join_attempts where user_id = auth.uid() and at > now() - interval '10 minutes') >= 10 then
    return jsonb_build_object('status', 'denied', 'ok', false, 'reason', 'Too many wrong codes. Try again in a few minutes');
  end if;
  res := zt_join_room_core(p_code);
  if res->>'reason' = 'No room with that code' then insert into zt_join_attempts (user_id) values (auth.uid()); end if;
  return res;
end $$;

create or replace function public.zt_join_group(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare m text := zt_mod_block_msg(); res jsonb;
begin
  if m is not null then return jsonb_build_object('status', 'denied', 'ok', false, 'reason', m); end if;
  if (select count(*) from zt_join_attempts where user_id = auth.uid() and at > now() - interval '10 minutes') >= 10 then
    return jsonb_build_object('status', 'denied', 'ok', false, 'reason', 'Too many wrong codes. Try again in a few minutes');
  end if;
  res := zt_join_group_core(p_code);
  if coalesce((res->>'ok')::boolean, true) = false and res->>'reason' ilike '%no %code%' then insert into zt_join_attempts (user_id) values (auth.uid()); end if;
  return res;
end $$;
revoke execute on function public.zt_join_room(text) from public, anon;
revoke execute on function public.zt_join_group(text) from public, anon;
grant execute on function public.zt_join_room(text) to authenticated;
grant execute on function public.zt_join_group(text) to authenticated;

-- 2) the app-wide Board only shows posts from you, your gang and staff
drop policy if exists zt_board_read on public.zt_board_posts;
create policy zt_board_read on public.zt_board_posts for select to authenticated using (
  (room_id is not null and zt_my_rank(room_id) > 0)
  or (room_id is null and (author_id = auth.uid() or zt_is_friend(auth.uid(), author_id)
      or exists (select 1 from zt_profiles p where p.id = author_id and p.app_role is not null and p.app_role <> 'member')))
);

-- 3) welcome post on the room board when someone new joins (not 1:1 call rooms; group rooms only in the main one)
create or replace function public.zt_welcome_post()
returns trigger language plpgsql security definer set search_path = public as $$
declare r zt_rooms; nm text;
begin
  if new.role = 'owner' then return new; end if;
  select * into r from zt_rooms where id = new.room_id;
  if r.is_call or (r.group_id is not null and not coalesce(r.group_default, false)) then return new; end if;
  select display_name into nm from zt_profiles where id = new.user_id;
  insert into zt_board_posts (author_id, room_id, body) values (new.user_id, new.room_id, '👋 ' || nm || ' pulled up. Welcome to ' || r.name || '!');
  return new;
end $$;
revoke execute on function public.zt_welcome_post() from public, anon, authenticated;
drop trigger if exists zt_welcome_post on public.zt_room_members;
create trigger zt_welcome_post after insert on public.zt_room_members for each row execute function public.zt_welcome_post();

-- 4) DMs: your gang, or people you share a room with (unless they switched that off)
alter table public.zt_profiles add column if not exists dm_from_rooms boolean not null default true;
grant update (dm_from_rooms) on public.zt_profiles to authenticated;
create or replace function public.zt_shares_room(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from zt_room_members x join zt_room_members y on y.room_id = x.room_id and y.user_id = b
      join zt_rooms r on r.id = x.room_id
    where x.user_id = a and not coalesce(x.banned, false) and not coalesce(y.banned, false) and not r.is_call
  )
$$;
revoke execute on function public.zt_shares_room(uuid, uuid) from public, anon;
grant execute on function public.zt_shares_room(uuid, uuid) to authenticated;
create or replace function public.zt_can_dm(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not zt_is_blocked(a, b) and (zt_is_friend(a, b)
    or (zt_shares_room(a, b) and coalesce((select dm_from_rooms from zt_profiles where id = b), true)))
$$;
revoke execute on function public.zt_can_dm(uuid, uuid) from public, anon;
grant execute on function public.zt_can_dm(uuid, uuid) to authenticated;
drop policy if exists zt_mail_ins on public.zt_mailbox;
create policy zt_mail_ins on public.zt_mailbox for insert to authenticated with check (from_id = auth.uid() and zt_can_dm(from_id, to_id));
