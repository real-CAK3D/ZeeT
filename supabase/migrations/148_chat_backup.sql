-- v0.61 Chat backup: DMs live on the phone, so a lost phone used to mean lost chats.
-- The app locks everything (AES-256) with a random key before uploading, and that key is itself locked with a
-- backup password only the person knows. What sits here can't be read by staff or by anyone holding the database.
-- Files, all in the private zt-backup bucket:
--   <user>/d/<phone>/<yyyy-mm>.bin  that phone's messages for one month (each phone writes only its own folder)
--   <user>/d/<phone>/meta.bin       when it last ran, and chats deleted on that phone
--   <user>/m/<hash>.bin             one photo / voice note / sticker, uploaded once
create table if not exists public.zt_backups (
  user_id uuid primary key references public.zt_profiles(id) on delete cascade default auth.uid(),
  id uuid not null unique default gen_random_uuid(),   -- changes when a backup is started over
  salt text not null check (char_length(salt) between 16 and 64),
  iter int not null check (iter between 300000 and 5000000),
  wrapped text not null check (char_length(wrapped) between 40 and 200),
  bytes bigint not null default 0 check (bytes >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz                                -- last finished backup
);
alter table public.zt_backups enable row level security;
revoke all on public.zt_backups from anon, authenticated;
grant select, delete on public.zt_backups to authenticated;
grant insert (salt, iter, wrapped) on public.zt_backups to authenticated;
grant update (salt, iter, wrapped, bytes, updated_at) on public.zt_backups to authenticated;
drop policy if exists zt_backups_own on public.zt_backups;
create policy zt_backups_own on public.zt_backups for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('zt-backup', 'zt-backup', false, 6291456, array['application/octet-stream'])
  on conflict (id) do nothing;

-- room left? (60 MB a person; the app stops adding photos at 50 so messages always fit) and backup is on
create or replace function public.zt_backup_ok() returns boolean
language sql stable security definer set search_path = public, storage as $$
  select exists (select 1 from public.zt_backups where user_id = auth.uid())
    and coalesce((select sum((metadata->>'size')::bigint) from storage.objects
      where bucket_id = 'zt-backup' and name like auth.uid()::text || '/%'), 0) < 60 * 1024 * 1024 $$;
revoke all on function public.zt_backup_ok() from public, anon;
grant execute on function public.zt_backup_ok() to authenticated;

drop policy if exists zt_backup_sel on storage.objects;
create policy zt_backup_sel on storage.objects for select to authenticated
  using (bucket_id = 'zt-backup' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists zt_backup_ins on storage.objects;
create policy zt_backup_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'zt-backup' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.zt_backup_ok()));
drop policy if exists zt_backup_upd on storage.objects;
create policy zt_backup_upd on storage.objects for update to authenticated
  using (bucket_id = 'zt-backup' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'zt-backup' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.zt_backup_ok()));
drop policy if exists zt_backup_del on storage.objects;
create policy zt_backup_del on storage.objects for delete to authenticated
  using (bucket_id = 'zt-backup' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- files left behind (backup turned off mid-delete, account removed): the nightly zt-drop tidy deletes them
create or replace function public.zt_backup_orphans() returns setof text
language sql stable security definer set search_path = public, storage as $$
  select o.name from storage.objects o
  where o.bucket_id = 'zt-backup' and o.created_at < now() - interval '1 hour'
    and not exists (select 1 from public.zt_backups b where b.user_id::text = split_part(o.name, '/', 1))
  limit 1000 $$;
revoke all on function public.zt_backup_orphans() from public, anon, authenticated;
grant execute on function public.zt_backup_orphans() to service_role;
