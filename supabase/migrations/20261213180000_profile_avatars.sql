-- Profile photos for the signed-in shell (student, staff, admin).
--
-- 1. profiles.avatar_url holds a public URL to the latest uploaded photo.
-- 2. A public "avatars" bucket stores one file per account under the auth uid.
--    Uploads are limited to 2 MB of jpeg/png/webp. Anyone with the URL can
--    view a photo, but the profiles table itself stays protected by RLS, so
--    URLs are only handed out to the owner and NEAP staff.

alter table public.profiles
    add column if not exists avatar_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'avatars',
    'avatars',
    true,
    2097152, -- 2 MB
    array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
    set public = true,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

-- Public read for the bucket (downloads also work through the public URL).
drop policy if exists avatars_public_read on storage.objects;
create policy avatars_public_read on storage.objects
    for select
    using (bucket_id = 'avatars');

-- Object path convention: {auth.uid()}/avatar.{ext}
drop policy if exists avatars_owner_upload on storage.objects;
create policy avatars_owner_upload on storage.objects
    for insert to authenticated
    with check (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists avatars_owner_update on storage.objects;
create policy avatars_owner_update on storage.objects
    for update to authenticated
    using (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = auth.uid()::text
    )
    with check (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists avatars_owner_delete on storage.objects;
create policy avatars_owner_delete on storage.objects
    for delete to authenticated
    using (
        bucket_id = 'avatars'
        and (storage.foldername(name))[1] = auth.uid()::text
    );
