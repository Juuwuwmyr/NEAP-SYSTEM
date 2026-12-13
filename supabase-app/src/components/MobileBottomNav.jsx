import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Icon, ICONS } from './icons';

const ACCENTS = {
    navy: {
        text: 'text-[#0E254B]',
        chip: 'bg-[#0E254B] shadow-[0_8px_18px_-6px_rgba(14,37,75,0.7)]',
        tile: 'bg-[#0E254B]/10 text-[#0E254B]',
        avatar: 'bg-[#0E254B]',
    },
    red: {
        text: 'text-[#C92A2A]',
        chip: 'bg-[#C92A2A] shadow-[0_8px_18px_-6px_rgba(201,42,42,0.7)]',
        tile: 'bg-[#C92A2A]/10 text-[#C92A2A]',
        avatar: 'bg-[#C92A2A]',
    },
};

const CHIP_SIZE = 30;
const MORE_KEY = '__more';

const ROW_BASE =
    'relative z-10 flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 py-1.5 transition-colors duration-200';

const SLOT_BASE = 'flex h-6 w-6 items-center justify-center';

export default function MobileBottomNav({ items = [], moreItems = [], accent = 'navy' }) {
    const { pathname } = useLocation();
    const [open, setOpen] = useState(false);
    const [chip, setChip] = useState(null);
    const trackRef = useRef(null);
    const slots = useRef(new Map());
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
    const activeItem = items.find((item) => item.active);
    const routeKey = activeItem ? (activeItem.key ?? activeItem.href) : moreActive ? MORE_KEY : null;
    // Only one tab may look (and be) active — an open More sheet borrows the chip.
    const focusKey = open && hasMore ? MORE_KEY : routeKey;

    const registerSlot = (key) => (node) => {
        if (node) slots.current.set(key, node);
        else slots.current.delete(key);
    };

    // One shared square chip is measured against the active icon slot, so it
    // slides between tabs (and stays a square wherever the tab sits) instead of
    // stretching a capsule across the whole tab width.
    useLayoutEffect(() => {
        if (!focusKey) {
            setChip(null);
            return undefined;
        }

        const measure = () => {
            const track = trackRef.current;
            const slot = slots.current.get(focusKey);
            if (!track || !slot) return;
            const trackRect = track.getBoundingClientRect();
            const slotRect = slot.getBoundingClientRect();
            if (!trackRect.width || !slotRect.width) return;
            const next = {
                x: slotRect.left - (trackRect.left + track.clientLeft) + slotRect.width / 2 - CHIP_SIZE / 2,
                y: slotRect.top - (trackRect.top + track.clientTop) + slotRect.height / 2 - CHIP_SIZE / 2,
            };
            setChip((current) =>
                current && Math.abs(current.x - next.x) < 0.5 && Math.abs(current.y - next.y) < 0.5
                    ? current
                    : next
            );
        };

        measure();
        window.addEventListener('resize', measure);
        return () => window.removeEventListener('resize', measure);
    }, [focusKey, items.length]);

    const sheetOpen = open && hasMore;

    const renderTab = ({ key, href, label, shortLabel, icon, active }) => {
        const id = key ?? href ?? label;
        const shown = active && !sheetOpen;
        return (
            <Link
                key={id}
                to={href}
                aria-current={active ? 'page' : undefined}
                className={`${ROW_BASE} ${shown ? theme.text : 'text-slate-400 active:text-slate-600'}`}
            >
                <span ref={registerSlot(id)} className={SLOT_BASE}>
                    <span className={`flex items-center justify-center transition-colors duration-200 ${shown ? 'text-white' : ''}`}>
                        {icon}
                    </span>
                </span>
                <span className={`w-full truncate text-center text-[9.5px] leading-none tracking-tight ${shown ? 'font-bold' : 'font-semibold'}`}>
                    {shortLabel ?? label}
                </span>
            </Link>
        );
    };

    return (
        <>
            <nav
                aria-label="Bottom navigation"
                className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[calc(env(safe-area-inset-bottom)+10px)] print:hidden md:hidden"
            >
                <div
                    ref={trackRef}
                    className="relative mx-auto flex max-w-lg items-stretch gap-1 rounded-[26px] border border-white/80 bg-white/90 p-1.5 shadow-[0_16px_40px_-16px_rgba(9,26,54,0.5)] ring-1 ring-slate-900/[0.06] backdrop-blur-xl"
                >
                    {chip && (
                        <span
                            aria-hidden="true"
                            className={`pointer-events-none absolute left-0 top-0 z-0 h-[30px] w-[30px] rounded-[10px] transition-transform duration-300 ease-out motion-reduce:transition-none ${theme.chip}`}
                            style={{ transform: `translate3d(${chip.x}px, ${chip.y}px, 0)` }}
                        />
                    )}

                    {items.map(renderTab)}

                    {hasMore && (
                        <button
                            type="button"
                            onClick={() => setOpen(true)}
                            aria-haspopup="dialog"
                            aria-expanded={open}
                            className={`${ROW_BASE} ${moreActive || open ? theme.text : 'text-slate-400 active:text-slate-600'}`}
                        >
                            <span ref={registerSlot(MORE_KEY)} className={SLOT_BASE}>
                                <span
                                    className={`flex items-center justify-center transition-colors duration-200 ${
                                        moreActive || open ? 'text-white' : ''
                                    }`}
                                >
                                    <Icon path={ICONS.more} className="h-[18px] w-[18px]" />
                                </span>
                            </span>
                            <span className={`w-full truncate text-center text-[9.5px] leading-none tracking-tight ${moreActive || open ? 'font-bold' : 'font-semibold'}`}>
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
                                            <span className={`min-w-0 flex-1 truncate text-[13px] ${item.active ? `font-bold ${theme.text}` : 'font-semibold text-slate-600'}`}>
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
