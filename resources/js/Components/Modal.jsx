import { useEffect } from 'react';

/**
 * Floating modal used for every create / edit form in E-NEAP.
 * Bottom sheet on phones, centered dialog on larger screens.
 */
export default function Modal({
    open = false,
    onClose,
    title,
    subtitle,
    eyebrow,
    icon,
    children,
    footer = null,
    maxWidth = 'max-w-lg',
}) {
    useEffect(() => {
        if (!open) return undefined;

        const onKey = (event) => {
            if (event.key === 'Escape') onClose?.();
        };

        document.addEventListener('keydown', onKey);
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = previous;
        };
    }, [open, onClose]);

    if (!open) return null;

    return (
        <div
            className="fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === 'string' ? title : 'Dialog'}
        >
            <div className="absolute inset-0 bg-[#091A36]/60 backdrop-blur-sm" onClick={onClose} />

            <div className={`relative flex w-full ${maxWidth} max-h-[92dvh] flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl`}>
                <div className="flex items-start justify-between gap-4 border-b border-slate-100 bg-white px-5 pb-4 pt-5 sm:px-6">
                    <div className="flex min-w-0 items-start gap-3">
                        {icon && (
                            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0E254B]/[0.07] text-[#0E254B]">
                                {icon}
                            </span>
                        )}
                        <div className="min-w-0">
                            {eyebrow && (
                                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">{eyebrow}</p>
                            )}
                            <h3 className="truncate text-base font-extrabold text-[#0E254B] sm:text-lg">{title}</h3>
                            {subtitle && <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{subtitle}</p>}
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close dialog"
                        className="shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                    >
                        <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>

                {footer && (
                    <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-3.5 sm:px-6">{footer}</div>
                )}
            </div>
        </div>
    );
}

export function ModalActions({ children }) {
    return <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{children}</div>;
}

export const modalInputClass = 'w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-800 transition-colors focus:border-[#0E254B] focus:outline-none focus:ring-2 focus:ring-[#0E254B]/20';
export const modalLabelClass = 'mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500';
