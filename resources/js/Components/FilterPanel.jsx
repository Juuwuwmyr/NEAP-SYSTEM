import { useId, useState } from 'react';

/**
 * Search + collapsible filters, laid out side by side:
 * [ search input ................ ] [ filter toggle ]
 *
 * The search field is always visible; only the extra filters hide. Opening the
 * panel keeps everything in normal flow, so the filter fields and the record
 * list below are pushed down instead of overlapping.
 */
export default function FilterPanel({
    search = null,
    children = null,
    activeCount = 0,
    onClear = null,
    label = 'Toggle filters',
    className = '',
    defaultOpen = false,
}) {
    const [open, setOpen] = useState(defaultOpen);
    const panelId = useId();
    const hasFilters = Boolean(children);

    return (
        <div className={`rounded-2xl border border-slate-200 bg-white shadow-sm ${className}`}>
            <div className="px-3 py-2.5 sm:px-4">
                <div className="flex items-stretch gap-2">
                    <div className="min-w-0 flex-1">{search}</div>

                    {!hasFilters && activeCount > 0 && onClear && (
                        <button
                            type="button"
                            onClick={onClear}
                            className="shrink-0 self-center rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#C92A2A] transition-colors hover:bg-red-50"
                        >
                            Clear
                        </button>
                    )}

                    {hasFilters && (
                        <button
                            type="button"
                            onClick={() => setOpen((value) => !value)}
                            aria-expanded={open}
                            aria-controls={panelId}
                            aria-label={label}
                            title={label}
                            className={`relative inline-flex w-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                                open
                                    ? 'border-[#0E254B] bg-[#0E254B] text-white'
                                    : 'border-slate-200 bg-white text-[#0E254B] hover:border-[#0E254B]/40 hover:bg-[#0E254B]/[0.04]'
                            }`}
                        >
                            <svg className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 3c2.755 0 5.455.232 8.083.678.533.09.917.556.917 1.096v1.044a2.25 2.25 0 0 1-.659 1.591l-5.432 5.432a2.25 2.25 0 0 0-.659 1.591v2.927a2.25 2.25 0 0 1-1.244 2.013L9.75 21v-6.568a2.25 2.25 0 0 0-.659-1.591L3.659 7.409A2.25 2.25 0 0 1 3 5.818V4.774c0-.54.384-1.006.917-1.096A48.32 48.32 0 0 1 12 3Z" />
                            </svg>
                            {activeCount > 0 && (
                                <span className="absolute -right-1.5 -top-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#C92A2A] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white shadow-sm">
                                    {activeCount}
                                </span>
                            )}
                        </button>
                    )}
                </div>

                {hasFilters && open && (
                    <div id={panelId} className="mt-3 border-t border-slate-100 pt-3">
                        {onClear && activeCount > 0 && (
                            <div className="mb-2 flex justify-end">
                                <button
                                    type="button"
                                    onClick={onClear}
                                    className="rounded-lg px-2.5 py-1 text-xs font-semibold text-[#C92A2A] transition-colors hover:bg-red-50"
                                >
                                    Clear filters
                                </button>
                            </div>
                        )}
                        {children}
                    </div>
                )}
            </div>
        </div>
    );
}
