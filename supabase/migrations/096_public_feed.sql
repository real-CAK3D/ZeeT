-- The Feed: vibes can be Public (anyone on ZeeT sees them) or Gang only (like before).
-- Up to 4 photos per vibe (swipe through them), report a vibe, 3 reports hide it until staff look,
-- staff can hide or bring back any vibe.

alter table public.zt_vibes add column if not exists audience text not null default 'gang';
alter table public.zt_vibes drop constraint if exists zt_vibes_audience;
alter table public.zt_vibes add constraint zt_vibes_audience check (audience in ('gang', 'public'));
alter table public.zt_vibes add column if not exists images text[];
alter table public.zt_vibes add column if not exists hidden boolean not null default false;
create index if not exists zt_vibes_public on public.zt_vibes (created_at desc) where audience = 'public' and not hidden;

-- photos must be our own storage, 1 to 4 of them
create or replace function public.zt_own_media_urls(u text[]) returns boolean language sql immutable as $$
  select u is null or (cardinality(u) between 1 and 4
    and not exists (select 1 from unnest(u) x where x is null or x not like 'https://rmshsswlodfvdffnlqdy.supabase.co/storage/v1/object/public/%'))
$$;
alter table public.zt_vibes drop constraint if exists zt_vibes_images_own;
alter table public.zt_vibes add constraint zt_vibes_images_own check (public.zt_own_media_urls(images));
alter table public.zt_vibes drop constraint if exists zt_vibes_check;
alter table public.zt_vibes add constraint zt_vibes_check check (char_length(text) > 0 or image_url is not null or images is not null);

-- who can see a vibe: mine always; otherwise not hidden, nobody blocked anybody, and public or my gang
create or replace function public.zt_vibe_visible(p_owner uuid, p_audience text, p_hidden boolean)
returns boolean language sql stable security definer set search_path = public as $$
  select p_owner = auth.uid() or (not p_hidden and not zt_is_blocked(auth.uid(), p_owner)
    and (p_audience = 'public' or zt_is_friend(auth.uid(), p_owner)))
$$;
revoke execute on function public.zt_vibe_visible(uuid, text, boolean) from public, anon;
grant execute on function public.zt_vibe_visible(uuid, text, boolean) to authenticated;

create or replace function public.zt_can_see_vibe(p_vibe uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from zt_vibes v where v.id = p_vibe and zt_vibe_visible(v.user_id, v.audience, v.hidden))
$$;

drop policy if exists zt_vibes_read on public.zt_vibes;
create policy zt_vibes_read on public.zt_vibes for select to authenticated using (zt_vibe_visible(user_id, audience, hidden));
drop policy if exists zt_vibes_post on public.zt_vibes;
create policy zt_vibes_post on public.zt_vibes for insert to authenticated
  with check (user_id = auth.uid() and zt_restriction(auth.uid()) is null and like_count = 0 and reply_count = 0 and not hidden);

-- reports
create table if not exists public.zt_vibe_flags (
  vibe_id uuid not null references public.zt_vibes(id) on delete cascade,
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (vibe_id, user_id)
);
alter table public.zt_vibe_flags enable row level security;
-- no direct access; only through zt_flag_vibe

create or replace function public.zt_flag_vibe(p_vibe uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int; owner uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select user_id into owner from zt_vibes where id = p_vibe;
  if owner is null or not zt_can_see_vibe(p_vibe) then raise exception 'not found'; end if;
  if owner = auth.uid() then raise exception 'That''s your own vibe'; end if;
  insert into zt_vibe_flags(vibe_id, user_id) values (p_vibe, auth.uid()) on conflict do nothing;
  select count(*) into n from zt_vibe_flags where vibe_id = p_vibe;
  if n >= 3 then update zt_vibes set hidden = true where id = p_vibe; end if;
  return jsonb_build_object('flags', n, 'hidden', n >= 3);
end $$;
revoke execute on function public.zt_flag_vibe(uuid) from public, anon;
grant execute on function public.zt_flag_vibe(uuid) to authenticated;

-- staff: hide or bring back
create or replace function public.zt_vibe_mod(p_vibe uuid, p_hide boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not zt_has_perm('moderate_users') then raise exception 'You can''t moderate vibes'; end if;
  update zt_vibes set hidden = p_hide where id = p_vibe;
  if not p_hide then delete from zt_vibe_flags where vibe_id = p_vibe; end if;
end $$;
revoke execute on function public.zt_vibe_mod(uuid, boolean) from public, anon;
grant execute on function public.zt_vibe_mod(uuid, boolean) to authenticated;

-- staff can read hidden vibes so they can review them
drop policy if exists zt_vibes_staff_read on public.zt_vibes;
create policy zt_vibes_staff_read on public.zt_vibes for select to authenticated using (hidden and zt_has_perm('moderate_users'));
