import { useCallback, useEffect, useRef, useState } from 'react';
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

// Swipe-to-dismiss tuning (see docs/phase4-ui-ux-specifications.md §2.1).
const DISMISS_RATIO = 0.25; // dismiss once dragged past 25% of the sheet height
const FLICK_VELOCITY = 0.5; // px/ms — a quick downward flick also dismisses
const SNAP_MS = 200; // snap-back / close animation duration
const CLICK_SLOP = 8; // px of movement that suppresses the trailing click
const LIST_START_SLOP = 6; // px of downward intent before a list drag begins

function nowMs() {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
}

function prefersReducedMotion() {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const emptyDrag = () => ({
    active: false,
    pending: false,
    mode: null,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastY: 0,
    lastT: 0,
    height: 0,
    offset: 0,
    moved: 0,
    velocity: 0,
});

export default function MobileBottomNav({ items = [], moreItems = [], accent = 'navy' }) {
    const { pathname } = useLocation();
    const [open, setOpen] = useState(false);
    const theme = ACCENTS[accent] ?? ACCENTS.navy;

    // Sheet swipe state. dragY drives the translate + backdrop fade; snapBack
    // and closing enable the 200ms transition; dragging keeps it instant.
    const [dragY, setDragY] = useState(0);
    const [dragging, setDragging] = useState(false);
    const [snapBack, setSnapBack] = useState(false);
    const [closing, setClosing] = useState(false);

    const sheetRef = useRef(null);
    const headerRef = useRef(null);
    const listRef = useRef(null);
    const dragRef = useRef(emptyDrag());
    const suppressClickRef = useRef(false);
    const closeTimerRef = useRef(null);
    const snapTimerRef = useRef(null);
    const suppressTimerRef = useRef(null);

    const clearTimers = useCallback(() => {
        if (closeTimerRef.current) {
            window.clearTimeout(closeTimerRef.current);
            closeTimerRef.current = null;
        }
        if (snapTimerRef.current) {
            window.clearTimeout(snapTimerRef.current);
            snapTimerRef.current = null;
        }
        if (suppressTimerRef.current) {
            window.clearTimeout(suppressTimerRef.current);
            suppressTimerRef.current = null;
        }
    }, []);

    const resetDragState = useCallback(() => {
        dragRef.current = emptyDrag();
        suppressClickRef.current = false;
        setDragY(0);
        setDragging(false);
        setSnapBack(false);
        setClosing(false);
    }, []);

    const snapBackToTop = useCallback(() => {
        setDragging(false);
        setSnapBack(true);
        setDragY(0);
        if (snapTimerRef.current) window.clearTimeout(snapTimerRef.current);
        snapTimerRef.current = window.setTimeout(() => {
            snapTimerRef.current = null;
            setSnapBack(false);
        }, prefersReducedMotion() ? 0 : SNAP_MS + 20);
    }, []);

    const finishClose = useCallback((heightHint) => {
        clearTimers();
        const sheet = sheetRef.current;
        if (!sheet || prefersReducedMotion()) {
            resetDragState();
            setOpen(false);
            return;
        }
        const height = heightHint || sheet.getBoundingClientRect().height || window.innerHeight;
        dragRef.current.active = false;
        dragRef.current.pending = false;
        dragRef.current.height = height;
        setDragging(false);
        setSnapBack(false);
        setClosing(true);
        setDragY(height);
        closeTimerRef.current = window.setTimeout(() => {
            closeTimerRef.current = null;
            setClosing(false);
            setDragY(0);
            setSnapBack(false);
            dragRef.current = emptyDrag();
            setOpen(false);
        }, SNAP_MS);
    }, [clearTimers, resetDragState]);

    const requestClose = useCallback(() => {
        const sheet = sheetRef.current;
        finishClose(sheet ? sheet.getBoundingClientRect().height : 0);
    }, [finishClose]);

    const openSheet = useCallback(() => {
        clearTimers();
        resetDragState();
        setOpen(true);
    }, [clearTimers, resetDragState]);

    const beginDrag = useCallback((clientX, clientY, mode, pointerId = null) => {
        const sheet = sheetRef.current;
        if (!sheet) return;
        const height = sheet.getBoundingClientRect().height || window.innerHeight * 0.5;
        const stamp = nowMs();
        dragRef.current = {
            active: true,
            pending: false,
            mode,
            pointerId,
            startX: clientX,
            startY: clientY,
            lastY: clientY,
            lastT: stamp,
            height,
            offset: 0,
            moved: 0,
            velocity: 0,
        };
        clearTimers();
        suppressClickRef.current = false;
        setSnapBack(false);
        setClosing(false);
        setDragging(true);
        setDragY(0);
    }, [clearTimers]);

    const updateDrag = useCallback((clientY) => {
        const drag = dragRef.current;
        if (!drag.active) return;
        const stamp = nowMs();
        const height = drag.height || window.innerHeight;
        const next = Math.max(0, Math.min(height, clientY - drag.startY));
        const dt = stamp - drag.lastT;
        if (dt > 0) {
            drag.velocity = (clientY - drag.lastY) / dt;
            drag.lastY = clientY;
            drag.lastT = stamp;
        }
        drag.offset = next;
        drag.moved = Math.max(drag.moved, Math.abs(clientY - drag.startY), next);
        setDragY(next);
    }, []);

    const endDrag = useCallback(() => {
        const drag = dragRef.current;
        if (!drag.active) {
            drag.pending = false;
            return;
        }
        const height = drag.height || 1;
        const offset = drag.offset;
        const moved = drag.moved;
        // A released finger that stopped moving has no flick velocity.
        const velocity = nowMs() - drag.lastT > 120 ? 0 : drag.velocity;
        drag.active = false;
        drag.pending = false;

        if (moved > CLICK_SLOP) {
            // Swallow the click the browser fires after the drag ends (a list
            // link would otherwise navigate on release).
            suppressClickRef.current = true;
            if (suppressTimerRef.current) window.clearTimeout(suppressTimerRef.current);
            suppressTimerRef.current = window.setTimeout(() => {
                suppressTimerRef.current = null;
                suppressClickRef.current = false;
            }, 350);
        }

        const dismiss = offset > height * DISMISS_RATIO || (velocity > FLICK_VELOCITY && offset > 4);
        if (dismiss) {
            finishClose(height);
        } else {
            snapBackToTop();
        }
    }, [finishClose, snapBackToTop]);

    const onSheetClickCapture = useCallback((event) => {
        if (suppressClickRef.current) {
            event.preventDefault();
            event.stopPropagation();
        }
    }, []);

    // ── Mouse / pen drag from the sheet header (handle + title row) ─────────
    const onHeaderPointerDown = useCallback((event) => {
        if (event.pointerType === 'touch') return; // native touch listeners handle touch
        if (event.button !== 0) return;
        if (event.target?.closest?.('button, a, input, select, textarea')) return;
        event.preventDefault();
        try {
            event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
            // Pointer capture is best-effort (older browsers).
        }
        beginDrag(event.clientX, event.clientY, 'pointer', event.pointerId);
    }, [beginDrag]);

    const onHeaderPointerMove = useCallback((event) => {
        const drag = dragRef.current;
        if (!drag.active || drag.mode !== 'pointer' || drag.pointerId !== event.pointerId) return;
        updateDrag(event.clientY);
    }, [updateDrag]);

    const onHeaderPointerEnd = useCallback((event) => {
        const drag = dragRef.current;
        if (!drag.active || drag.mode !== 'pointer' || drag.pointerId !== event.pointerId) return;
        endDrag();
    }, [endDrag]);

    // Close the sheet whenever the route changes (existing behaviour).
    useEffect(() => {
        clearTimers();
        resetDragState();
        setOpen(false);
    }, [pathname, clearTimers, resetDragState]);

    // Escape + body scroll lock while open.
    useEffect(() => {
        if (!open) return undefined;
        const onKey = (event) => {
            if (event.key === 'Escape') requestClose();
        };
        window.addEventListener('keydown', onKey);
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            window.removeEventListener('keydown', onKey);
            document.body.style.overflow = previous;
        };
    }, [open, requestClose]);

    // Native touch listeners (non-passive so an active drag can preventDefault
    // the browser's own scroll). Touch drags start anywhere on the header, or
    // from the list only when it is scrolled to the top and the gesture heads
    // downward.
    useEffect(() => {
        if (!open) return undefined;
        const sheet = sheetRef.current;
        if (!sheet) return undefined;

        const onTouchStart = (event) => {
            if (event.touches.length !== 1) {
                dragRef.current.pending = false;
                return;
            }
            const touch = event.touches[0];
            const target = event.target;
            const header = headerRef.current;
            const list = listRef.current;

            if (header && header.contains(target)) {
                if (target?.closest?.('button, a, input, select, textarea')) return;
                beginDrag(touch.clientX, touch.clientY, 'touch');
                return;
            }
            if (list && list.contains(target) && list.scrollTop <= 0) {
                // Wait for a downward gesture before claiming the touch so an
                // upward swipe still scrolls the list.
                if (snapTimerRef.current) {
                    window.clearTimeout(snapTimerRef.current);
                    snapTimerRef.current = null;
                    setSnapBack(false);
                }
                dragRef.current = {
                    ...emptyDrag(),
                    pending: true,
                    mode: 'touch',
                    startX: touch.clientX,
                    startY: touch.clientY,
                    lastY: touch.clientY,
                    lastT: nowMs(),
                };
            }
        };

        const onTouchMove = (event) => {
            const drag = dragRef.current;
            if (drag.active) {
                if (event.cancelable) event.preventDefault();
                const touch = event.touches[0];
                if (touch) updateDrag(touch.clientY);
                return;
            }
            if (!drag.pending) return;
            const touch = event.touches[0];
            if (!touch) return;
            const dy = touch.clientY - drag.startY;
            const dx = touch.clientX - drag.startX;
            const list = listRef.current;
            if (dy > LIST_START_SLOP && dy > Math.abs(dx)) {
                if (list && list.scrollTop > 0) {
                    drag.pending = false;
                    return;
                }
                if (event.cancelable) event.preventDefault();
                beginDrag(drag.startX, drag.startY, 'touch');
                updateDrag(touch.clientY);
            } else if (dy < -4 || (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy))) {
                drag.pending = false;
            }
        };

        const onTouchEnd = () => {
            endDrag();
        };

        sheet.addEventListener('touchstart', onTouchStart, { passive: true });
        sheet.addEventListener('touchmove', onTouchMove, { passive: false });
        sheet.addEventListener('touchend', onTouchEnd, { passive: true });
        sheet.addEventListener('touchcancel', onTouchEnd, { passive: true });
        return () => {
            sheet.removeEventListener('touchstart', onTouchStart);
            sheet.removeEventListener('touchmove', onTouchMove);
            sheet.removeEventListener('touchend', onTouchEnd);
            sheet.removeEventListener('touchcancel', onTouchEnd);
        };
    }, [open, beginDrag, updateDrag, endDrag]);

    // Clear any pending timers on unmount.
    useEffect(() => () => clearTimers(), [clearTimers]);

    const hasMore = moreItems.length > 0;
    const moreActive = moreItems.some((item) => item.active);

    const renderTab = ({ key, href, label, shortLabel, icon, active }) => {
        const id = key ?? href ?? label;
        // While the More sheet is open it borrows the active pill.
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

    const transitioning = closing || snapBack;
    const sheetHeight = dragRef.current.height || 1;
    const backdropOpacity = closing ? 0 : Math.max(0, 1 - dragY / sheetHeight);
    const translating = dragging || transitioning;

    return (
        <>
            <nav
                aria-label="Bottom navigation"
                className="fixed inset-x-0 bottom-0 z-40 px-2 pb-[calc(env(safe-area-inset-bottom)+10px)] print:hidden sm:px-3 md:hidden"
            >
                <div className="relative mx-auto flex max-w-lg items-stretch gap-0.5 rounded-[26px] border border-white/80 bg-white/90 p-1.5 shadow-[0_16px_40px_-16px_rgba(9,26,54,0.5)] ring-1 ring-slate-900/[0.06] backdrop-blur-xl sm:gap-1">
                    {items.map(renderTab)}

                    {hasMore && (
                        <button
                            type="button"
                            onClick={openSheet}
                            aria-haspopup="dialog"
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
                    )}
                </div>
            </nav>

            {hasMore && open && (
                <div className="fixed inset-0 z-50 print:hidden md:hidden">
                    <div
                        className={`absolute inset-0 bg-slate-900/45 backdrop-blur-sm ${
                            translating ? 'transition-opacity duration-200 ease-out motion-reduce:transition-none' : 'fade-in'
                        }`}
                        style={translating ? { opacity: backdropOpacity } : undefined}
                        onClick={requestClose}
                        aria-hidden="true"
                    />

                    <div
                        ref={sheetRef}
                        role="dialog"
                        aria-modal="true"
                        aria-label="More features"
                        onClickCapture={onSheetClickCapture}
                        style={translating ? { transform: `translate3d(0, ${dragY}px, 0)` } : undefined}
                        className={`sheet-up absolute inset-x-0 bottom-0 flex max-h-[86dvh] flex-col overflow-hidden rounded-t-[28px] bg-white shadow-[0_-24px_60px_-20px_rgba(9,26,54,0.5)] ${
                            dragging ? 'will-change-transform select-none' : ''
                        } ${
                            transitioning ? 'transition-transform duration-200 ease-out motion-reduce:transition-none' : ''
                        } ${closing ? 'pointer-events-none' : ''}`}
                    >
                        <div
                            ref={headerRef}
                            onPointerDown={onHeaderPointerDown}
                            onPointerMove={onHeaderPointerMove}
                            onPointerUp={onHeaderPointerEnd}
                            onPointerCancel={onHeaderPointerEnd}
                            className="shrink-0 touch-none select-none px-5 pt-3"
                        >
                            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200" />
                            <div className="mt-3 flex items-center justify-between gap-3 pb-2">
                                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">All features</p>
                                <button
                                    type="button"
                                    onClick={requestClose}
                                    aria-label="Close menu"
                                    className="rounded-full p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                                >
                                    <Icon path={ICONS.x} className="h-4 w-4" strokeWidth={2} />
                                </button>
                            </div>
                        </div>

                        <div
                            ref={listRef}
                            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3"
                            style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
                        >
                            <ul className="space-y-0.5">
                                {moreItems.map((item) => (
                                    <li key={item.key ?? item.label}>
                                        <Link
                                            to={item.href}
                                            aria-current={item.active ? 'page' : undefined}
                                            className={`flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors active:bg-slate-50 ${
                                                item.active ? 'bg-slate-100' : ''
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
