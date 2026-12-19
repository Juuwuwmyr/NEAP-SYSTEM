import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Icon, ICONS } from './icons';

const ACCENTS = {
    navy: {
        text: 'text-slate-700',
        icon: 'text-slate-700',
        pill: 'bg-slate-200/90 shadow-[0_4px_12px_-6px_rgba(15,23,42,0.35)]',
        tile: 'bg-slate-200 text-slate-700',
        avatar: 'bg-[#0E254B]',
    },
    red: {
        text: 'text-slate-700',
        icon: 'text-slate-700',
        pill: 'bg-slate-200/90 shadow-[0_4px_12px_-6px_rgba(15,23,42,0.35)]',
        tile: 'bg-slate-200 text-slate-700',
        avatar: 'bg-[#C92A2A]',
    },
};

const ROW_BASE =
    'relative flex min-h-[46px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-2xl px-0.5 py-1.5 transition-colors duration-200';

const SLOT_BASE = 'flex h-6 w-6 items-center justify-center';

export default function MobileBottomNav({ items = [], moreItems = [], accent = 'navy' }) {
    const { pathname } = useLocation();
    const [open, setOpen] = useState(false);
    const theme = ACCENTS[accent] ?? ACCENTS.navy;

    // Close the menu whenever the route changes.
    useEffect(() => {
        setOpen(false);
    }, [pathname]);

    // Escape closes the menu.
    useEffect(() => {
        if (!open) return undefined;
        const onKey = (event) => {
            if (event.key === 'Escape') setOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open]);

    const hasMore = moreItems.length > 0;
    const moreActive = moreItems.some((item) => item.active);

    const renderTab = ({ key, href, label, shortLabel, icon, active }) => {
        const id = key ?? href ?? label;
        // While the More menu is open it borrows the active pill.
        const shown = active && !open;
        return (
            <Link
                key={id}
                to={href}
                aria-current={active ? 'page' : undefined}
                className={`${ROW_BASE} ${
                    shown
                        ? `${theme.pill} ${theme.text}`
                        : 'text-slate-400 active:bg-slate-50 active:text-slate-600'
                }`}
            >
                <span className={SLOT_BASE}>
                    <span className={`flex items-center justify-center transition-colors duration-200 ${shown ? theme.icon : ''}`}>
                        {icon}
                    </span>
                </span>
                <span className={`w-full whitespace-nowrap text-center text-[clamp(8.5px,2.7vw,9.5px)] leading-none tracking-tight ${shown ? 'font-bold' : 'font-semibold'}`}>
                    {shortLabel ?? label}
                </span>
            </Link>
        );
    };

    return (
        <nav
            aria-label="Bottom navigation"
            className="mobile-bottom-nav fixed inset-x-0 bottom-0 z-40 px-2 print:hidden sm:px-3 md:hidden"
        >
            {hasMore && open && (
                <div className="fixed inset-0" onClick={() => setOpen(false)} aria-hidden="true" />
            )}

            <div className="relative mx-auto flex max-w-lg items-stretch gap-0.5 rounded-[26px] border border-white/80 bg-white/90 p-1.5 shadow-[0_16px_40px_-16px_rgba(9,26,54,0.5)] ring-1 ring-slate-900/[0.06] backdrop-blur-xl sm:gap-1">
                {items.map(renderTab)}

                {hasMore && (
                    <>
                        <button
                            type="button"
                            onClick={() => setOpen((value) => !value)}
                            aria-haspopup="menu"
                            aria-expanded={open}
                            className={`${ROW_BASE} ${
                                moreActive || open
                                    ? `${theme.pill} ${theme.text}`
                                    : 'text-slate-400 active:bg-slate-50 active:text-slate-600'
                            }`}
                        >
                            <span className={SLOT_BASE}>
                                <span
                                    className={`flex items-center justify-center transition-colors duration-200 ${
                                        moreActive || open ? theme.icon : ''
                                    }`}
                                >
                                    <Icon path={ICONS.more} className="h-[18px] w-[18px]" />
                                </span>
                            </span>
                            <span className={`w-full whitespace-nowrap text-center text-[clamp(8.5px,2.7vw,9.5px)] leading-none tracking-tight ${moreActive || open ? 'font-bold' : 'font-semibold'}`}>
                                More
                            </span>
                        </button>

                        {/* Compact menu anchored directly above the More button
                            instead of a full-width sheet. */}
                        {open && (
                            <div
                                role="menu"
                                aria-label="More features"
                                className="pop-in absolute bottom-full right-0 z-20 mb-2.5 w-[46vw] min-w-[160px] max-w-[196px] rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-[0_18px_40px_-14px_rgba(9,26,54,0.45)]"
                            >
                                <ul className="flex max-h-[52dvh] flex-col gap-0.5 overflow-y-auto overscroll-contain">
                                    {moreItems.map((item) => (
                                        <li key={item.key ?? item.label}>
                                            <Link
                                                to={item.href}
                                                role="menuitem"
                                                aria-current={item.active ? 'page' : undefined}
                                                className={`flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-center transition-colors ${
                                                    item.active
                                                        ? `${theme.pill} ${theme.text}`
                                                        : 'text-slate-500 active:bg-slate-50 active:text-slate-600'
                                                }`}
                                            >
                                                <span
                                                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                                                        item.active ? theme.tile : 'bg-slate-100 text-slate-500'
                                                    }`}
                                                >
                                                    {item.icon}
                                                </span>
                                                <span className={`w-full whitespace-nowrap text-center text-[10.5px] leading-tight tracking-tight ${item.active ? 'font-bold' : 'font-semibold'}`}>
                                                    {item.label}
                                                </span>
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                                <span
                                    aria-hidden="true"
                                    className="absolute -bottom-[5px] right-8 h-2.5 w-2.5 rotate-45 border-b border-r border-slate-200/80 bg-white"
                                />
                            </div>
                        )}
                    </>
                )}
            </div>
        </nav>
    );
}
