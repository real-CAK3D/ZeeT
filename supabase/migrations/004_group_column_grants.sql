-- group admins may rename / re-emoji / lock a group, but never change its owner or code
revoke update on public.zt_groups from authenticated, anon;
grant update (name, emoji, locked) on public.zt_groups to authenticated;
-- rooms: keep owner_id out of reach of room admins
revoke update on public.zt_rooms from authenticated, anon;
grant update (name, emoji, mode, theme, locked, dropin, join_deadline, invite_expires_at, invite_max_uses, invite_uses, rules, code, group_id, group_default)
  on public.zt_rooms to authenticated;
