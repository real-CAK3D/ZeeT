-- Discord-style custom status (applied as zt_034_presence; zt_active_status later set VOLATILE,
-- execute revoked from public/anon and granted to authenticated).
-- One live status + up to 3 saved presets that switch on/off by time. Times are unix milliseconds.
-- Status: {id, emoji, text, kind: plain|until|countdown, at, busy, start, end}
-- zt_call_start (from 032) now refuses straight away when the person's active status is busy.
alter table public.zt_profiles add column if not exists presence jsonb;
alter table public.zt_profiles drop constraint if exists zt_presence_size;
alter table public.zt_profiles add constraint zt_presence_size check (presence is null or (pg_column_size(presence) < 4000 and jsonb_array_length(coalesce(presence->'presets', '[]'::jsonb)) <= 3));
grant update (presence) on public.zt_profiles to authenticated;
-- see the live database for the full zt_active_status and zt_call_start bodies
