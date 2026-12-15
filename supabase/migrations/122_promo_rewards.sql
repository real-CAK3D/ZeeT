-- v0.49: promotion rewards. OFF until an admin turns on Admin → Features → Promotion rewards
-- (zt_app_config.data.features.promo). Builds on the v0.10 invite system:
--  * a "real invite" = someone who joined with your friend link and became a real user
--    (invite_paid: username login + active on 3 days), OR someone who joined ZeeT Chat with your
--    personal Discord invite, linked a verified ZeeT account and is a real user too.
--  * 3 / 10 / 25 real invites unlock a tier: bonus Aura + a badge (claimed in the app).
--  * the 10+ tier also gets the 📣 Promoter role in ZeeT Chat.

create or replace function public.zt_promo_on() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (data->'features'->>'promo')::boolean from zt_app_config where id = 1), false) $$;
revoke all on function public.zt_promo_on() from public, anon, authenticated;

create table if not exists public.zt_discord_invites (
  code text primary key check (code ~ '^[A-Za-z0-9-]{2,32}$'),
  owner text not null check (owner ~ '^\d{15,22}$'),
  created_at timestamptz not null default now());
create index if not exists zt_discord_invites_owner on public.zt_discord_invites (owner);
alter table public.zt_discord_invites enable row level security;

create table if not exists public.zt_discord_joins (
  member text primary key check (member ~ '^\d{15,22}$'),  -- first join only counts
  inviter text not null check (inviter ~ '^\d{15,22}$'),
  joined_at timestamptz not null default now(),
  check (member <> inviter));
alter table public.zt_discord_joins enable row level security;

create table if not exists public.zt_promo_claims (
  user_id uuid not null references public.zt_profiles (id) on delete cascade,
  tier int not null check (tier in (3, 10, 25)),
  aura int not null,
  claimed_at timestamptz not null default now(),
  primary key (user_id, tier));
alter table public.zt_promo_claims enable row level security;
create policy zt_promo_claims_read on public.zt_promo_claims for select to authenticated using (user_id = auth.uid());

-- people who count for a profile (distinct): app invites that paid + real Discord invitees
create or replace function public.zt_promo_count(p_uid uuid) returns int language sql stable security definer set search_path = public as $$
  with me as (select discord_id from zt_profiles where id = p_uid and discord_verified),
  app as (select id from zt_profiles where invited_by = p_uid and invite_paid),
  dc as (
    select p.id from zt_discord_joins j
    join me on j.inviter = me.discord_id
    join zt_profiles p on p.discord_id = j.member and p.discord_verified
    where p.id <> p_uid and p.has_login and zt_active_days(p.id, null, null) >= 3
      and p.created_at >= j.joined_at - interval '1 day' -- new to ZeeT, not an existing user joining Discord
      and (p.invited_by is null or p.invited_by = p_uid))
  select count(*)::int from (select id from app union select id from dc) x $$;
revoke all on function public.zt_promo_count(uuid) from public, anon, authenticated;

create or replace function public.zt_promo_status() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  return jsonb_build_object('on', zt_promo_on(), 'count', zt_promo_count(auth.uid()),
    'claimed', coalesce((select jsonb_agg(tier) from zt_promo_claims where user_id = auth.uid()), '[]'),
    'discord', (select count(*) from zt_discord_joins j join zt_profiles p on p.discord_id = j.inviter and p.discord_verified where p.id = auth.uid()));
end $$;
revoke all on function public.zt_promo_status() from public, anon;
grant execute on function public.zt_promo_status() to authenticated;

create or replace function public.zt_promo_claim(p_tier int) returns jsonb language plpgsql security definer set search_path = public as $$
declare n int; v_aura int; v_badge text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if not zt_promo_on() then return jsonb_build_object('ok', false, 'why', 'off'); end if;
  if p_tier not in (3, 10, 25) then raise exception 'bad tier'; end if;
  n := zt_promo_count(auth.uid());
  if n < p_tier then return jsonb_build_object('ok', false, 'why', 'not_yet', 'count', n); end if;
  v_aura := case p_tier when 3 then 1500 when 10 then 5000 else 12000 end;
  v_badge := case p_tier when 3 then 'zeet-hype' when 10 then 'zeet-promoter' else 'zeet-ambassador' end;
  insert into zt_promo_claims (user_id, tier, aura) values (auth.uid(), p_tier, v_aura) on conflict do nothing;
  if not found then return jsonb_build_object('ok', false, 'why', 'claimed'); end if;
  update zt_profiles set points = points + v_aura where id = auth.uid();
  perform zt_award_badge(auth.uid(), v_badge, 'auto', null);
  return jsonb_build_object('ok', true, 'aura', v_aura, 'badge', v_badge);
end $$;
revoke all on function public.zt_promo_claim(int) from public, anon;
grant execute on function public.zt_promo_claim(int) to authenticated;

insert into public.zt_badges (key, name, art, description, votable, tradable, active, sort) values
  ('zeet-hype', 'Hype Starter', '/badges/c/hype.svg', 'Brought 3 real people to ZeeT', false, false, true, 6),
  ('zeet-promoter', 'Promoter', '/badges/c/promoter.svg', 'Brought 10 real people to ZeeT', false, false, true, 7),
  ('zeet-ambassador', 'ZeeT Ambassador', '/badges/c/ambassador.svg', 'Brought 25 real people to ZeeT', false, false, true, 8)
on conflict (key) do update set name = excluded.name, art = excluded.art, description = excluded.description;

-- bot side
create or replace function public.zt_bot_invite_code(p_key text, p_owner text, p_code text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  insert into zt_discord_invites (code, owner) values (p_code, p_owner) on conflict (code) do nothing;
end $$;

create or replace function public.zt_bot_join(p_key text, p_member text, p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare own text;
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  select owner into own from zt_discord_invites where code = p_code;
  if own is null or own = p_member then return jsonb_build_object('ok', false); end if;
  insert into zt_discord_joins (member, inviter) values (p_member, own) on conflict do nothing;
  return jsonb_build_object('ok', found, 'inviter', own);
end $$;

-- personal invite + progress for /invite
create or replace function public.zt_bot_promo(p_key text, p_discord text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  select id into uid from zt_profiles where discord_id = p_discord and discord_verified limit 1;
  return jsonb_build_object('on', zt_promo_on(), 'linked', uid is not null,
    'code', (select code from zt_discord_invites where owner = p_discord order by created_at desc limit 1),
    'joined', (select count(*) from zt_discord_joins where inviter = p_discord),
    'count', case when uid is null then 0 else zt_promo_count(uid) end,
    'claimed', coalesce((select jsonb_agg(tier) from zt_promo_claims where user_id = uid), '[]'));
end $$;

-- discord ids that hold the 10+ tier (for the 📣 Promoter role); empty while promo is off
create or replace function public.zt_bot_promoters(p_key text) returns text[]
language plpgsql security definer set search_path = public as $$
begin
  if not zt_bot_ok(p_key) then raise exception 'not allowed'; end if;
  if not zt_promo_on() then return '{}'; end if;
  return coalesce((select array_agg(p.discord_id) from zt_promo_claims c join zt_profiles p on p.id = c.user_id
    where c.tier = 10 and p.discord_verified and p.discord_id is not null), '{}');
end $$;

revoke all on function public.zt_bot_invite_code(text, text, text) from public, authenticated;
revoke all on function public.zt_bot_join(text, text, text) from public, authenticated;
revoke all on function public.zt_bot_promo(text, text) from public, authenticated;
revoke all on function public.zt_bot_promoters(text) from public, authenticated;
grant execute on function public.zt_bot_invite_code(text, text, text) to anon;
grant execute on function public.zt_bot_join(text, text, text) to anon;
grant execute on function public.zt_bot_promo(text, text) to anon;
grant execute on function public.zt_bot_promoters(text) to anon;
