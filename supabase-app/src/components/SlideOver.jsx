import { useEffect } from 'react';
import { Icon, ICONS } from './icons';

/**
 * Right-side slide-over used for the account menu (Profile / Settings) and
 * the notification feed. It floats over the current page instead of routing,
 * so opening your profile never loses the page you were on.
 */
export default function SlideOver({ open, onClose, title, subtitle, children, footer }) {
    useEffect(() => {
        if (!open) return undefined;
        const onKey = (event) => {
            if (event.key === 'Escape') onClose?.();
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

    return (
        <div className="fixed inset-0 z-[60] print:hidden" role="dialog" aria-modal="true" aria-label={title}>
            <div className="fade-in absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />

            <div className="drawer-in absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-white shadow-[-24px_0_60px_-24px_rgba(9,26,54,0.45)]">
                <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-5 pb-4 pt-[calc(1rem+env(safe-area-inset-top))]">
                    <div className="min-w-0">
                        <h2 className="text-base font-extrabold leading-tight text-[#0E254B]">{title}</h2>
                        {subtitle && <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{subtitle}</p>}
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

                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-5">{children}</div>

                {footer && (
                    <div
                        className="shrink-0 border-t border-slate-100 px-4 pt-3 sm:px-5"
                        style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
                    >
                        {footer}
                    </div>
                )}
            </div>
        </div>
    );
}
