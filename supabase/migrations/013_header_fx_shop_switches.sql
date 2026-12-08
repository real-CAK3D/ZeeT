-- ===== ZeeT 013: animated profile headers + shop on/off switches =====
-- Header animations are a new flair slot. Every shop item gets an `active` switch so the
-- owner can hide an item (people who already bought it keep it) and can change prices.

alter table public.zt_shop_items drop constraint if exists zt_shop_items_slot_check;
alter table public.zt_shop_items add constraint zt_shop_items_slot_check
  check (slot in ('frame','avatar_fx','name_color','name_fx','title','card_fx','entrance','bubble','header_fx'));
alter table public.zt_shop_items add column if not exists active boolean not null default true;

insert into public.zt_shop_items (id, slot, name, price, tier, req_streak) values
  ('hd_waves', 'header_fx', 'Gradient waves', 250000, 'legendary', null),
  ('hd_topo', 'header_fx', 'Topography', 300000, 'legendary', null),
  ('hd_scanner', 'header_fx', 'Scanner', 350000, 'legendary', null),
  ('hd_sliced', 'header_fx', 'Sliced waves', 400000, 'legendary', null),
  ('hd_plasma', 'header_fx', 'Plasma wave', 500000, 'legendary', null),
  ('hd_threads', 'header_fx', 'Web threads', 600000, 'legendary', null),
  ('hd_ghost', 'header_fx', 'Ghost fibers', 750000, 'mythic', null),
  ('hd_molten', 'header_fx', 'Molten metal', 1000000, 'mythic', null),
  ('hd_ferro', 'header_fx', 'Ferrofluid', 1250000, 'mythic', null),
  ('hd_aero', 'header_fx', 'Aero shards', 1500000, 'mythic', null)
on conflict (id) do update set slot = excluded.slot, name = excluded.name, price = excluded.price, tier = excluded.tier;

-- buying checks the switch
create or replace function public.zt_buy_item(p_item text)
returns jsonb language plpgsql security definer set search_path = public as $$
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
  if p.points < it.price then return jsonb_build_object('ok', false, 'reason', 'Not enough points'); end if;
  insert into zt_owned(user_id, item_id) values (auth.uid(), p_item);
  update zt_profiles set points = points - it.price, flair_value = flair_value + it.price,
    flair = jsonb_set(flair, array[it.slot], to_jsonb(it.id))
  where id = auth.uid();
  return jsonb_build_object('ok', true, 'balance', p.points - it.price);
end $$;

-- staff with "Manage the app" turn items on/off and set prices (logged)
create or replace function public.zt_set_shop_item(p_id text, p_active boolean default null, p_price int default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not zt_has_perm('manage_app') then raise exception 'Not allowed'; end if;
  if p_price is not null and p_price <= 0 then raise exception 'Price must be above 0'; end if;
  update zt_shop_items set active = coalesce(p_active, active), price = coalesce(p_price, price) where id = p_id;
  if not found then raise exception 'Unknown item'; end if;
  perform zt_audit('shop.item', jsonb_build_object('item', p_id, 'active', p_active, 'price', p_price));
end $$;

revoke execute on function public.zt_buy_item, public.zt_set_shop_item from anon, public;
grant execute on function public.zt_buy_item, public.zt_set_shop_item to authenticated;
