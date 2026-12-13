import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Icon, ICONS } from './icons';

const ACCENTS = {
    navy: {
        active: 'bg-[#0E254B] text-white shadow-sm',
        tile: 'bg-[#0E254B]/5 text-[#0E254B]',
        avatar: 'bg-[#0E254B]',
    },
    red: {
        active: 'bg-[#C92A2A] text-white shadow-sm',
        tile: 'bg-[#C92A2A]/5 text-[#C92A2A]',
        avatar: 'bg-[#C92A2A]',
    },
};

export default function MobileBottomNav({ items = [], moreItems = [], accent = 'navy', account = {}, initials = 'NA', onSignOut }) {
    const { pathname } = useLocation();
    const [open, setOpen] = useState(false);
    const theme = ACCENTS[accent] ?? ACCENTS.navy;

    useEffect(() => {
        setOpen(false);
    }, [pathname]);

    useEffect(() => {
        if (!open) return;
        const onKey = (event) => {
            if (event.key === 'Escape') setOpen(false);
        };
        window.addEventListener('keydown', onKey);
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            window.removeEventListener('keydown', onKey);
            document.body.style.overflow = previous;
        };
    }, [open]);

    const hasMore = moreItems.length > 0;

    return (
        <>
            <nav aria-label="Bottom navigation" className="fixed inset-x-3 bottom-3 z-40 print:hidden md:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
                <div className="flex items-stretch gap-1 rounded-2xl border border-slate-200/90 bg-white/95 p-1.5 shadow-[0_16px_40px_-12px_rgba(9,26,54,0.45)] backdrop-blur-md">
                    {items.map((item) => (
                        <Link
                            key={item.key ?? item.label}
                            to={item.href}
                            aria-current={item.active ? 'page' : undefined}
                            className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 transition-colors ${
                                item.active ? theme.active : 'text-slate-500 active:bg-slate-100'
                            }`}
                        >
                            <span className="flex h-[22px] items-center justify-center">{item.icon}</span>
                            <span className="w-full break-words text-center text-[9.5px] font-semibold leading-[1.15] tracking-tight">
                                {item.shortLabel ?? item.label}
                            </span>
                        </Link>
                    ))}

                    {hasMore && (
                        <button
                            type="button"
                            onClick={() => setOpen(true)}
                            aria-haspopup="dialog"
                            aria-expanded={open}
                            className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 transition-colors ${
                                moreItems.some((item) => item.active) ? theme.active : 'text-slate-500 active:bg-slate-100'
                            }`}
                        >
                            <span className="flex h-[22px] items-center justify-center">
                                <Icon path={ICONS.more} className="h-5 w-5" />
                            </span>
                            <span className="w-full text-center text-[9.5px] font-semibold leading-[1.15] tracking-tight">More</span>
                        </button>
                    )}
                </div>
            </nav>

            {hasMore && open && (
                <div className="fixed inset-0 z-50 print:hidden md:hidden">
                    <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]" onClick={() => setOpen(false)} aria-hidden="true" />

                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="More features"
                        className="absolute inset-x-3 bottom-3 max-h-[80dvh] overflow-y-auto rounded-3xl border border-slate-200 bg-white p-4 shadow-2xl"
                        style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
                    >
                        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-200" />

                        <div className="mb-2 flex items-center justify-between">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">All features</p>
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                aria-label="Close menu"
                                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                            >
                                <Icon path={ICONS.x} className="h-4 w-4" strokeWidth={2} />
                            </button>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                            {moreItems.map((item) => (
                                <Link
                                    key={item.key ?? item.label}
                                    to={item.href}
                                    aria-current={item.active ? 'page' : undefined}
                                    className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-[12.5px] font-semibold transition-colors ${
                                        item.active ? 'bg-[#F4F6F9] text-[#0E254B]' : 'text-slate-600 active:bg-slate-50'
                                    }`}
                                >
                                    <span
                                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                            item.active ? theme.tile : 'bg-slate-100 text-slate-500'
                                        }`}
                                    >
                                        {item.icon}
                                    </span>
                                    <span className="min-w-0 leading-snug">{item.label}</span>
                                </Link>
                            ))}
                        </div>

                        <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
                            <div className="flex min-w-0 items-center gap-2.5">
                                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${theme.avatar}`}>
                                    <span className="text-[11px] font-bold text-white">{initials}</span>
                                </div>
                                <div className="min-w-0">
                                    <p className="truncate text-xs font-semibold text-slate-700">{account.name}</p>
                                    <p className="truncate text-[10px] text-slate-400">{account.email}</p>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={onSignOut}
                                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold text-red-500 transition-colors hover:bg-red-50"
                            >
                                <Icon path={ICONS.logout} className="h-[18px] w-[18px]" />
                                Sign Out
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
