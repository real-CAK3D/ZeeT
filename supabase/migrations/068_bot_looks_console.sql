-- v0.29: your bot's look (color + one of 5 styles), socials on the visit card, and the ZeeT Station becomes a shop item.
alter table public.zt_bots add column if not exists color text, add column if not exists style text;
do $$ begin
  alter table public.zt_bots add constraint zt_bots_color_check check (color is null or color ~ '^#[0-9a-f]{6}$');
  alter table public.zt_bots add constraint zt_bots_style_check check (style is null or style in ('classic', 'bubble', 'blocky', 'kitty', 'astro'));
exception when duplicate_object then null; end $$;

create or replace function public.zt_bot_look(p_color text, p_style text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform zt_need_bot();
  perform zt_bot_get();
  if p_color is not null and lower(p_color) !~ '^#[0-9a-f]{6}$' then raise exception 'That color doesn’t work'; end if;
  if p_style is not null and p_style not in ('classic', 'bubble', 'blocky', 'kitty', 'astro') then raise exception 'That style doesn’t exist'; end if;
  update zt_bots set color = coalesce(lower(p_color), color), style = coalesce(p_style, style) where owner_id = auth.uid();
  return zt_bot_get();
end $$;
revoke all on function public.zt_bot_look(text, text) from public, anon;
grant execute on function public.zt_bot_look(text, text) to authenticated;

create or replace function public.zt_bot_room_visit(p_owner uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not zt_botroom_can(p_owner) then jsonb_build_object('ok', false, 'reason', 'You can only visit your gang''s Bot Rooms')
  else (select jsonb_build_object('ok', true, 'id', p.id, 'name', p.display_name, 'color', p.color, 'bought_at', h.bought_at, 'layout', coalesce(h.layout, '{}'::jsonb),
          'socials', coalesce(p.socials, '[]'::jsonb),
          'bot', jsonb_build_object('name', coalesce(nullif(b.name, ''), p.display_name || '''s Bot'), 'face', coalesce(b.face, 'bot'), 'vibe', coalesce(b.vibe, 'hype'),
                                    'color', b.color, 'style', coalesce(b.style, 'classic')))
        from zt_profiles p join zt_bot_home h on h.owner_id = p.id left join zt_bots b on b.owner_id = p.id where p.id = p_owner) end
$$;

-- the ZeeT Station: now 1,500 aura in the shop. Everyone who already has a Bot Room keeps theirs free.
insert into public.zt_room_owned (user_id, type, paid) select owner_id, 'game_console', 0 from public.zt_bot_home on conflict do nothing;
update public.zt_room_items set price = 1500, name = 'ZeeT Station' where type = 'game_console';
