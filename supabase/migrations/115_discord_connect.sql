-- Connect Discord: the Discord ID now comes only from a real Discord sign-in (checked by the
-- zt-discord edge function), so nobody can type in someone else's ID any more.
alter table public.zt_profiles add column if not exists discord_verified boolean not null default false;
alter table public.zt_profiles add column if not exists discord_name text;
alter table public.zt_profiles drop constraint if exists zt_profiles_discord_name_len;
alter table public.zt_profiles add constraint zt_profiles_discord_name_len check (discord_name is null or length(discord_name) <= 64);

-- the app can't write these itself any more (the edge function does, with the service role)
revoke update (discord_id) on public.zt_profiles from authenticated, anon;

-- the one typed ID already linked was the owner's own account (ZeeT Bot saw it in ZeeT Chat)
update public.zt_profiles set discord_verified = true where discord_id is not null and handle = 'cak3d';
-- any other typed IDs are dropped: those people tap Connect Discord
update public.zt_profiles set discord_id = null where discord_id is not null and not discord_verified;

-- Disconnect: clear the link and anything that came from Discord
create or replace function public.zt_discord_unlink()
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'sign in'; end if;
  update public.zt_profiles set
    discord_id = null, discord_verified = false, discord_name = null, presence_at = null,
    game = case when game->>'source' = 'discord' then null else game end,
    listening = case when listening->>'source' = 'discord' then null else listening end,
    streaming = case when streaming->>'source' = 'discord' then null else streaming end
  where id = auth.uid();
end $$;
revoke all on function public.zt_discord_unlink() from public, anon;
grant execute on function public.zt_discord_unlink() to authenticated;

-- ZeeT Bot only follows verified links
create or replace function public.zt_bot_linked(p_key text)
returns setof text
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  return query select distinct p.discord_id from public.zt_profiles p
    where p.discord_verified and p.discord_id ~ '^[0-9]{17,20}$';
end $$;
