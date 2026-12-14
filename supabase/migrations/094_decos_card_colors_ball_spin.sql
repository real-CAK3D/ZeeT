-- ===== ZeeT 094: avatar decorations, more effects + headers, card colors, crystal ball daily spin =====
alter table public.zt_shop_items drop constraint if exists zt_shop_items_slot_check;
alter table public.zt_shop_items add constraint zt_shop_items_slot_check check (slot = any (array['frame','avatar_fx','name_color','name_fx','title','card_fx','entrance','bubble','header_fx','holo_fx','profile_fx','avatar_deco']));

-- new items (ad_crystal is never for sale: only the crystal ball gives it out)
insert into public.zt_shop_items (id, slot, name, price, tier, active) values
  ('ad_sprout', 'avatar_deco', 'Sprout', 7500, 'common', true),
  ('ad_shades', 'avatar_deco', 'Pixel shades', 7500, 'common', true),
  ('ad_kitty', 'avatar_deco', 'Kitty ears', 20000, 'rare', true),
  ('ad_bunny', 'avatar_deco', 'Bunny ears', 20000, 'rare', true),
  ('ad_horns', 'avatar_deco', 'Lil horns', 30000, 'rare', true),
  ('ad_halo', 'avatar_deco', 'Halo', 60000, 'epic', true),
  ('ad_flowers', 'avatar_deco', 'Flower crown', 75000, 'epic', true),
  ('ad_headset', 'avatar_deco', 'Gamer headset', 90000, 'epic', true),
  ('ad_cloud', 'avatar_deco', 'Storm cloud', 150000, 'legendary', true),
  ('ad_orbit', 'avatar_deco', 'Orbit', 300000, 'legendary', true),
  ('ad_crystal', 'avatar_deco', 'Crystal shards', 1000000, 'mythic', false),
  ('nf_pressure', 'name_fx', 'Pressure', 350000, 'legendary', true),
  ('nf_particles', 'name_fx', 'Stardust', 500000, 'legendary', true),
  ('nf_masked', 'name_fx', 'Photo fill', 600000, 'mythic', true),
  ('hd_letters', 'header_fx', 'Letter glitch', 200000, 'legendary', true),
  ('hd_terminal', 'header_fx', 'Faulty terminal', 450000, 'legendary', true),
  ('hd_antigrav', 'header_fx', 'Antigravity', 1200000, 'mythic', true),
  ('pf_snow', 'profile_fx', 'Snowfall', 60000, 'rare', true),
  ('pf_bubbles', 'profile_fx', 'Bubble float', 60000, 'rare', true),
  ('pf_balloons', 'profile_fx', 'Balloon drop', 90000, 'epic', true),
  ('pf_sparkle', 'profile_fx', 'Sparkle dust', 100000, 'epic', true),
  ('pf_butterflies', 'profile_fx', 'Butterflies', 140000, 'epic', true),
  ('pf_aurora', 'profile_fx', 'Aurora sweep', 300000, 'legendary', true)
on conflict (id) do update set slot = excluded.slot, name = excluded.name, price = excluded.price, tier = excluded.tier, active = excluded.active;

-- your own two card colors, kept in flair.card_theme ("#rrggbb,#rrggbb"); null clears them
create or replace function public.zt_set_card_theme(p_theme text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare f jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_theme is null or p_theme = '' then
    update zt_profiles set flair = coalesce(flair, '{}'::jsonb) - 'card_theme' where id = auth.uid() returning flair into f;
    return f;
  end if;
  if p_theme !~ '^#[0-9a-fA-F]{6},#[0-9a-fA-F]{6}$' then raise exception 'Pick two colors'; end if;
  update zt_profiles set flair = jsonb_set(coalesce(flair, '{}'::jsonb), '{card_theme}', to_jsonb(lower(p_theme))) where id = auth.uid() returning flair into f;
  return f;
end $$;
revoke all on function public.zt_set_card_theme(text) from public, anon;
grant execute on function public.zt_set_card_theme(text) to authenticated;

-- crystal ball: 3 spins a day, the server rolls the prize
create table if not exists public.zt_ball_spins (
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  day date not null default current_date,
  n int not null default 0,
  primary key (user_id, day)
);
alter table public.zt_ball_spins enable row level security;
drop policy if exists zt_ball_spins_own on public.zt_ball_spins;
create policy zt_ball_spins_own on public.zt_ball_spins for select to authenticated using (user_id = auth.uid());

create or replace function public.zt_ball_left()
returns int language sql stable security definer set search_path = public as $$
  select 3 - coalesce((select n from zt_ball_spins where user_id = auth.uid() and day = current_date), 0)
$$;

create or replace function public.zt_ball_spin()
returns jsonb language plpgsql security definer set search_path = public as $$
declare used int; r float8 := random(); amt int; left_ int;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  insert into zt_ball_spins(user_id, day, n) values (auth.uid(), current_date, 0) on conflict do nothing;
  select n into used from zt_ball_spins where user_id = auth.uid() and day = current_date for update;
  if used >= 3 then return jsonb_build_object('ok', false, 'left', 0); end if;
  update zt_ball_spins set n = n + 1 where user_id = auth.uid() and day = current_date;
  left_ := 2 - used;
  -- about 1 in 100: the Crystal shards decoration (once; after that it's a big aura prize)
  if r < 0.01 then
    if not exists (select 1 from zt_owned where user_id = auth.uid() and item_id = 'ad_crystal') then
      insert into zt_owned(user_id, item_id) values (auth.uid(), 'ad_crystal');
      return jsonb_build_object('ok', true, 'kind', 'item', 'item', 'ad_crystal', 'left', left_);
    end if;
    amt := 10000;
  else
    r := random();
    amt := case when r < 0.40 then 50 when r < 0.65 then 100 when r < 0.80 then 250 when r < 0.90 then 500
                when r < 0.96 then 1000 when r < 0.99 then 2500 else 10000 end;
  end if;
  update zt_profiles set points = points + amt, points_earned = points_earned + amt where id = auth.uid();
  return jsonb_build_object('ok', true, 'kind', 'aura', 'amount', amt, 'left', left_);
end $$;
revoke all on function public.zt_ball_spin() from public, anon;
revoke all on function public.zt_ball_left() from public, anon;
grant execute on function public.zt_ball_spin() to authenticated;
grant execute on function public.zt_ball_left() to authenticated;
