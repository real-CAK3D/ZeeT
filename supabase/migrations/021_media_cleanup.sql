-- Let people list (and so delete) their own uploads in zeet-media.
-- The bucket is public for reading files by URL, but the storage API's list()
-- and remove() also need a SELECT policy. Without it, "Delete account" could
-- not find the person's avatar, banner, stickers or bug screenshots.
create policy zt_media_sel_own on storage.objects for select to authenticated
  using (bucket_id = 'zeet-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
