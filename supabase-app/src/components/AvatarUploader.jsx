import { useRef, useState } from 'react';
import Avatar from '@/components/Avatar';
import { Spinner } from '@/components/Form';
import { Icon, ICONS } from '@/components/icons';
import { useAuth } from '@/context/AuthContext';
import { uploadAvatar, removeAvatar } from '@/lib/avatars';
import { logActivity } from '@/lib/data';

/**
 * Profile photo control: shows the current photo (or initials) with a camera
 * badge. Owners can upload a replacement or remove the photo they added.
 */
export default function AvatarUploader({
    name,
    sizeClass = 'h-14 w-14',
    roundedClass = 'rounded-2xl',
    textClass = 'text-lg',
    toneClass = 'bg-gradient-to-br from-[#0E254B] to-[#2C6BA8] font-extrabold text-white',
    showLabel = true,
    className = '',
}) {
    const { user, profile, fullName, refreshProfile } = useAuth();
    const inputRef = useRef(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const photo = profile?.avatar_url ?? null;
    const displayName = name || fullName;

    const log = (action, description) =>
        logActivity({ action, category: 'profile', description, subjectType: 'profile' }).catch(() => {});

    const pick = () => {
        if (!busy) inputRef.current?.click();
    };

    const handleFile = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file || !user) return;
        setBusy(true);
        setError('');
        try {
            await uploadAvatar(user.id, file);
            await refreshProfile();
            log('profile.avatar.update', 'Updated profile photo.');
        } catch (uploadError) {
            setError(uploadError.message);
        } finally {
            setBusy(false);
        }
    };

    const handleRemove = async () => {
        if (!user || busy) return;
        setBusy(true);
        setError('');
        try {
            await removeAvatar(user.id);
            await refreshProfile();
            log('profile.avatar.remove', 'Removed profile photo.');
        } catch (removeError) {
            setError(removeError.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className={`flex flex-wrap items-center gap-3 ${className}`}>
            <div className="relative shrink-0">
                <button
                    type="button"
                    onClick={pick}
                    disabled={busy}
                    aria-label={photo ? 'Change profile photo' : 'Add profile photo'}
                    className={`relative block overflow-hidden ${roundedClass} disabled:opacity-80`}
                >
                    <Avatar
                        url={photo}
                        name={displayName}
                        className={`${sizeClass} ${roundedClass} ${textClass}`}
                        fallbackClassName={toneClass}
                    />
                    {busy && (
                        <span className={`absolute inset-0 flex items-center justify-center bg-black/35 ${roundedClass}`}>
                            <Spinner className="h-5 w-5 text-white" label="Saving photo" />
                        </span>
                    )}
                </button>
                <button
                    type="button"
                    onClick={pick}
                    disabled={busy}
                    aria-label={photo ? 'Change profile photo' : 'Add profile photo'}
                    className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-[#F2B233] text-[#0E254B] ring-2 ring-white transition-colors hover:bg-[#E0A32A] disabled:opacity-60"
                >
                    <Icon path={ICONS.camera} className="h-3.5 w-3.5" />
                </button>
            </div>

            {showLabel && (
                <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <button
                            type="button"
                            onClick={pick}
                            disabled={busy}
                            className="text-xs font-bold text-[#0E254B] hover:underline disabled:opacity-60"
                        >
                            {photo ? 'Change photo' : 'Add photo'}
                        </button>
                        {photo && (
                            <button
                                type="button"
                                onClick={handleRemove}
                                disabled={busy}
                                className="text-xs font-semibold text-red-600 hover:underline disabled:opacity-60"
                            >
                                Remove
                            </button>
                        )}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-slate-400">JPG, PNG or WebP · up to 2 MB</p>
                </div>
            )}

            <input
                ref={inputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFile}
                className="hidden"
            />

            {error && <p className="basis-full text-[11px] font-medium leading-snug text-red-500">{error}</p>}
        </div>
    );
}
