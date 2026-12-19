import { useEffect, useState } from 'react';
import { Link, usePage } from '@inertiajs/react';

const ACCENTS = {
    navy: {
        active: 'bg-slate-200 text-slate-700 shadow-[0_4px_12px_-6px_rgba(15,23,42,0.35)]',
        label: 'text-slate-700',
        tile: 'bg-slate-200 text-slate-700',
        avatar: 'bg-[#0E254B]',
    },
    red: {
        active: 'bg-slate-200 text-slate-700 shadow-[0_4px_12px_-6px_rgba(15,23,42,0.35)]',
        label: 'text-slate-700',
        tile: 'bg-slate-200 text-slate-700',
        avatar: 'bg-[#C92A2A]',
    },
};

const MoreIcon = () => (
    <svg className="w-[20px] h-[20px]" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM12.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM18.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" />
    </svg>
);

const LogoutIcon = () => (
    <svg className="w-[18px] h-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9" />
    </svg>
);

/**
 * Floating mobile bottom navigation for the signed-in panels.
 *
 * items      – up to 4 quick links: { key, label, shortLabel?, href, icon, active }
 * moreItems  – everything else, shown in the compact menu above the More button
 * accent     – 'navy' (student/staff) or 'red' (admin)
 */
export default function MobileBottomNav({
    items = [],
    moreItems = [],
    accent = 'navy',
}) {
    const { url } = usePage();
    const [open, setOpen] = useState(false);
    const theme = ACCENTS[accent] ?? ACCENTS.navy;

    // Close the menu whenever the page changes.
    useEffect(() => {
        setOpen(false);
    }, [url]);

    // Escape closes the menu.
    useEffect(() => {
        if (!open) return undefined;
        const onKey = (e) => {
            if (e.key === 'Escape') setOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open]);

    const hasMore = moreItems.length > 0;

    return (
        <nav
            aria-label="Bottom navigation"
            className="mobile-bottom-nav fixed inset-x-3 bottom-3 z-40 md:hidden print:hidden"
        >
            {hasMore && open && (
                <div className="fixed inset-0" onClick={() => setOpen(false)} aria-hidden="true" />
            )}

            <div className="relative flex items-stretch gap-1 rounded-2xl border border-slate-200/90 bg-white/95 p-1.5 shadow-[0_16px_40px_-12px_rgba(9,26,54,0.45)] backdrop-blur-md">
                {items.map((item) => {
                    const active = item.active;
                    return (
                        <Link
                            key={item.key ?? item.label}
                            href={item.href}
                            onClick={active ? (e) => e.preventDefault() : undefined}
                            aria-current={active ? 'page' : undefined}
                            className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-1.5 transition-colors ${
                                active ? theme.active : 'text-slate-500 active:bg-slate-100'
                            }`}
                        >
                            <span className="flex h-[22px] items-center justify-center">{item.icon}</span>
                            <span className="w-full break-words text-center text-[9.5px] font-semibold leading-[1.15] tracking-tight">
                                {item.shortLabel ?? item.label}
                            </span>
                        </Link>
                    );
                })}

                {hasMore && (
                    <>
                        <button
                            type="button"
                            onClick={() => setOpen((value) => !value)}
                            aria-haspopup="menu"
                            aria-expanded={open}
                            className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-1.5 transition-colors ${
                                moreItems.some((item) => item.active) || open
                                    ? theme.active
                                    : 'text-slate-500 active:bg-slate-100'
                            }`}
                        >
                            <span className="flex h-[22px] items-center justify-center">
                                <MoreIcon />
                            </span>
                            <span className="w-full text-center text-[9.5px] font-semibold leading-[1.15] tracking-tight">More</span>
                        </button>

                        {/* Compact menu anchored directly above the More button
                            instead of a full-width sheet. */}
                        {open && (
                            <div
                                role="menu"
                                aria-label="More features"
                                className="pop-in absolute bottom-full right-0 z-20 mb-2.5 w-[46vw] min-w-[160px] max-w-[196px] rounded-2xl border border-slate-200/90 bg-white p-1.5 shadow-[0_18px_40px_-14px_rgba(9,26,54,0.45)]"
                            >
                                <ul className="flex max-h-[52dvh] flex-col gap-0.5 overflow-y-auto overscroll-contain">
                                    {moreItems.map((item) => (
                                        <li key={item.key ?? item.label}>
                                            <Link
                                                href={item.href}
                                                role="menuitem"
                                                onClick={item.active ? (e) => e.preventDefault() : undefined}
                                                aria-current={item.active ? 'page' : undefined}
                                                className={`flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-center transition-colors ${
                                                    item.active
                                                        ? 'bg-slate-100 text-slate-700'
                                                        : 'text-slate-500 active:bg-slate-50'
                                                }`}
                                            >
                                                <span
                                                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                                        item.active ? theme.tile : 'bg-slate-100 text-slate-500'
                                                    }`}
                                                >
                                                    {item.icon}
                                                </span>
                                                <span className="w-full whitespace-nowrap text-center text-[10.5px] font-semibold leading-tight tracking-tight">
                                                    {item.label}
                                                </span>
                                            </Link>
                                        </li>
                                    ))}
                                    <li className="mt-0.5 border-t border-slate-100 pt-1">
                                        <Link
                                            href={route('logout')}
                                            method="post"
                                            as="button"
                                            role="menuitem"
                                            className="flex w-full flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-center text-red-600 transition-colors active:bg-red-50"
                                        >
                                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-500">
                                                <LogoutIcon />
                                            </span>
                                            <span className="w-full whitespace-nowrap text-center text-[10.5px] font-semibold leading-tight tracking-tight">
                                                Sign Out
                                            </span>
                                        </Link>
                                    </li>
                                </ul>
                                <span
                                    aria-hidden="true"
                                    className="absolute -bottom-[5px] right-8 h-2.5 w-2.5 rotate-45 border-b border-r border-slate-200/90 bg-white"
                                />
                            </div>
                        )}
                    </>
                )}
            </div>
        </nav>
    );
}
