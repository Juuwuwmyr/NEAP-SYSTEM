import { useEffect, useRef, useState } from 'react';
import { router } from '@inertiajs/react';
import PageSkeleton from './PageSkeleton';

// Pick a skeleton shape from the destination path.
function variantFor(pathname) {
    const segments = pathname.replace(/\/+$/, '').split('/').filter(Boolean);
    const last = segments[segments.length - 1] ?? '';

    if (segments.length === 0 || last === 'dashboard') return 'dashboard';
    if (/^\d+$/.test(last)) return 'detail';
    if (['new', 'create', 'edit', 'apply', 'renewal', 'settings', 'profile', 'affidavit'].includes(last)) return 'form';
    return 'list';
}

// Replaces page content with a skeleton while Inertia loads a different page.
// Filter/sort visits (same pathname, new query string) keep the live content,
// and modal form submissions (POST/PATCH/DELETE) are ignored.
export default function SkeletonGate({ children, delay = 160 }) {
    const [variant, setVariant] = useState(null);
    const timer = useRef(null);

    useEffect(() => {
        const clearTimer = () => {
            if (timer.current) {
                window.clearTimeout(timer.current);
                timer.current = null;
            }
        };

        const offStart = router.on('start', (event) => {
            const visit = event.detail.visit;
            if (visit.method !== 'get') return;

            let pathname;
            try {
                pathname = new URL(visit.url, window.location.origin).pathname;
            } catch {
                return;
            }
            if (pathname === window.location.pathname) return;

            clearTimer();
            timer.current = window.setTimeout(() => {
                setVariant(variantFor(pathname));
            }, delay);
        });

        const offFinish = router.on('finish', () => {
            clearTimer();
            setVariant(null);
        });

        return () => {
            clearTimer();
            offStart();
            offFinish();
        };
    }, [delay]);

    if (variant) {
        return (
            <div role="status" aria-live="polite" data-skeleton={variant} className="min-h-[40vh]">
                <span className="sr-only">Loading page…</span>
                <PageSkeleton variant={variant} />
            </div>
        );
    }

    return children;
}
