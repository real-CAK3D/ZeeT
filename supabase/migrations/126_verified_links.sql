-- v0.51: proof that a social or gamer tag is really yours.
-- zt_links = what was proven (private). zt_profiles.verified = {"tiktok":"discord"} so everyone sees the mark.
-- method: discord | login | code | skin | staff (proof of ownership) or gang (friends say so, weaker).
create table if not exists public.zt_links (
  user_id uuid not null references public.zt_profiles (id) on delete cascade,
  platform text not null check (platform ~ '^[a-z]{1,20}$'),
  name text not null check (char_length(name) between 1 and 120),
  ext_id text check (char_length(ext_id) <= 200),
  method text not null check (method in ('discord', 'login', 'code', 'skin', 'staff', 'gang')),
  at timestamptz not null default now(),
  primary key (user_id, platform));
create index if not exists zt_links_platform on public.zt_links (platform, lower(name));
create table if not exists public.zt_link_checks (
  user_id uuid not null references public.zt_profiles (id) on delete cascade,
  platform text not null,
  name text not null check (char_length(name) <= 60),
  code text not null,
  state text not null default 'code' check (state in ('code', 'waiting')),
  at timestamptz not null default now(),
  primary key (user_id, platform));
create table if not exists public.zt_link_vouches (
  user_id uuid not null references public.zt_profiles (id) on delete cascade,
  platform text not null,
  by_id uuid not null references public.zt_profiles (id) on delete cascade,
  name text not null,
  at timestamptz not null default now(),
  primary key (user_id, platform, by_id));
create index if not exists zt_link_vouches_by on public.zt_link_vouches (by_id);
alter table public.zt_links enable row level security;
alter table public.zt_link_checks enable row level security;
alter table public.zt_link_vouches enable row level security;
create policy zt_links_mine on public.zt_links for select to authenticated using (user_id = (select auth.uid()));
create policy zt_link_checks_mine on public.zt_link_checks for select to authenticated using (user_id = (select auth.uid()));
create policy zt_link_vouches_mine on public.zt_link_vouches for select to authenticated using (by_id = (select auth.uid()));
revoke insert, update, delete on public.zt_links, public.zt_link_checks, public.zt_link_vouches from authenticated, anon;

alter table public.zt_profiles add column if not exists verified jsonb not null default '{}';

-- "@Name", "name " and "https://tiktok.com/@name/" are all the same person
create or replace function public.zt_link_norm(p_platform text, v text) returns text language sql immutable set search_path = public as $$
  select lower(case
    when p_platform = 'website' then split_part(regexp_replace(trim(v), '^(https?://)?(www\.)?', '', 'i'), '/', 1)
    when trim(v) ~* '^https?://' then ltrim(regexp_replace(regexp_replace(trim(v), '[?#].*$|/+$', '', 'g'), '^.*/', ''), '@')
    else ltrim(regexp_replace(v, '\s+', '', 'g'), '@') end)
$$;

create or replace function public.zt_links_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare t jsonb := coalesce(new.gamertags, '{}'); s jsonb := coalesce(new.socials, '[]'); ver jsonb := '{}'; l record; c record; here boolean;
begin
  if jsonb_typeof(t) <> 'object' then t := '{}'; end if;
  if jsonb_typeof(s) <> 'array' then s := '[]'; end if;
  for l in select * from zt_links where user_id = new.id loop
    here := t ? l.platform or exists (select 1 from jsonb_array_elements(s) e where e->>'id' = l.platform);
    if l.method = 'gang' then
      -- friends confirmed a name; change the name and it needs confirming again
      if zt_link_norm(l.platform, coalesce(t->>l.platform, '')) <> zt_link_norm(l.platform, l.name) then
        delete from zt_links where user_id = new.id and platform = l.platform; continue;
      end if;
    else
      if t ? l.platform then t := jsonb_set(t, array[l.platform], to_jsonb(l.name)); end if;
      -- one entry per proven platform, always the proven name
      select coalesce(jsonb_agg(case when e->>'id' = l.platform then jsonb_build_object('id', l.platform, 'handle', l.name) else e end order by o), '[]') into s
        from jsonb_array_elements(s) with ordinality x(e, o)
        where e->>'id' is distinct from l.platform or o = (select min(o2) from jsonb_array_elements(s) with ordinality y(e2, o2) where e2->>'id' = l.platform);
    end if;
    if here then ver := ver || jsonb_build_object(l.platform, l.method); end if;
  end loop;
  for c in select key p, value v from jsonb_each_text(t) union all select e->>'id', e->>'handle' from jsonb_array_elements(s) e loop
    if c.p is null or c.v is null or ver ? c.p then continue; end if;
    if exists (select 1 from zt_links k where k.platform = c.p and k.user_id <> new.id and k.method <> 'gang' and c.p <> 'steam'
        and zt_link_norm(c.p, k.name) = zt_link_norm(c.p, c.v)) then
      raise exception 'Someone already proved that % account is theirs. If it''s really yours, verify it.', initcap(c.p);
    end if;
  end loop;
  new.gamertags := t; new.socials := s; new.verified := ver;
  return new;
end $$;
create trigger zt_links_guard before insert or update of gamertags, socials on public.zt_profiles for each row execute function public.zt_links_guard();

-- writes a proven name. Only our own functions call this.
create or replace function public.zt_link_save(p_user uuid, p_platform text, p_name text, p_ext text, p_method text) returns void language plpgsql security definer set search_path = public as $$
declare n text := left(trim(p_name), 120); o record; social boolean := p_platform in ('instagram','tiktok','youtube','twitch','x','snapchat','spotify','soundcloud','github','threads','bluesky','pinterest','website');
begin
  if coalesce(n, '') = '' then raise exception 'No name'; end if;
  -- the newest proof wins: take it off anyone else
  delete from zt_links where platform = p_platform and user_id <> p_user and method <> 'gang'
    and (ext_id = p_ext or (p_platform <> 'steam' and zt_link_norm(p_platform, name) = zt_link_norm(p_platform, n)));
  if p_platform <> 'steam' then
    for o in select p.id from zt_profiles p where p.id <> p_user and (zt_link_norm(p_platform, p.gamertags->>p_platform) = zt_link_norm(p_platform, n)
        or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(p.socials) = 'array' then p.socials else '[]' end) e where e->>'id' = p_platform and zt_link_norm(p_platform, e->>'handle') = zt_link_norm(p_platform, n))) loop
      update zt_profiles p set
        gamertags = case when zt_link_norm(p_platform, p.gamertags->>p_platform) = zt_link_norm(p_platform, n) then p.gamertags - p_platform else p.gamertags end,
        socials = (select coalesce(jsonb_agg(e), '[]') from jsonb_array_elements(case when jsonb_typeof(p.socials) = 'array' then p.socials else '[]' end) e where not (e->>'id' = p_platform and zt_link_norm(p_platform, e->>'handle') = zt_link_norm(p_platform, n)))
        where p.id = o.id;
      perform zt_inbox_add(o.id, 'system', 'A name came off your profile', 'Someone proved the ' || initcap(p_platform) || ' account you listed is theirs. If it''s really yours, verify it in Settings.', null, null);
    end loop;
  end if;
  insert into zt_links (user_id, platform, name, ext_id, method) values (p_user, p_platform, n, left(p_ext, 200), p_method)
    on conflict (user_id, platform) do update set name = excluded.name, ext_id = excluded.ext_id, method = excluded.method, at = now();
  delete from zt_link_checks where user_id = p_user and platform = p_platform;
  if social then
    update zt_profiles set socials = case when exists (select 1 from jsonb_array_elements(socials) e where e->>'id' = p_platform) then socials
      else socials || jsonb_build_array(jsonb_build_object('id', p_platform, 'handle', n)) end where id = p_user;
  else
    update zt_profiles set gamertags = gamertags || jsonb_build_object(p_platform, n) where id = p_user;
  end if;
end $$;

-- "put this code on your profile"
create or replace function public.zt_link_start(p_platform text, p_name text) returns text language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); n text := ltrim(trim(p_name), '@'); c text;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if p_platform not in ('chesscom', 'minecraft', 'instagram', 'snapchat', 'threads', 'soundcloud', 'pinterest') then raise exception 'That one can''t be checked with a code'; end if;
  if n !~ '^[A-Za-z0-9._-]{2,40}$' then raise exception 'Type just the username, no link'; end if;
  select code into c from zt_link_checks where user_id = me and platform = p_platform and lower(name) = lower(n) and at > now() - interval '7 days';
  if c is not null then return c; end if;
  c := 'ZT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  insert into zt_link_checks (user_id, platform, name, code) values (me, p_platform, n, c)
    on conflict (user_id, platform) do update set name = excluded.name, code = excluded.code, state = 'code', at = now();
  return c;
end $$;
create or replace function public.zt_link_ready(p_platform text) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_platform not in ('instagram', 'snapchat', 'threads', 'soundcloud', 'pinterest') then raise exception 'That one checks itself'; end if;
  update zt_link_checks set state = 'waiting', at = now() where user_id = auth.uid() and platform = p_platform;
  if not found then raise exception 'Get a code first'; end if;
end $$;
create or replace function public.zt_link_queue() returns table (user_id uuid, who text, handle text, platform text, name text, code text, at timestamptz) language plpgsql stable security definer set search_path = public as $$
begin
  if not zt_has_perm('manage_reports') then raise exception 'not allowed'; end if;
  return query select c.user_id, p.display_name, p.handle, c.platform, c.name, c.code, c.at from zt_link_checks c join zt_profiles p on p.id = c.user_id
    where c.state = 'waiting' and p.banned_at is null order by c.at limit 100;
end $$;
create or replace function public.zt_link_decide(p_user uuid, p_platform text, p_code text, p_ok boolean) returns void language plpgsql security definer set search_path = public as $$
declare c zt_link_checks;
begin
  if not zt_has_perm('manage_reports') then raise exception 'not allowed'; end if;
  if p_user = auth.uid() then raise exception 'Someone else on staff has to check yours'; end if;
  select * into c from zt_link_checks where user_id = p_user and platform = p_platform and code = p_code and state = 'waiting';
  if not found then raise exception 'That one changed or was already handled'; end if;
  if p_ok then
    perform zt_link_save(p_user, p_platform, c.name, null, 'staff');
    perform zt_inbox_add(p_user, 'system', initcap(p_platform) || ' verified', 'You''re good. You can take the code off your profile now.', null, null);
  else
    update zt_link_checks set state = 'code' where user_id = p_user and platform = p_platform;
    perform zt_inbox_add(p_user, 'system', 'Couldn''t verify your ' || initcap(p_platform), 'We didn''t see the code on @' || c.name || '. Check the spelling, put ' || c.code || ' on the profile and send it again.', null, null);
  end if;
end $$;

-- no way to look these up anywhere, so two of your gang say "yep, that's them"
create or replace function public.zt_link_vouch(p_user uuid, p_platform text) returns int language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); n text; k int;
begin
  if me is null or me = p_user or not zt_is_friend(me, p_user) then raise exception 'Only their gang can confirm this'; end if;
  if p_platform not in ('switch', 'riot', 'activision', 'ea', 'ubisoft', 'battlenet') then raise exception 'That one can be verified for real'; end if;
  if exists (select 1 from zt_profiles where id = me and (banned_at is not null or created_at > now() - interval '3 days')) then raise exception 'Your account is too new to confirm people'; end if;
  select gamertags->>p_platform into n from zt_profiles where id = p_user;
  if coalesce(n, '') = '' then raise exception 'They took that off their profile'; end if;
  insert into zt_link_vouches (user_id, platform, by_id, name) values (p_user, p_platform, me, zt_link_norm(p_platform, n))
    on conflict (user_id, platform, by_id) do update set name = excluded.name, at = now();
  select count(*) into k from zt_link_vouches v where v.user_id = p_user and v.platform = p_platform and v.name = zt_link_norm(p_platform, n) and zt_is_friend(v.by_id, p_user);
  if k >= 2 and not exists (select 1 from zt_links where user_id = p_user and platform = p_platform) then
    insert into zt_links (user_id, platform, name, method) values (p_user, p_platform, n, 'gang');
    update zt_profiles set gamertags = gamertags where id = p_user;
  end if;
  return k;
end $$;
create or replace function public.zt_link_drop(p_platform text) returns void language plpgsql security definer set search_path = public as $$
begin
  delete from zt_links where user_id = auth.uid() and platform = p_platform;
  delete from zt_link_checks where user_id = auth.uid() and platform = p_platform;
  update zt_profiles set gamertags = gamertags where id = auth.uid();
end $$;

revoke all on function public.zt_links_guard(), public.zt_link_save(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.zt_link_save(uuid, text, text, text, text) to service_role;
revoke all on function public.zt_link_start(text, text), public.zt_link_ready(text), public.zt_link_queue(), public.zt_link_decide(uuid, text, text, boolean), public.zt_link_vouch(uuid, text), public.zt_link_drop(text) from public, anon;
grant execute on function public.zt_link_start(text, text), public.zt_link_ready(text), public.zt_link_queue(), public.zt_link_decide(uuid, text, text, boolean), public.zt_link_vouch(uuid, text), public.zt_link_drop(text) to authenticated;
