// Skeleton placeholders shown while a page's data is loading.
// Shapes mirror the panels: stat grids, record lists, detail pages and forms.
// The variant is picked from the current route so the placeholder matches the
// page that is about to appear, and a short delay keeps fast loads from
// flashing a skeleton at all.

import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

function Block({ className = '' }) {
    return <div className={`rounded-lg bg-slate-200/70 ${className}`} />;
}

function Panel({ className = '', children }) {
    return (
        <div className={`rounded-2xl border border-slate-200/80 bg-white shadow-sm ${className}`}>
            {children}
        </div>
    );
}

function DashboardSkeleton() {
    return (
        <div className="space-y-4">
            <div className="stat-strip grid grid-cols-2 gap-4 sm:gap-5 xl:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                    <Panel key={i} className="p-4 sm:p-5">
                        <div className="flex items-start justify-between gap-3">
                            <Block className="mt-0.5 h-3 w-20" />
                            <Block className="h-9 w-9 shrink-0 rounded-xl sm:h-10 sm:w-10" />
                        </div>
                        <Block className="mt-4 h-8 w-16" />
                        <Block className="mt-2.5 h-2.5 w-24" />
                    </Panel>
                ))}
            </div>

            <div className="grid gap-4 xl:grid-cols-3">
                <Panel className="xl:col-span-2">
                    <div className="border-b border-slate-100 px-5 py-4">
                        <Block className="h-3.5 w-36" />
                    </div>
                    <div className="divide-y divide-slate-100">
                        {[0, 1, 2, 3, 4].map((i) => (
                            <div key={i} className="flex items-center gap-3 px-5 py-4">
                                <Block className="h-9 w-9 shrink-0 rounded-full" />
                                <div className="min-w-0 flex-1 space-y-2">
                                    <Block className="h-3 w-2/5" />
                                    <Block className="h-2.5 w-1/4" />
                                </div>
                                <Block className="h-6 w-16 rounded-full" />
                            </div>
                        ))}
                    </div>
                </Panel>

                <Panel>
                    <div className="border-b border-slate-100 px-5 py-4">
                        <Block className="h-3.5 w-28" />
                    </div>
                    <div className="space-y-5 p-5">
                        {[0, 1, 2, 3].map((i) => (
                            <div key={i} className="space-y-2">
                                <Block className="h-2.5 w-16" />
                                <Block className="h-8 w-24" />
                            </div>
                        ))}
                    </div>
                </Panel>
            </div>
        </div>
    );
}

function ListSkeleton({ rows = 3 }) {
    return (
        <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                <div className="flex items-center gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5">
                        <Block className="h-4 w-4 rounded-full" />
                        <Block className="h-2.5 w-40" />
                    </div>
                    <Block className="h-10 w-24 rounded-xl" />
                </div>
            </div>

            <div className="space-y-3">
                {Array.from({ length: rows }).map((_, i) => (
                    <Panel key={i} className="p-4 sm:p-5">
                        <div className="flex items-start gap-3 sm:gap-4">
                            <Block className="h-10 w-10 shrink-0 rounded-full" />
                            <div className="min-w-0 flex-1 space-y-2.5">
                                <div className="flex flex-wrap items-center gap-2">
                                    <Block className="h-3.5 w-2/5 max-w-[220px]" />
                                    <Block className="h-5 w-16 rounded-full" />
                                </div>
                                <Block className="h-2.5 w-3/5 max-w-[320px]" />
                                <Block className="h-2.5 w-2/5 max-w-[240px]" />
                            </div>
                            <Block className="hidden h-8 w-20 rounded-lg sm:block" />
                        </div>
                    </Panel>
                ))}
            </div>
        </div>
    );
}

function DetailSkeleton() {
    return (
        <div className="space-y-4">
            <Panel className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-2.5">
                        <Block className="h-3 w-24" />
                        <Block className="h-5 w-56" />
                        <Block className="h-2.5 w-40" />
                    </div>
                    <div className="flex gap-2">
                        <Block className="h-8 w-24 rounded-full" />
                        <Block className="h-8 w-20 rounded-lg" />
                    </div>
                </div>
            </Panel>

            <div className="grid gap-4 xl:grid-cols-3">
                <div className="space-y-4 xl:col-span-2">
                    {[0, 1].map((i) => (
                        <Panel key={i}>
                            <div className="border-b border-slate-100 px-5 py-4">
                                <Block className="h-3.5 w-32" />
                            </div>
                            <div className="grid grid-cols-2 gap-5 p-5">
                                {[0, 1, 2, 3, 4, 5].map((j) => (
                                    <div key={j} className="space-y-2">
                                        <Block className="h-2.5 w-16" />
                                        <Block className="h-3.5 w-3/4" />
                                    </div>
                                ))}
                            </div>
                        </Panel>
                    ))}
                </div>

                <div className="space-y-4">
                    {[0, 1].map((i) => (
                        <Panel key={i}>
                            <div className="border-b border-slate-100 px-5 py-4">
                                <Block className="h-3.5 w-24" />
                            </div>
                            <div className="space-y-3 p-5">
                                {[0, 1, 2].map((j) => (
                                    <div key={j} className="flex items-center justify-between gap-3">
                                        <Block className="h-2.5 w-20" />
                                        <Block className="h-2.5 w-16" />
                                    </div>
                                ))}
                            </div>
                        </Panel>
                    ))}
                </div>
            </div>
        </div>
    );
}

function FormSkeleton() {
    return (
        <div className="space-y-4">
            <Panel>
                <div className="border-b border-slate-100 px-5 py-4">
                    <Block className="h-3.5 w-40" />
                </div>
                <div className="grid gap-5 p-5 sm:grid-cols-2">
                    {[0, 1, 2, 3, 4, 5].map((i) => (
                        <div key={i} className="space-y-2">
                            <Block className="h-2.5 w-24" />
                            <Block className="h-10 w-full rounded-xl" />
                        </div>
                    ))}
                    <div className="space-y-2 sm:col-span-2">
                        <Block className="h-2.5 w-20" />
                        <Block className="h-24 w-full rounded-xl" />
                    </div>
                </div>
                <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
                    <Block className="h-9 w-24 rounded-xl" />
                    <Block className="h-9 w-32 rounded-xl" />
                </div>
            </Panel>
        </div>
    );
}

const FORM_PAGES = new Set([
    'new',
    'create',
    'edit',
    'apply',
    'renewal',
    'settings',
    'profile',
    'affidavit',
    'register',
    'reset-password',
    'forgot-password',
]);

/** Pick a skeleton shape from the route path, mirroring the Laravel gate. */
export function skeletonVariantFor(pathname = '') {
    const segments = String(pathname).replace(/\/+$/, '').split('/').filter(Boolean);
    const last = segments[segments.length - 1] ?? '';

    if (segments.length === 0) return 'dashboard';
    if (last === 'dashboard' || last === 'admin' || last === 'staff') return 'dashboard';
    if (/^\d+$/.test(last) || last === 'print') return 'detail';
    if (FORM_PAGES.has(last)) return 'form';
    return 'list';
}

export default function PageSkeleton({ variant, rows = 3, delay = 150 }) {
    const { pathname } = useLocation();
    const [visible, setVisible] = useState(delay <= 0);

    useEffect(() => {
        if (delay <= 0) {
            setVisible(true);
            return undefined;
        }
        setVisible(false);
        const timer = window.setTimeout(() => setVisible(true), delay);
        return () => window.clearTimeout(timer);
    }, [delay, pathname]);

    // Reserve space while waiting out the delay so nothing jumps around.
    if (!visible) return <div className="min-h-[40vh]" aria-hidden="true" />;

    const resolved = variant ?? skeletonVariantFor(pathname);
    const body = {
        dashboard: <DashboardSkeleton />,
        list: <ListSkeleton rows={rows} />,
        detail: <DetailSkeleton />,
        form: <FormSkeleton />,
    }[resolved] ?? <ListSkeleton rows={rows} />;

    return (
        <div role="status" aria-live="polite" className="min-h-[40vh] animate-pulse">
            <span className="sr-only">Loading page…</span>
            {body}
        </div>
    );
}
