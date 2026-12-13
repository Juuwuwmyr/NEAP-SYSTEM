import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Icon, ICONS } from './icons';

const ACCENTS = {
    navy: {
        text: 'text-[#0E254B]',
        pill: 'bg-[#0E254B]/10 text-[#0E254B]',
        tile: 'bg-[#0E254B]/10 text-[#0E254B]',
        avatar: 'bg-[#0E254B]',
    },
    red: {
        text: 'text-[#C92A2A]',
        pill: 'bg-[#C92A2A]/10 text-[#C92A2A]',
        tile: 'bg-[#C92A2A]/10 text-[#C92A2A]',
        avatar: 'bg-[#C92A2A]',
    },
};

const ROW_BASE =
    'flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl px-0.5 pb-1.5 pt-1 transition-colors duration-200';

export default function MobileBottomNav({ items = [], moreItems = [], accent = 'navy' }) {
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
    const moreActive = moreItems.some((item) => item.active);

    const renderTab = ({ key, href, label, shortLabel, icon, active }) => (
        <Link
            key={key ?? label}
            to={href}
            aria-current={active ? 'page' : undefined}
            className={`${ROW_BASE} ${active ? theme.text : 'text-slate-400 active:text-slate-600'}`}
        >
            <span
                className={`flex h-7 w-14 items-center justify-center rounded-full transition-all duration-200 ${
                    active ? theme.pill : ''
                }`}
            >
                {icon}
            </span>
            <span className={`w-full truncate text-center text-[10px] leading-none tracking-tight ${active ? 'font-extrabold' : 'font-semibold'}`}>
                {shortLabel ?? label}
            </span>
        </Link>
    );

    return (
        <>
            <nav
                aria-label="Bottom navigation"
                className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_30px_-18px_rgba(9,26,54,0.4)] backdrop-blur-xl print:hidden md:hidden"
            >
                <div className="flex items-end gap-0.5 px-1.5 pt-1">
                    {items.map(renderTab)}

                    {hasMore && (
                        <button
                            type="button"
                            onClick={() => setOpen(true)}
                            aria-haspopup="dialog"
                            aria-expanded={open}
                            className={`${ROW_BASE} ${moreActive || open ? theme.text : 'text-slate-400 active:text-slate-600'}`}
                        >
                            <span
                                className={`flex h-7 w-14 items-center justify-center rounded-full transition-all duration-200 ${
                                    moreActive || open ? theme.pill : ''
                                }`}
                            >
                                <Icon path={ICONS.more} className="h-5 w-5" />
                            </span>
                            <span className={`w-full truncate text-center text-[10px] leading-none tracking-tight ${moreActive || open ? 'font-extrabold' : 'font-semibold'}`}>
                                More
                            </span>
                        </button>
                    )}
                </div>
            </nav>

            {hasMore && open && (
                <div className="fixed inset-0 z-50 print:hidden md:hidden">
                    <div
                        className="fade-in absolute inset-0 bg-slate-900/45 backdrop-blur-sm"
                        onClick={() => setOpen(false)}
                        aria-hidden="true"
                    />

                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="More features"
                        className="sheet-up absolute inset-x-0 bottom-0 flex max-h-[86dvh] flex-col overflow-hidden rounded-t-[28px] bg-white shadow-[0_-24px_60px_-20px_rgba(9,26,54,0.5)]"
                    >
                        <div className="shrink-0 px-5 pt-3">
                            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200" />
                            <div className="mt-3 flex items-center justify-between gap-3 pb-2">
                                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">All features</p>
                                <button
                                    type="button"
                                    onClick={() => setOpen(false)}
                                    aria-label="Close menu"
                                    className="rounded-full p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                                >
                                    <Icon path={ICONS.x} className="h-4 w-4" strokeWidth={2} />
                                </button>
                            </div>
                        </div>

                        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3" style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}>
                            <ul className="space-y-0.5">
                                {moreItems.map((item) => (
                                    <li key={item.key ?? item.label}>
                                        <Link
                                            to={item.href}
                                            aria-current={item.active ? 'page' : undefined}
                                            className={`flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors active:bg-slate-50 ${
                                                item.active ? 'bg-slate-50' : ''
                                            }`}
                                        >
                                            <span
                                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                                                    item.active ? theme.tile : 'bg-slate-100 text-slate-500'
                                                }`}
                                            >
                                                {item.icon}
                                            </span>
                                            <span className={`min-w-0 flex-1 truncate text-[13px] ${item.active ? 'font-bold text-[#0E254B]' : 'font-semibold text-slate-600'}`}>
                                                {item.label}
                                            </span>
                                            <Icon
                                                path={ICONS.chevronRight}
                                                className={`h-4 w-4 shrink-0 ${item.active ? theme.text : 'text-slate-300'}`}
                                                strokeWidth={2}
                                            />
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
