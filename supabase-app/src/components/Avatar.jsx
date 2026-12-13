import { initialsOf } from '@/lib/format';

/**
 * Shows a profile photo when one exists, otherwise the person's initials.
 * The caller owns the size, radius and colour classes so the same component
 * fits the navy header, the white dropdown and the profile cards.
 */
export default function Avatar({ url, name, className = 'h-9 w-9 text-[11px]', fallbackClassName = '' }) {
    if (url) {
        return (
            <img
                src={url}
                alt={name ? `${name} profile photo` : 'Profile photo'}
                className={`${className} object-cover`}
                referrerPolicy="no-referrer"
            />
        );
    }

    return (
        <span aria-hidden="true" className={`${className} flex items-center justify-center ${fallbackClassName}`}>
            {initialsOf(name)}
        </span>
    );
}
