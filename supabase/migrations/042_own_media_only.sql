-- 042: pictures must come from ZeeT's own storage (or be inline), so nobody can set an
-- avatar/header/vibe image on an outside site that logs the IP of everyone who views it.
-- Map avatars must use one of the 4 art styles the app knows (an unknown one crashed the map).
alter table public.zt_profiles drop constraint if exists zt_profiles_avatar_own;
alter table public.zt_profiles add constraint zt_profiles_avatar_own check (avatar_url is null or avatar_url like 'https://rmshsswlodfvdffnlqdy.supabase.co/storage/v1/object/public/%' or avatar_url like 'data:image/%');
alter table public.zt_profiles drop constraint if exists zt_profiles_header_own;
alter table public.zt_profiles add constraint zt_profiles_header_own check (header_url is null or header_url like 'https://rmshsswlodfvdffnlqdy.supabase.co/storage/v1/object/public/%' or header_url like 'data:image/%');
alter table public.zt_vibes drop constraint if exists zt_vibes_image_own;
alter table public.zt_vibes add constraint zt_vibes_image_own check (image_url is null or image_url like 'https://rmshsswlodfvdffnlqdy.supabase.co/storage/v1/object/public/%');
alter table public.zt_profiles drop constraint if exists zt_profiles_map_avatar_style;
alter table public.zt_profiles add constraint zt_profiles_map_avatar_style check (map_avatar is null or map_avatar->>'style' is null or map_avatar->>'style' in ('lorelei', 'notionists', 'open-peeps', 'pixel-art'));
