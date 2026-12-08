-- v0.10: app-wide moderation. Staff with the new "moderate_users" permission can
--   mute    – can't send DMs or post on boards (can still hang out and listen)
--   timeout – muted + can't join rooms or groups, add friends or send gifts
--   ban     – locked out of the app (they can still open a support ticket to appeal)
-- Only people ranked below you can be moderated. Every action is in the staff audit log.

alter table public.zt_profiles add column if not exists muted_until timestamptz;
alter table public.zt_profiles add column if not exists timeout_until timestamptz;
alter table public.zt_profiles add column if not exists banned_at timestamptz;
-- (profile columns are column-granted for update, so users can't clear these themselves)

create table if not exists public.zt_mod_reasons (
  user_id uuid primary key references public.zt_profiles(id) on delete cascade,
  action text not null,
  reason text not null default '' check (char_length(reason) <= 300),
  by_name text,
  at timestamptz not null default now()
);
alter table public.zt_mod_reasons enable row level security;
drop policy if exists zt_mod_reasons_sel on public.zt_mod_reasons;
create policy zt_mod_reasons_sel on public.zt_mod_reasons for select to authenticated
  using (user_id = (select auth.uid()) or public.zt_has_perm('moderate_users'));

-- give the permission to the admin and moderator roles
update public.zt_roles set perms = array_append(perms, 'moderate_users')
  where key in ('admin', 'mod') and not ('moderate_users' = any(perms));

-- 'ban' | 'timeout' | 'mute' | null
create or replace function public.zt_restriction(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when banned_at is not null then 'ban'
              when timeout_until > now() then 'timeout'
              when muted_until > now() then 'mute' end
  from zt_profiles where id = p_user $$;

create or replace function public.zt_app_moderate(p_user uuid, p_action text, p_minutes int, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_until timestamptz := now() + make_interval(mins => greatest(1, least(coalesce(p_minutes, 60), 525600)));
begin
  if not zt_has_perm('moderate_users') then raise exception 'You can''t moderate people'; end if;
  if p_user = auth.uid() then raise exception 'You can''t moderate yourself'; end if;
  if not zt_has_perm('all') and zt_top_of(p_user) >= zt_my_top() then
    raise exception 'They rank the same as or above you';
  end if;
  case p_action
    when 'mute' then update zt_profiles set muted_until = v_until where id = p_user;
    when 'unmute' then update zt_profiles set muted_until = null where id = p_user;
    when 'timeout' then update zt_profiles set timeout_until = v_until where id = p_user;
    when 'untimeout' then update zt_profiles set timeout_until = null where id = p_user;
    when 'ban' then update zt_profiles set banned_at = now() where id = p_user;
    when 'unban' then update zt_profiles set banned_at = null where id = p_user;
    else raise exception 'Unknown action';
  end case;
  if p_action in ('mute', 'timeout', 'ban') then
    insert into zt_mod_reasons (user_id, action, reason, by_name, at)
    values (p_user, p_action, left(coalesce(p_reason, ''), 300), (select display_name from zt_profiles where id = auth.uid()), now())
    on conflict (user_id) do update set action = excluded.action, reason = excluded.reason, by_name = excluded.by_name, at = now();
  elsif zt_restriction(p_user) is null then
    delete from zt_mod_reasons where user_id = p_user;
  end if;
  perform zt_audit('moderate.' || p_action, jsonb_build_object('user', p_user,
    'who', (select display_name || ' (@' || handle || ')' from zt_profiles where id = p_user),
    'minutes', case when p_action in ('mute', 'timeout') then p_minutes end, 'reason', p_reason));
  return jsonb_build_object('ok', true, 'restriction', zt_restriction(p_user));
end $$;
revoke all on function public.zt_app_moderate(uuid, text, int, text) from public, anon;
grant execute on function public.zt_app_moderate(uuid, text, int, text) to authenticated;

-- ---- enforcement ----
-- DMs: muted / timed-out / banned people can't send messages (reactions & read receipts still pass)
drop policy if exists zt_mail_ins_mod on public.zt_mailbox;
create policy zt_mail_ins_mod on public.zt_mailbox as restrictive for insert to authenticated
  with check (coalesce((payload->>'signal')::boolean, false) or public.zt_restriction((select auth.uid())) is null);
-- boards
drop policy if exists zt_board_ins_mod on public.zt_board_posts;
create policy zt_board_ins_mod on public.zt_board_posts as restrictive for insert to authenticated
  with check (public.zt_restriction((select auth.uid())) is null);

-- joining / friending / gifting: wrap the existing functions with a check
do $$ begin
  if not exists (select 1 from pg_proc where proname = 'zt_join_room_core') then
    alter function public.zt_join_room(text) rename to zt_join_room_core;
    alter function public.zt_join_group(text) rename to zt_join_group_core;
    alter function public.zt_add_friend(text) rename to zt_add_friend_core;
    alter function public.zt_send_gift(uuid, text, text) rename to zt_send_gift_core;
  end if;
end $$;
revoke all on function public.zt_join_room_core(text) from public, anon, authenticated;
revoke all on function public.zt_join_group_core(text) from public, anon, authenticated;
revoke all on function public.zt_add_friend_core(text) from public, anon, authenticated;
revoke all on function public.zt_send_gift_core(uuid, text, text) from public, anon, authenticated;

create or replace function public.zt_mod_block_msg() returns text language sql stable security definer set search_path = public as $$
  select case zt_restriction(auth.uid())
    when 'ban' then 'Your account is banned'
    when 'timeout' then 'You''re in a timeout until ' || to_char((select timeout_until from zt_profiles where id = auth.uid()) at time zone 'UTC', 'Mon DD HH24:MI') || ' UTC'
  end $$;

create or replace function public.zt_join_room(p_code text) returns jsonb language plpgsql security definer set search_path = public as $$
declare m text := zt_mod_block_msg();
begin
  if m is not null then return jsonb_build_object('status', 'denied', 'ok', false, 'reason', m); end if;
  return zt_join_room_core(p_code);
end $$;
create or replace function public.zt_join_group(p_code text) returns jsonb language plpgsql security definer set search_path = public as $$
declare m text := zt_mod_block_msg();
begin
  if m is not null then return jsonb_build_object('status', 'denied', 'ok', false, 'reason', m); end if;
  return zt_join_group_core(p_code);
end $$;
create or replace function public.zt_add_friend(p_code text) returns jsonb language plpgsql security definer set search_path = public as $$
declare m text := zt_mod_block_msg();
begin
  if m is not null then raise exception '%', m; end if;
  return zt_add_friend_core(p_code);
end $$;
create or replace function public.zt_send_gift(p_to uuid, p_gift text, p_note text) returns jsonb language plpgsql security definer set search_path = public as $$
declare m text := zt_mod_block_msg();
begin
  if m is not null then raise exception '%', m; end if;
  return zt_send_gift_core(p_to, p_gift, p_note);
end $$;
grant execute on function public.zt_join_room(text), public.zt_join_group(text), public.zt_add_friend(text), public.zt_send_gift(uuid, text, text) to authenticated;
revoke execute on function public.zt_restriction(uuid), public.zt_mod_block_msg() from public, anon;
grant execute on function public.zt_restriction(uuid) to authenticated;
