-- 044: phone contacts (find your people by number; only hashes leave the phone) + social preview cache.
create table if not exists public.zt_social_cache (key text primary key, data jsonb not null, at timestamptz not null default now());
alter table public.zt_social_cache enable row level security; -- service role only (edge fn zt-social)

-- your phone number, stored only as a hash of its last 10 digits, and only if you opt in
create table if not exists public.zt_phone_ids (
  user_id uuid primary key references public.zt_profiles(id) on delete cascade,
  hash text not null check (hash ~ '^[0-9a-f]{64}$'),
  findable boolean not null default true,
  set_at timestamptz not null default now());
create index if not exists zt_phone_ids_hash on public.zt_phone_ids (hash) where findable;
alter table public.zt_phone_ids enable row level security;
drop policy if exists zt_phone_ids_own on public.zt_phone_ids;
create policy zt_phone_ids_own on public.zt_phone_ids for select to authenticated using (user_id = (select auth.uid()));

create table if not exists public.zt_contact_lookups (user_id uuid not null, at timestamptz not null default now(), n int not null);
create index if not exists zt_contact_lookups_user on public.zt_contact_lookups (user_id, at);
alter table public.zt_contact_lookups enable row level security;

create or replace function public.zt_phone_set(p_hash text, p_findable boolean default true) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_hash is null then delete from zt_phone_ids where user_id = auth.uid(); return; end if;
  if p_hash !~ '^[0-9a-f]{64}$' then raise exception 'Bad number'; end if;
  insert into zt_phone_ids (user_id, hash, findable) values (auth.uid(), p_hash, coalesce(p_findable, true))
  on conflict (user_id) do update set hash = excluded.hash, findable = excluded.findable, set_at = now();
end $$;

-- match up to 500 contact hashes; 2,000 lookups a day so nobody can sweep phone numbers
create or replace function public.zt_contacts_match(p_hashes text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); n int := coalesce(array_length(p_hashes, 1), 0); used int;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if n = 0 then return '[]'; end if;
  if n > 500 then raise exception 'Up to 500 contacts at a time'; end if;
  perform pg_advisory_xact_lock(hashtext('zt_contacts:' || me));
  select coalesce(sum(c.n), 0) into used from zt_contact_lookups c where c.user_id = me and c.at > now() - interval '1 day';
  if used + n > 2000 then raise exception 'That''s a lot of contacts. Try again tomorrow'; end if;
  insert into zt_contact_lookups (user_id, n) values (me, n);
  delete from zt_contact_lookups where at < now() - interval '2 days';
  return coalesce((
    select jsonb_agg(jsonb_build_object('hash', i.hash, 'id', p.id, 'handle', p.handle, 'name', p.display_name, 'avatar', p.avatar, 'color', p.color,
      'code', p.friend_code, 'friend', zt_is_friend(me, p.id)))
    from zt_phone_ids i join zt_profiles p on p.id = i.user_id
    where i.findable and i.user_id <> me and i.hash = any(p_hashes) and p.banned_at is null
      and not exists (select 1 from zt_blocks b where (b.user_id = p.id and b.blocked_id = me) or (b.user_id = me and b.blocked_id = p.id))
  ), '[]');
end $$;

revoke all on function public.zt_phone_set(text, boolean) from public, anon;
revoke all on function public.zt_contacts_match(text[]) from public, anon;
grant execute on function public.zt_phone_set(text, boolean) to authenticated;
grant execute on function public.zt_contacts_match(text[]) to authenticated;
