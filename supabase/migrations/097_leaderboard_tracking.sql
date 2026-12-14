-- Leaderboard fixes.
-- 1) Drip value only went up when you bought from the shop, so drip you got any other way (gifts, staff grants,
--    the Drip market, the crystal ball) never counted, and everyone showed 0. Now it's recounted from what you own.
-- 2) Room time dropped the leftover part of a minute every time it was saved, so short stays counted as 0.
--    The leftover seconds now carry over to the next save.

create or replace function public.zt_recount_drip(p_user uuid) returns void language sql security definer set search_path = public as $$
  update zt_profiles set flair_value = (
    select coalesce(sum(i.price), 0) from zt_owned o join zt_shop_items i on i.id = o.item_id where o.user_id = p_user
  ) where id = p_user
$$;
revoke execute on function public.zt_recount_drip(uuid) from public, anon, authenticated;

create or replace function public.zt_owned_drip() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform zt_recount_drip(coalesce(new.user_id, old.user_id));
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then perform zt_recount_drip(old.user_id); end if;
  return null;
end $$;
drop trigger if exists zt_owned_drip on public.zt_owned;
create trigger zt_owned_drip after insert or delete or update on public.zt_owned for each row execute function public.zt_owned_drip();

-- buying no longer adds to flair_value by hand (the trigger counts it)
create or replace function public.zt_buy_item(p_item text)
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare it zt_shop_items; p zt_profiles;
begin
  select * into it from zt_shop_items where id = p_item;
  if not found or not it.active then return jsonb_build_object('ok', false, 'reason', 'That item is not for sale'); end if;
  if exists (select 1 from zt_owned where user_id = auth.uid() and item_id = p_item) then
    return jsonb_build_object('ok', false, 'reason', 'You already own this');
  end if;
  select * into p from zt_profiles where id = auth.uid() for update;
  if it.req_streak is not null and p.best_streak < it.req_streak then
    return jsonb_build_object('ok', false, 'reason', 'Needs a ' || it.req_streak || ' day streak first');
  end if;
  if p.points < it.price then return jsonb_build_object('ok', false, 'reason', 'Not enough aura'); end if;
  update zt_profiles set points = points - it.price, flair = jsonb_set(flair, array[it.slot], to_jsonb(it.id)) where id = auth.uid();
  insert into zt_owned(user_id, item_id) values (auth.uid(), p_item);
  return jsonb_build_object('ok', true, 'balance', p.points - it.price);
end $function$;

-- backfill everyone
update zt_profiles p set flair_value = coalesce((select sum(i.price) from zt_owned o join zt_shop_items i on i.id = o.item_id where o.user_id = p.id), 0);

-- room time: carry the leftover seconds
alter table public.zt_profiles add column if not exists log_carry_s int not null default 0;

create or replace function public.zt_log_time(p_room uuid, p_seconds integer, p_with integer default 0)
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare s int; m text; mins int; mult numeric; gained int; st int; last timestamptz; today int; carry int; total int;
begin
  if zt_my_rank(p_room) = 0 then return null; end if;
  select active_streak, last_log_at, log_carry_s into st, last, carry from zt_profiles where id = auth.uid() for update;
  s := least(greatest(coalesce(p_seconds, 0), 0), 330);
  if last is not null then s := least(s, greatest(0, floor(extract(epoch from now() - last))::int + 5)); end if;
  select coalesce(mins_any, 0) into today from zt_daily where user_id = auth.uid() and day = current_date;
  if coalesce(today, 0) >= 720 then s := 0; end if;
  total := s + coalesce(carry, 0);
  mins := total / 60;
  update zt_profiles set last_log_at = now(), log_carry_s = total % 60 where id = auth.uid();
  if s = 0 then return jsonb_build_object('xp', 0, 'points', 0, 'mult', 1); end if;
  select mode into m from zt_rooms where id = p_room;
  mult := zt_mode_mult(m) * zt_streak_mult(coalesce(st,0)) * (case when p_with > 0 then 1.25 else 1.0 end);
  gained := floor(mins * mult);
  insert into zt_attendance(room_id, user_id, day, seconds) values (p_room, auth.uid(), current_date, s)
    on conflict (room_id, user_id, day) do update set seconds = zt_attendance.seconds + s;
  if mins = 0 then return jsonb_build_object('xp', 0, 'points', 0, 'mult', mult); end if;
  update zt_profiles set xp = xp + gained, points = points + gained * 10, points_earned = points_earned + gained * 10,
    mins_workout = mins_workout + case when m='workout' then mins else 0 end,
    mins_study = mins_study + case when m='study' then mins else 0 end,
    mins_gaming = mins_gaming + case when m='gaming' then mins else 0 end,
    mins_chill = mins_chill + case when m='chill' then mins else 0 end
  where id = auth.uid();
  insert into zt_daily(user_id, day, mins_any, mins_workout, mins_study) values (auth.uid(), current_date, mins,
    case when m='workout' then mins else 0 end, case when m='study' then mins else 0 end)
  on conflict (user_id, day) do update set mins_any = zt_daily.mins_any + excluded.mins_any,
    mins_workout = zt_daily.mins_workout + excluded.mins_workout, mins_study = zt_daily.mins_study + excluded.mins_study;
  return jsonb_build_object('xp', gained, 'points', gained * 10, 'mult', mult);
end $function$;
