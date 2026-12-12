-- v0.30: your bot needs oil (once a day; a can has 30 days of oil, refills in the shop), 6 more bot styles, and new pets.
alter table public.zt_bots add column if not exists oil_left int not null default 30, add column if not exists oiled_at timestamptz;
alter table public.zt_bots drop constraint if exists zt_bots_style_check;
alter table public.zt_bots add constraint zt_bots_style_check check (style is null or style in
  ('classic', 'bubble', 'blocky', 'kitty', 'astro', 'retro', 'drone', 'bear', 'knight', 'alien', 'pup'));
alter table public.zt_bots drop constraint if exists zt_bots_oil_check;
alter table public.zt_bots add constraint zt_bots_oil_check check (oil_left between 0 and 90);

create or replace function public.zt_bot_look(p_color text, p_style text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform zt_need_bot();
  perform zt_bot_get();
  if p_color is not null and lower(p_color) !~ '^#[0-9a-f]{6}$' then raise exception 'That color doesn’t work'; end if;
  if p_style is not null and p_style not in ('classic', 'bubble', 'blocky', 'kitty', 'astro', 'retro', 'drone', 'bear', 'knight', 'alien', 'pup') then raise exception 'That style doesn’t exist'; end if;
  update zt_bots set color = coalesce(lower(p_color), color), style = coalesce(p_style, style) where owner_id = auth.uid();
  return zt_bot_get();
end $$;

-- oil your bot: once a day, uses one day from the can
create or replace function public.zt_bot_oil() returns jsonb
language plpgsql security definer set search_path = public as $$
declare b zt_bots;
begin
  perform zt_need_bot();
  perform zt_bot_get();
  select * into b from zt_bots where owner_id = auth.uid() for update;
  if b.oiled_at is not null and b.oiled_at > now() - interval '20 hours' then
    return jsonb_build_object('ok', false, 'reason', 'Already oiled today', 'oil_left', b.oil_left, 'oiled_at', b.oiled_at); end if;
  if b.oil_left <= 0 then return jsonb_build_object('ok', false, 'reason', 'Out of oil', 'oil_left', 0, 'oiled_at', b.oiled_at); end if;
  update zt_bots set oil_left = oil_left - 1, oiled_at = now(), xp = xp + 2 where owner_id = auth.uid() returning * into b;
  return jsonb_build_object('ok', true, 'oil_left', b.oil_left, 'oiled_at', b.oiled_at);
end $$;

-- a new can of oil: 30 more days, 150 aura (you can hold up to 3 cans)
create or replace function public.zt_bot_buy_oil() returns jsonb
language plpgsql security definer set search_path = public as $$
declare p zt_profiles; b zt_bots; price constant int := 150;
begin
  perform zt_need_bot();
  perform zt_bot_get();
  select * into b from zt_bots where owner_id = auth.uid() for update;
  if b.oil_left > 60 then return jsonb_build_object('ok', false, 'reason', 'Your shelf is full (3 cans max)'); end if;
  select * into p from zt_profiles where id = auth.uid() for update;
  if p.points < price then return jsonb_build_object('ok', false, 'reason', 'Not enough aura'); end if;
  update zt_profiles set points = points - price where id = p.id;
  update zt_bots set oil_left = oil_left + 30 where owner_id = auth.uid() returning * into b;
  perform zt_audit('bot_oil', jsonb_build_object('price', price));
  return jsonb_build_object('ok', true, 'oil_left', b.oil_left, 'balance', p.points - price);
end $$;
revoke all on function public.zt_bot_oil() from public, anon;
revoke all on function public.zt_bot_buy_oil() from public, anon;
revoke all on function public.zt_bot_look(text, text) from public, anon;
grant execute on function public.zt_bot_oil() to authenticated;
grant execute on function public.zt_bot_buy_oil() to authenticated;
grant execute on function public.zt_bot_look(text, text) to authenticated;

insert into public.zt_room_items (type, name, price, sort) values
  ('robo_dog', 'Robo dog', 1700, 88),
  ('snake_tank', 'Snake terrarium', 1800, 89),
  ('chameleon_tank', 'Chameleon terrarium', 1600, 90),
  ('bird_cage', 'Bird cage', 1200, 91)
on conflict (type) do update set name = excluded.name;
