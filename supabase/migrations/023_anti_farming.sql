-- v0.10.2: stop throwaway accounts from farming points.
-- Before: a fresh guest account could claim the invite bonus (+250) and one daily reward (+2,000),
-- crossing the 1,000 "points earned" bar and paying the inviter +1,000 at once, over and over.
-- The badge market was also a way to move an alt's points to a main account.

-- 1. The inviter is paid only once the new person is a real user:
--    they set a username + password, and were active on 3 different days.
--    Each person can be paid for at most 25 invites.
create or replace function public.zt_invite_payout() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.invited_by is not null and not new.invite_paid
     and new.has_login
     and zt_active_days(new.id, null, null) >= 3
     and coalesce((select invites_count from zt_profiles where id = new.invited_by), 0) < 25 then
    new.invite_paid := true;
    update zt_profiles set points = points + 1000, points_earned = points_earned + 1000, invites_count = invites_count + 1
      where id = new.invited_by;
  end if;
  return new;
end $$;
revoke execute on function public.zt_invite_payout() from public, anon, authenticated;

-- re-check on the daily heartbeat too (active days grow without points changing)
drop trigger if exists zt_invite_payout on public.zt_profiles;
create trigger zt_invite_payout before update of points_earned, last_seen, has_login on public.zt_profiles
  for each row when (new.invited_by is not null and not new.invite_paid) execute function public.zt_invite_payout();

-- 2. Buying from the badge market needs a username login and an account at least 2 days old.
alter function public.zt_buy_badge(uuid, text, bigint) rename to zt_buy_badge_core;
revoke execute on function public.zt_buy_badge_core(uuid, text, bigint) from public, anon, authenticated;
create or replace function public.zt_buy_badge(p_seller uuid, p_key text, p_price bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare p zt_profiles;
begin
  select * into p from zt_profiles where id = auth.uid();
  if not found then raise exception 'Not signed in'; end if;
  if not p.has_login then raise exception 'Set a username and password (Settings → Account) before buying on the market'; end if;
  if p.created_at > now() - interval '2 days' then raise exception 'New accounts can buy on the market after 2 days'; end if;
  if zt_mod_block_msg() is not null then raise exception '%', zt_mod_block_msg(); end if;
  return zt_buy_badge_core(p_seller, p_key, p_price);
end $$;
revoke execute on function public.zt_buy_badge(uuid, text, bigint) from public, anon;
grant execute on function public.zt_buy_badge(uuid, text, bigint) to authenticated;

-- 3. Daily reward ladder for the app to show (single source of truth).
create or replace function public.zt_daily_reward_info() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ladder', to_jsonb(zt_daily_reward_ladder()),
    'mult', greatest(0, least(100, coalesce((select (data->>'daily_reward_mult')::numeric from zt_app_config where id = 1), 1)))) $$;
revoke execute on function public.zt_daily_reward_info() from public, anon;
grant execute on function public.zt_daily_reward_info() to authenticated;
