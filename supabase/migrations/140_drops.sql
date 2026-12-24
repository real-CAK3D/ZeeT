-- v0.58 Drops: leave a drawing, note or photo on a gang member's home screen widget (Android app).
-- Every drop is one picture (notes and captions are drawn into it in the browser), kept 7 days.
-- Sending: zt_drop_send (gang only, never blocked people, 40 a day). A new drop -> pg_net -> zt-drop
-- edge function -> Firebase push to each linked phone -> the widget fetches it with its own key.

create table if not exists public.zt_drops (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references public.zt_profiles(id) on delete cascade,
  to_id uuid not null references public.zt_profiles(id) on delete cascade,
  kind text not null check (kind in ('draw', 'note', 'photo')),
  img text not null,              -- path in the private zt-drops bucket: <from_id>/<uuid>.webp
  caption text check (char_length(caption) <= 140),
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
create index if not exists zt_drops_to on public.zt_drops (to_id, created_at desc);
create index if not exists zt_drops_from on public.zt_drops (from_id, created_at desc);
alter table public.zt_drops enable row level security;
drop policy if exists zt_drops_sel on public.zt_drops;
create policy zt_drops_sel on public.zt_drops for select to authenticated using (to_id = auth.uid() or from_id = auth.uid());
drop policy if exists zt_drops_del on public.zt_drops;
create policy zt_drops_del on public.zt_drops for delete to authenticated using (to_id = auth.uid() or from_id = auth.uid());

-- people can turn drops off
alter table public.zt_profiles add column if not exists drops_off boolean not null default false;

-- private pictures: you upload into your own folder; you can view ones you sent or got
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('zt-drops', 'zt-drops', false, 1500000, array['image/webp', 'image/jpeg', 'image/png'])
  on conflict (id) do nothing;
drop policy if exists zt_drops_up on storage.objects;
create policy zt_drops_up on storage.objects for insert to authenticated
  with check (bucket_id = 'zt-drops' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists zt_drops_view on storage.objects;
create policy zt_drops_view on storage.objects for select to authenticated
  using (bucket_id = 'zt-drops' and ((storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.zt_drops d where d.img = name and d.to_id = auth.uid())));

-- linked phones (widgets): key_hash = sha256 of the phone's own key, fcm = its Firebase push token
create table if not exists public.zt_drop_devices (
  key_hash text primary key,
  user_id uuid not null references public.zt_profiles(id) on delete cascade,
  fcm text,
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
create index if not exists zt_drop_devices_user on public.zt_drop_devices (user_id);
alter table public.zt_drop_devices enable row level security; -- no policies: functions only
create table if not exists public.zt_drop_codes (code text primary key, user_id uuid not null, expires_at timestamptz not null default now() + interval '10 minutes');
alter table public.zt_drop_codes enable row level security;

-- Firebase settings for the zt-drop function (service role only, filled once)
create table if not exists public.zt_fcm_cfg (id int primary key check (id = 1), sa jsonb);
alter table public.zt_fcm_cfg enable row level security;
insert into public.zt_fcm_cfg (id) values (1) on conflict do nothing;

-- send a drop to one or more of your gang (max 10 at once, 40 a day)
create or replace function public.zt_drop_send(p_to uuid[], p_kind text, p_img text, p_caption text default null)
returns int language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t uuid; n int := 0;
begin
  if me is null then raise exception 'not signed in'; end if;
  if zt_restriction(me) in ('ban', 'timeout') then raise exception 'you can''t send drops right now'; end if;
  if p_kind not in ('draw', 'note', 'photo') then raise exception 'bad drop'; end if;
  if p_img is null or split_part(p_img, '/', 1) <> me::text then raise exception 'bad picture'; end if;
  if coalesce(array_length(p_to, 1), 0) = 0 or array_length(p_to, 1) > 10 then raise exception 'pick 1 to 10 people'; end if;
  if (select count(*) from zt_drops where from_id = me and created_at > now() - interval '1 day') + array_length(p_to, 1) > 40
    then raise exception 'that''s 40 drops today, chill till tomorrow'; end if;
  foreach t in array p_to loop
    if t <> me and zt_is_friend(me, t) and not zt_is_blocked(me, t)
       and not coalesce((select drops_off from zt_profiles where id = t), false) then
      insert into zt_drops (from_id, to_id, kind, img, caption) values (me, t, p_kind, p_img, nullif(left(trim(p_caption), 140), ''));
      perform zt_queue_push(t, 'dm', (select display_name from zt_profiles where id = me),
        case p_kind when 'draw' then 'Left you a drawing' when 'photo' then 'Left you a photo' else 'Left you a note' end,
        'drop-' || me, '/?drops=1');
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- new drop -> wake the person's widgets
create or replace function public.zt_drop_wake() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from zt_drop_devices where user_id = new.to_id and fcm is not null) then
    perform net.http_post(
      url := 'https://rmshsswlodfvdffnlqdy.supabase.co/functions/v1/zt-drop',
      body := jsonb_build_object('wake', new.to_id),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-secret', (select hook_secret from zt_push_keys where id = 1)),
      timeout_milliseconds := 8000);
  end if;
  return new;
end $$;
drop trigger if exists zt_drop_wake on public.zt_drops;
create trigger zt_drop_wake after insert on public.zt_drops for each row execute function public.zt_drop_wake();

-- linking a phone's widget: the app makes a one-time code, the phone trades it (plus its push token) for its own key
create or replace function public.zt_drop_handoff() returns text
language plpgsql security definer set search_path = public as $$
declare c text := encode(extensions.gen_random_bytes(18), 'hex');
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from zt_drop_codes where expires_at < now() or user_id = auth.uid();
  insert into zt_drop_codes (code, user_id) values (c, auth.uid());
  return c;
end $$;

create or replace function public.zt_drop_redeem(p_code text, p_fcm text) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid; k text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  delete from zt_drop_codes where code = p_code and expires_at > now() returning user_id into uid;
  if uid is null then raise exception 'code expired, tap Set up widget in ZeeT again'; end if;
  delete from zt_drop_devices where fcm = p_fcm; -- same phone linked again (maybe as someone else)
  delete from zt_drop_devices where key_hash in (select key_hash from zt_drop_devices where user_id = uid order by last_at desc offset 2); -- 3 phones max
  insert into zt_drop_devices (key_hash, user_id, fcm) values (encode(extensions.digest(k, 'sha256'), 'hex'), uid, nullif(p_fcm, ''));
  return k;
end $$;

-- the phone got a new push token
create or replace function public.zt_drop_token(p_key text, p_fcm text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update zt_drop_devices set fcm = nullif(p_fcm, ''), last_at = now() where key_hash = encode(extensions.digest(p_key, 'sha256'), 'hex');
  return found;
end $$;

create or replace function public.zt_drop_unlink(p_key text) returns void
language sql security definer set search_path = public as $$
  delete from zt_drop_devices where key_hash = encode(extensions.digest(p_key, 'sha256'), 'hex') $$;

revoke all on function public.zt_drop_send(uuid[], text, text, text), public.zt_drop_wake(), public.zt_drop_handoff(),
  public.zt_drop_redeem(text, text), public.zt_drop_token(text, text), public.zt_drop_unlink(text) from public, anon, authenticated;
grant execute on function public.zt_drop_send(uuid[], text, text, text), public.zt_drop_handoff() to authenticated;
grant execute on function public.zt_drop_redeem(text, text), public.zt_drop_token(text, text), public.zt_drop_unlink(text) to anon, authenticated;

select cron.schedule('zt-drop-codes', '23 * * * *', $$delete from public.zt_drop_codes where expires_at < now()$$);
-- old drops: the zt-drop function deletes their pictures, then the rows
select cron.schedule('zt-drop-tidy', '41 4 * * *', $$select net.http_post(
  url := 'https://rmshsswlodfvdffnlqdy.supabase.co/functions/v1/zt-drop',
  body := '{"tidy":true}'::jsonb,
  headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-secret', (select hook_secret from public.zt_push_keys where id = 1)))$$);

-- people turn drops on/off themselves (profile columns are granted one by one)
grant update (drops_off) on public.zt_profiles to authenticated;

-- pictures nobody has a drop for anymore (deleted from inboxes, removed accounts): the nightly tidy removes them
create or replace function public.zt_drop_orphans() returns setof text
language sql stable security definer set search_path = public, storage as $$
  select o.name from storage.objects o
  where o.bucket_id = 'zt-drops' and o.created_at < now() - interval '1 hour'
    and not exists (select 1 from public.zt_drops d where d.img = o.name)
  limit 1000 $$;
revoke all on function public.zt_drop_orphans() from public, anon, authenticated;
grant execute on function public.zt_drop_orphans() to service_role;
