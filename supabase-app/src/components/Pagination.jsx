function pageWindow(current, total) {
    if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
    const pages = new Set([1, total, current, current - 1, current + 1]);
    if (current <= 3) [2, 3, 4].forEach((n) => pages.add(n));
    if (current >= total - 2) [total - 3, total - 2, total - 1].forEach((n) => pages.add(n));
    const sorted = [...pages].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
    const items = [];
    sorted.forEach((n, index) => {
        if (index > 0 && n - sorted[index - 1] > 1) items.push(`gap-${n}`);
        items.push(n);
    });
    return items;
}

/**
 * Shared list/table pager: "Showing X–Y of N records" on the left and
 * Previous / numbered pages / Next on the right. Matches the Applications
 * page pager. `tone="soft"` is for the rounded slate panels (student),
 * the default institutional tone is for the admin/staff table pages.
 */
export default function Pagination({
    page,
    pageSize,
    total,
    onPageChange,
    noun = 'record',
    nounPlural,
    extra = null,
    className = '',
    tone = 'light',
}) {
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const current = Math.min(Math.max(1, page), totalPages);
    const rangeStart = total === 0 ? 0 : (current - 1) * pageSize + 1;
    const rangeEnd = Math.min(total, current * pageSize);
    const plural = nounPlural ?? `${noun}s`;
    const soft = tone === 'soft';

    const buttonClass = soft
        ? 'inline-flex h-8 min-w-[32px] items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 text-[12px] font-semibold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B] disabled:cursor-not-allowed disabled:opacity-40'
        : 'inline-flex h-8 min-w-[32px] items-center justify-center rounded-md border border-[#DDE3EC] bg-white px-2.5 text-[12px] font-semibold text-[#10294F] transition-colors hover:border-[#B9C8D9] hover:bg-[#F3F5F8] disabled:cursor-not-allowed disabled:opacity-50';
    const activeClass = soft
        ? 'inline-flex h-8 min-w-[32px] items-center justify-center rounded-lg border border-[#0E254B] bg-[#0E254B] px-2.5 text-[12px] font-bold text-white'
        : 'inline-flex h-8 min-w-[32px] items-center justify-center rounded-md border border-[#10294F] bg-[#10294F] px-2.5 text-[12px] font-bold text-white';
    const summaryClass = soft
        ? 'text-xs leading-relaxed text-slate-500'
        : 'text-[11.5px] leading-relaxed text-[#718096]';
    const strongClass = soft ? 'font-semibold text-slate-700' : 'font-semibold text-[#263445]';

    return (
        <div className={`flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between ${className}`}>
            <p className={summaryClass}>
                Showing <span className={strongClass}>{rangeStart}–{rangeEnd}</span> of{' '}
                <span className={strongClass}>{total}</span> {total === 1 ? noun : plural}
                {extra ? <span className={soft ? 'text-slate-400' : 'text-[#9AA7B8]'}>{' · '}{extra}</span> : null}
            </p>
            {totalPages > 1 && (
                <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
                    <button
                        type="button"
                        onClick={() => onPageChange(Math.max(1, current - 1))}
                        disabled={current <= 1}
                        className={buttonClass}
                    >
                        Previous
                    </button>
                    <div className="hidden items-center gap-1 sm:flex">
                        {pageWindow(current, totalPages).map((item) =>
                            typeof item === 'number' ? (
                                <button
                                    key={item}
                                    type="button"
                                    aria-label={`Page ${item}`}
                                    aria-current={item === current ? 'page' : undefined}
                                    onClick={() => onPageChange(item)}
                                    className={item === current ? activeClass : buttonClass}
                                >
                                    {item}
                                </button>
                            ) : (
                                <span key={item} className="px-1 text-[12px] font-semibold text-slate-400" aria-hidden="true">
                                    …
                                </span>
                            )
                        )}
                    </div>
                    <span className={`text-[11.5px] font-medium sm:hidden ${soft ? 'text-slate-500' : 'text-[#52637A]'}`}>
                        Page {current} of {totalPages}
                    </span>
                    <button
                        type="button"
                        onClick={() => onPageChange(Math.min(totalPages, current + 1))}
                        disabled={current >= totalPages}
                        className={buttonClass}
                    >
                        Next
                    </button>
                </div>
            )}
        </div>
    );
}
