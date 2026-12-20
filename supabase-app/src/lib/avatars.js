import { supabase } from '@/lib/supabase';

const AVATAR_BUCKET = 'avatars';
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function extensionFor(type) {
    if (type === 'image/png') return 'png';
    if (type === 'image/webp') return 'webp';
    return 'jpg';
}

/**
 * Upload a profile photo to the public "avatars" bucket and point
 * profiles.avatar_url at it. The version query busts the CDN cache when the
 * same file name is replaced.
 */
export async function uploadAvatar(userId, file) {
    if (!supabase) throw new Error('Supabase is not configured.');
    if (!userId) throw new Error('Sign in again before uploading a photo.');
    if (!file) throw new Error('Choose a photo first.');
    if (!AVATAR_TYPES.includes(file.type)) {
        throw new Error('Please choose a JPG, PNG or WebP photo.');
    }
    if (file.size > MAX_AVATAR_BYTES) {
        throw new Error('The photo must be 2 MB or smaller.');
    }

    const path = `${userId}/avatar.${extensionFor(file.type)}`;
    const { error: uploadError } = await supabase.storage
        .from(AVATAR_BUCKET)
        .upload(path, file, { contentType: file.type, upsert: true, cacheControl: '3600' });
    if (uploadError) {
        throw new Error(
            /bucket not found/i.test(uploadError.message)
                ? 'Photo uploads are not enabled yet. Ask the NEAP Office to run the avatars migration.'
                : 'Photo upload failed. Check your connection and try again.',
        );
    }

    const { data: publicUrl } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path);
    const url = `${publicUrl.publicUrl}?v=${Date.now()}`;

    const { error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_url: url })
        .eq('id', userId);
    if (updateError) throw new Error('Photo saved, but your profile could not be updated. Refresh the page and try again.');

    return url;
}

/**
 * Clear the profile photo and clean up this account's stored files. A failed
 * cleanup never blocks the visible change.
 */
export async function removeAvatar(userId) {
    if (!supabase) throw new Error('Supabase is not configured.');
    if (!userId) throw new Error('Sign in again before removing your photo.');

    const { error } = await supabase
        .from('profiles')
        .update({ avatar_url: null })
        .eq('id', userId);
    if (error) throw new Error('Could not remove your photo. Please try again.');

    const files = ['jpg', 'png', 'webp'].map((ext) => `${userId}/avatar.${ext}`);
    try {
        await supabase.storage.from(AVATAR_BUCKET).remove(files);
    } catch {
        // Cleanup is best-effort; the profile already points at no photo.
    }
}
