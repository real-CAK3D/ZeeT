-- Pinned posts and music on your profile, and "live now" found by ZeeT Bot for accounts people have proven are theirs.
create or replace function public.zt_pins_ok(p jsonb) returns boolean language sql immutable set search_path = public as $$
  select case when p is null then true when jsonb_typeof(p) <> 'array' then false else jsonb_array_length(p) <= 4
    and not exists (select 1 from jsonb_array_elements(p) e where jsonb_typeof(e) <> 'string' or char_length(e #>> '{}') > 300 or (e #>> '{}') !~ '^https://[^\s<>"]+$') end $$;
alter table public.zt_profiles add column if not exists pins jsonb;
alter table public.zt_profiles add constraint zt_profiles_pins_ok check (public.zt_pins_ok(pins));
grant update (pins) on public.zt_profiles to authenticated;

create or replace function public.zt_bot_live_targets(p_key text) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  -- a live badge we set is refreshed hourly; anything older, or from someone who went ghost or turned it off, goes
  update zt_profiles set streaming = null where streaming->>'source' = 'auto'
    and (ghost or show_streaming is false or (streaming->>'at')::bigint < extract(epoch from now() - interval '70 minutes') * 1000);
  return coalesce((select jsonb_agg(x) from (
    select l.user_id id, jsonb_object_agg(l.platform, case when l.platform = 'youtube' then l.ext_id else l.name end) at
    from zt_links l join zt_profiles p on p.id = l.user_id
    where l.platform in ('youtube', 'twitch', 'tiktok') and l.method <> 'gang' and p.verified ? l.platform
      and p.show_streaming is not false and p.banned_at is null and not p.ghost and p.last_seen > now() - interval '14 days'
    group by l.user_id, p.last_seen order by p.last_seen desc limit 60) x), '[]');
end $$;
create or replace function public.zt_bot_live_set(p_key text, p_user uuid, p_live jsonb) returns void language plpgsql security definer set search_path = public as $$
declare s jsonb; now_ms bigint := (extract(epoch from now()) * 1000)::bigint; age bigint;
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  select streaming into s from zt_profiles where id = p_user and show_streaming is not false;
  if not found then return; end if;
  age := now_ms - coalesce((s->>'at')::bigint, 0);
  if p_live is null or jsonb_typeof(p_live) = 'null' then
    if s->>'source' = 'auto' then update zt_profiles set streaming = null where id = p_user; end if;
    return;
  end if;
  -- what they set by hand, or Discord shows, wins while it's fresh
  if s is not null and s->>'source' <> 'auto' and age < 6 * 3600000 then return; end if;
  if s->>'url' = p_live->>'url' and s->>'title' = left(p_live->>'title', 120) and age < 3600000 then return; end if;
  if coalesce(p_live->>'url', '') !~ '^https://(www\.)?(youtube\.com|twitch\.tv|tiktok\.com)/' then return; end if;
  update zt_profiles set streaming = jsonb_build_object('title', left(p_live->>'title', 120), 'platform', left(p_live->>'platform', 20), 'url', left(p_live->>'url', 200), 'source', 'auto', 'at', now_ms) where id = p_user;
end $$;
revoke all on function public.zt_bot_live_targets(text), public.zt_bot_live_set(text, uuid, jsonb) from public, authenticated;
grant execute on function public.zt_bot_live_targets(text), public.zt_bot_live_set(text, uuid, jsonb) to anon;
