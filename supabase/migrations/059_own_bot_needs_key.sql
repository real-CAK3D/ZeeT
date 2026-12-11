-- 059: your own bot is locked until you buy its Bot Room key (sold in the Swag shop a day after sign-up).
-- Until then ZeeT Bot (the app's bot) runs your /commands. Locked: naming it, the Studio, submitting, games,
-- verifying, bringing it into rooms, running your rooms, its brain. Its scripts don't run anywhere either.

create or replace function public.zt_has_bot(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from zt_bot_home where owner_id = p_user and bought_at is not null) $$;

create or replace function public.zt_need_bot() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not zt_has_bot(auth.uid()) then
    raise exception 'Unlock your own bot first: buy its Bot Room key in the Swag shop'; end if;
end $$;

-- lock the "make your bot yours" calls
do $$
declare f text; d text;
begin
  foreach f in array array['zt_bot_set', 'zt_bot_code_save', 'zt_bot_code_import', 'zt_bot_game_save', 'zt_bot_verify_ask', 'zt_room_bot_ask', 'zt_cmd_save'] loop
    select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = f;
    if d is null or position('zt_need_bot' in d) > 0 then continue; end if;
    execute regexp_replace(d, E'\nbegin\n', E'\nbegin\n  perform zt_need_bot();\n');
  end loop;
end $$;

create or replace function public.zt_bot_rooms(p_on boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_on, false) then perform zt_need_bot(); end if;
  perform zt_bot_get();
  update zt_bots set in_rooms = coalesce(p_on, false) where owner_id = auth.uid();
  return zt_bot_get();
end $$;

-- commands still level up your bot only once it's yours
create or replace function public.zt_bot_xp() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform zt_bot_get();
  if zt_has_bot(auth.uid()) then update zt_bots set xp = xp + 5 where owner_id = auth.uid(); end if;
  return zt_bot_get();
end $$;

create or replace function public.zt_bot_get() returns jsonb
language plpgsql security definer set search_path = public as $$
declare b zt_bots;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into zt_bots (owner_id) values (auth.uid()) on conflict do nothing;
  select * into b from zt_bots where owner_id = auth.uid();
  return to_jsonb(b) || jsonb_build_object('unlocked', zt_has_bot(auth.uid()));
end $$;

-- a locked bot never shows up or runs in rooms
do $$
declare f text; d text; n text;
begin
  foreach f in array array['zt_room_bot', 'zt_room_bots', 'zt_room_zts'] loop
    select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = f;
    if d is null or position('zt_has_bot' in d) > 0 then continue; end if;
    n := replace(d, 'and b.in_rooms', 'and b.in_rooms and zt_has_bot(b.owner_id)');
    n := replace(n, 'b.verify_state = ''verified''', 'b.verify_state = ''verified'' and zt_has_bot(b.owner_id)');
    execute n;
  end loop;
end $$;

-- submitting goes through the zt-bot function (service role), so check it on the table
create or replace function public.zt_bot_release_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not zt_has_bot(new.owner_id) then raise exception 'Unlock your own bot first: buy its Bot Room key in the Swag shop'; end if;
  return new;
end $$;
drop trigger if exists zt_bot_release_guard on public.zt_bot_releases;
create trigger zt_bot_release_guard before insert on public.zt_bot_releases for each row execute function public.zt_bot_release_guard();

revoke execute on function public.zt_bot_release_guard() from public, anon, authenticated;
revoke execute on function public.zt_need_bot() from public, anon;
revoke execute on function public.zt_has_bot(uuid) from public, anon;
grant execute on function public.zt_has_bot(uuid) to authenticated;

-- buying the key: your bot wakes up with its own name (ZeeT Bot is the app's bot now)
create or replace function public.zt_bot_room_buy() returns jsonb
language plpgsql security definer set search_path = public as $$
declare p zt_profiles; price int := (zt_bot_room_rules()->>'price')::int; hrs int := (zt_bot_room_rules()->>'key_hours')::int;
begin
  select * into p from zt_profiles where id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'Sign in first'); end if;
  if exists (select 1 from zt_bot_home where owner_id = p.id and bought_at is not null) then return jsonb_build_object('ok', false, 'reason', 'You already have the key'); end if;
  if now() < p.created_at + make_interval(hours => hrs) then return jsonb_build_object('ok', false, 'reason', 'The key goes on sale after your first full day on ZeeT'); end if;
  if p.points < price then return jsonb_build_object('ok', false, 'reason', 'Not enough aura'); end if;
  update zt_profiles set points = points - price where id = p.id;
  insert into zt_bot_home (owner_id, bought_at, paid) values (p.id, now(), price)
    on conflict (owner_id) do update set bought_at = now(), paid = excluded.paid, updated_at = now();
  insert into zt_bots (owner_id) values (p.id) on conflict do nothing;
  update zt_bots set name = left(coalesce(nullif(btrim(p.display_name), ''), 'My') || '''s Bot', 24)
    where owner_id = p.id and regexp_replace(lower(coalesce(name, '')), '[^a-z]', '', 'g') in ('', 'zeetbot');
  perform zt_audit('bot_room_buy', jsonb_build_object('price', price));
  return jsonb_build_object('ok', true, 'balance', p.points - price);
end $$;
revoke execute on function public.zt_bot_room_buy() from public, anon;
grant execute on function public.zt_bot_room_buy() to authenticated;
