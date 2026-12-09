-- Gang codes become 7-digit numbers. Old letter codes keep working for links already shared.
alter table public.zt_profiles add column if not exists legacy_code text;
update public.zt_profiles set legacy_code = friend_code where legacy_code is null and friend_code !~ '^[0-9]{7}$';

create or replace function public.zt_new_gang_code() returns text
language plpgsql volatile security definer set search_path = public as $$
declare c text;
begin
  loop
    c := lpad((1000000 + floor(random() * 9000000))::int::text, 7, '0');
    exit when not exists (select 1 from zt_profiles where friend_code = c or legacy_code = c);
  end loop;
  return c;
end $$;
revoke execute on function public.zt_new_gang_code() from public, anon;
grant execute on function public.zt_new_gang_code() to authenticated; -- needed: it is the column default on sign-up

alter table public.zt_profiles alter column friend_code set default public.zt_new_gang_code();
update public.zt_profiles set friend_code = public.zt_new_gang_code() where friend_code !~ '^[0-9]{7}$';
create unique index if not exists zt_profiles_legacy_code on public.zt_profiles (legacy_code) where legacy_code is not null;

-- lookups accept the new number, the old code, or a username
do $$
declare f record; def text;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('zt_claim_invite', 'zt_add_friend_core') loop
    def := pg_get_functiondef(f.oid);
    def := replace(def, 'where friend_code = upper(trim(p_code)) or handle',
                        'where friend_code = upper(trim(p_code)) or legacy_code = upper(trim(p_code)) or handle');
    execute def;
  end loop;
end $$;

-- Daily side quests grow with your streak: the usual 6, plus one more every 2 days in a row, up to 11.
create or replace function public.zt_quest_slots(p_streak int) returns int
language sql immutable as $$ select least(11, 6 + greatest(0, coalesce(p_streak, 0)) / 2) $$;
grant execute on function public.zt_quest_slots(int) to authenticated;

create or replace function public.zt_claim_quest(p_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d zt_daily; ok boolean; reward int; pos int; slots int;
  order_ text[] := array['checkin','hangout20','chat10','gift1','workout15','study30','chat30','hangout60','workout30','study60','gift3'];
begin
  select * into d from zt_daily where user_id = auth.uid() and day = current_date for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'Nothing done yet today'); end if;
  if p_id = any(d.claimed) then return jsonb_build_object('ok', false, 'reason', 'Already claimed'); end if;
  pos := array_position(order_, p_id);
  if pos is null then return jsonb_build_object('ok', false, 'reason', 'Unknown quest'); end if;
  select zt_quest_slots(active_streak) into slots from zt_profiles where id = auth.uid();
  if pos > slots then return jsonb_build_object('ok', false, 'reason', 'Keep your streak going to unlock this one'); end if;
  case p_id
    when 'checkin' then ok := d.checked_in; reward := 50;
    when 'hangout20' then ok := d.mins_any >= 20; reward := 250;
    when 'chat10' then ok := d.chat_xp >= 10; reward := 150;
    when 'gift1' then ok := d.gifts >= 1; reward := 100;
    when 'workout15' then ok := d.mins_workout >= 15; reward := 600;
    when 'study30' then ok := d.mins_study >= 30; reward := 500;
    when 'chat30' then ok := d.chat_xp >= 30; reward := 350;
    when 'hangout60' then ok := d.mins_any >= 60; reward := 700;
    when 'workout30' then ok := d.mins_workout >= 30; reward := 1000;
    when 'study60' then ok := d.mins_study >= 60; reward := 900;
    when 'gift3' then ok := d.gifts >= 3; reward := 300;
  end case;
  if not ok then return jsonb_build_object('ok', false, 'reason', 'Not done yet'); end if;
  update zt_daily set claimed = claimed || p_id where user_id = auth.uid() and day = current_date;
  update zt_profiles set points = points + reward, points_earned = points_earned + reward, xp = xp + reward / 20 where id = auth.uid();
  return jsonb_build_object('ok', true, 'reward', reward);
end $$;
