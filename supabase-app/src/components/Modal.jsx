import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Icon, ICONS } from './icons';
import { Spinner } from './Form';

export default function Modal({ open, onClose, title, subtitle, children, maxWidth = 'max-w-lg' }) {
    useEffect(() => {
        if (!open) return;
        const onKey = (event) => {
            // A nested layer (e.g. fullscreen document viewer) can claim Escape
            // by calling preventDefault() in its capture-phase handler.
            if (event.key === 'Escape' && !event.defaultPrevented) onClose?.();
        };
        window.addEventListener('keydown', onKey);
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => {
            window.removeEventListener('keydown', onKey);
            document.body.style.overflow = previous;
        };
    }, [open, onClose]);

    if (!open) return null;

    return createPortal(
        <div className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
            <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
            <div className={`relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl ${maxWidth}`}>
                <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
                    <div className="min-w-0">
                        <h2 className="text-base font-extrabold text-[#0E254B]">{title}</h2>
                        {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="-mr-1 shrink-0 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                        aria-label="Close"
                    >
                        <Icon path={ICONS.x} className="h-5 w-5" strokeWidth={2} />
                    </button>
                </div>
                <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
            </div>
        </div>,
        document.body
    );
}

export function ConfirmDialog({ open, onClose, onConfirm, title, message, confirmLabel = 'Confirm', danger = false, busy = false }) {
    return (
        <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
            <p className="text-sm leading-relaxed text-slate-600">{message}</p>
            <div className="mt-5 flex justify-end gap-2">
                <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                    Cancel
                </button>
                <button
                    type="button"
                    onClick={onConfirm}
                    disabled={busy}
                    className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60 ${
                        danger ? 'bg-red-600 hover:bg-red-700' : 'bg-[#0E254B] hover:bg-[#143D73]'
                    }`}
                >
                    {busy && <Spinner className="h-4 w-4" />}
                    {busy ? 'Working…' : confirmLabel}
                </button>
            </div>
        </Modal>
    );
}
