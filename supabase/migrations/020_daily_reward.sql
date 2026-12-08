-- v0.10: daily login reward. One claim per day (UTC), a 7-day ladder that keeps going while
-- you come back on consecutive days, and an admin multiplier (App settings → daily_reward_mult)
-- to speed things up for testers.
alter table public.zt_profiles add column if not exists reward_day date;
alter table public.zt_profiles add column if not exists reward_step int not null default 0;

create or replace function public.zt_daily_reward_ladder() returns int[] language sql immutable as $$
  select array[2000, 3000, 5000, 7500, 10000, 15000, 25000] $$;

create or replace function public.zt_claim_daily_reward() returns jsonb
language plpgsql security definer set search_path = public as $$
declare p zt_profiles; step int; mult numeric; amount int;
begin
  select * into p from zt_profiles where id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'No profile'); end if;
  if p.banned_at is not null then return jsonb_build_object('ok', false, 'reason', 'Account banned'); end if;
  if p.reward_day = current_date then
    return jsonb_build_object('ok', false, 'reason', 'Already claimed today', 'step', p.reward_step);
  end if;
  step := case when p.reward_day = current_date - 1 then p.reward_step % 7 + 1 else 1 end;
  mult := greatest(0, least(100, coalesce((select (data->>'daily_reward_mult')::numeric from zt_app_config where id = 1), 1)));
  amount := round((zt_daily_reward_ladder())[step] * mult);
  update zt_profiles set reward_day = current_date, reward_step = step,
    points = points + amount, points_earned = points_earned + amount where id = auth.uid();
  return jsonb_build_object('ok', true, 'step', step, 'amount', amount, 'mult', mult);
end $$;
revoke all on function public.zt_claim_daily_reward() from public, anon;
grant execute on function public.zt_claim_daily_reward() to authenticated;
