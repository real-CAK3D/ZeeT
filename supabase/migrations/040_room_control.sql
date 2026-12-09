-- 040: room moderation goes through the server.
-- Room broadcast channels can't prove who sent a message, so anyone could send a fake
-- "force" (kick / mute / role) or stage action. Now mods call zt_room_force / zt_room_stage,
-- which check the caller's real role and broadcast on 'zt-roomctl-<room>'. Only the server
-- can send on that topic (it doesn't match the 'zt-room-%' write rule); members can read it.

create or replace function public.zt_room_force(p_room uuid, p_target text, p_what text, p_role text default null)
returns void language plpgsql security definer set search_path = public as $$
declare me int := zt_my_rank(p_room); them int; nm text;
begin
  if me < 2 then raise exception 'Only mods can do that'; end if;
  if p_what not in ('mute', 'cam-off', 'kick', 'lower-hand', 'role') then raise exception 'Unknown action'; end if;
  if p_target <> '*' then
    select coalesce(zt_role_rank(role), 0) into them from zt_room_members where room_id = p_room and user_id = p_target::uuid;
    if p_what not in ('lower-hand', 'role') and coalesce(them, 0) >= me then raise exception 'They outrank you'; end if;
  elsif p_what not in ('mute') then
    raise exception 'Only mute works on everyone';
  end if;
  select display_name into nm from zt_profiles where id = auth.uid();
  perform realtime.send(
    jsonb_build_object('target', p_target, 'what', p_what, 'by', auth.uid(), 'name', nm, 'role', p_role),
    'force', 'zt-roomctl-' || p_room, true);
end $$;

create or replace function public.zt_room_stage(p_room uuid, p_action jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if zt_my_rank(p_room) < 2 then raise exception 'Only mods can run the stage'; end if;
  if coalesce(p_action->>'t', '') not like 'stage/%' then raise exception 'Not a stage action'; end if;
  perform realtime.send(p_action || jsonb_build_object('_by', auth.uid()), 'act', 'zt-roomctl-' || p_room, true);
end $$;

revoke all on function public.zt_room_force(uuid, text, text, text) from public, anon;
revoke all on function public.zt_room_stage(uuid, jsonb) from public, anon;
grant execute on function public.zt_room_force(uuid, text, text, text) to authenticated;
grant execute on function public.zt_room_stage(uuid, jsonb) to authenticated;

-- members (not banned) may listen on the control topic
create or replace function public.zt_topic_rank(t text)
returns integer language plpgsql stable security definer set search_path = public as $$
begin
  if t like 'zt-roomctl-%' then return 0; end if; -- never writable by clients
  if t not like 'zt-room-%' then return 0; end if;
  return zt_my_rank(substr(t, 9)::uuid);
exception when others then return 0;
end $$;

create or replace function public.zt_ctl_rank(t text)
returns integer language plpgsql stable security definer set search_path = public as $$
begin
  if t not like 'zt-roomctl-%' then return 0; end if;
  return zt_my_rank(substr(t, 12)::uuid);
exception when others then return 0;
end $$;

drop policy if exists zt_rt_read on realtime.messages;
create policy zt_rt_read on realtime.messages for select to authenticated using (
  realtime.topic() = 'zt-user-' || (select auth.uid())::text
  or (coalesce(zt_restriction((select auth.uid())), '') <> 'ban'
      and (zt_topic_rank(realtime.topic()) > 0 or zt_ctl_rank(realtime.topic()) > 0 or realtime.topic() = 'zt-lobby'))
);
