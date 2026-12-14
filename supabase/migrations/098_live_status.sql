-- Now playing gets a third thing: streaming (from Discord "Streaming", or set by hand with a link).
-- np_ignore: Discord apps you said are not games (like a work timer), so they never show as "Playing".
-- Vibes can carry a live status snapshot ("listening to X", "playing Y", "live on Twitch").
alter table public.zt_profiles add column if not exists streaming jsonb;
alter table public.zt_profiles add column if not exists show_streaming boolean not null default true;
alter table public.zt_profiles add column if not exists np_ignore text[] not null default '{}';
alter table public.zt_profiles drop constraint if exists zt_profiles_streaming_size;
alter table public.zt_profiles add constraint zt_profiles_streaming_size check (streaming is null or pg_column_size(streaming) < 1500);
alter table public.zt_profiles drop constraint if exists zt_profiles_np_ignore_size;
alter table public.zt_profiles add constraint zt_profiles_np_ignore_size check (cardinality(np_ignore) <= 50);
grant update (streaming, show_streaming, np_ignore) on public.zt_profiles to authenticated;

alter table public.zt_vibes add column if not exists live jsonb;
alter table public.zt_vibes drop constraint if exists zt_vibes_live_size;
alter table public.zt_vibes add constraint zt_vibes_live_size check (live is null or (jsonb_typeof(live) = 'object' and pg_column_size(live) < 1500));
-- a vibe can be just a live status
alter table public.zt_vibes drop constraint if exists zt_vibes_check;
alter table public.zt_vibes add constraint zt_vibes_check check (char_length(text) > 0 or image_url is not null or images is not null or live is not null);
