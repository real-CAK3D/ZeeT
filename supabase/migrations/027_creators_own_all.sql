-- Creators own every Swag shop item for free, including items added later.
create or replace function public.zt_is_creator(p_uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from zt_role_members m join zt_roles r on r.id = m.role_id where m.user_id = p_uid and r.key = 'creator')
$$;
revoke execute on function public.zt_is_creator(uuid) from public, anon;
grant execute on function public.zt_is_creator(uuid) to authenticated;

create or replace function public.zt_creator_gets_all() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'zt_role_members' then
    if exists (select 1 from zt_roles where id = new.role_id and key = 'creator') then
      insert into zt_owned (user_id, item_id) select new.user_id, i.id from zt_shop_items i on conflict do nothing;
    end if;
  else
    insert into zt_owned (user_id, item_id)
    select m.user_id, new.id from zt_role_members m join zt_roles r on r.id = m.role_id where r.key = 'creator'
    on conflict do nothing;
  end if;
  return new;
end $$;
revoke execute on function public.zt_creator_gets_all() from public, anon, authenticated;
drop trigger if exists zt_creator_gets_all on public.zt_role_members;
create trigger zt_creator_gets_all after insert on public.zt_role_members for each row execute function public.zt_creator_gets_all();
drop trigger if exists zt_creator_gets_all on public.zt_shop_items;
create trigger zt_creator_gets_all after insert on public.zt_shop_items for each row execute function public.zt_creator_gets_all();

-- creators who already exist
insert into zt_owned (user_id, item_id)
select m.user_id, i.id from zt_role_members m join zt_roles r on r.id = m.role_id cross join zt_shop_items i where r.key = 'creator'
on conflict do nothing;
