export function StatusChip({ label, cls, dot = true }) {
    return (
        <span className={`ui-status-chip inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${cls ?? 'bg-slate-100 text-slate-600 ring-slate-200'}`}>
            {dot && <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />}
            {label}
        </span>
    );
}

export function SectionCard({ title, subtitle, action, children, className = '' }) {
    return (
        <section className={`rounded-2xl border border-slate-200/80 bg-white shadow-sm ${className}`}>
            {(title || action) && (
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
                    <div className="min-w-0">
                        <h2 className="text-sm font-extrabold text-[#0E254B]">{title}</h2>
                        {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
                    </div>
                    {action}
                </div>
            )}
            <div className="p-4 sm:p-5">{children}</div>
        </section>
    );
}

export function EmptyState({ title = 'Nothing here yet', message, icon = null }) {
    return (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 px-5 py-10 text-center">
            {icon && <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-white text-slate-400 ring-1 ring-slate-200">{icon}</div>}
            <p className="text-sm font-bold text-slate-700">{title}</p>
            {message && <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-400">{message}</p>}
        </div>
    );
}

export function ProgressBar({ value, max = 100, className = '' }) {
    const pct = Math.min(100, Math.max(0, Math.round((value / Math.max(max, 1)) * 100)));
    return (
        <div className={`h-1.5 w-full overflow-hidden rounded-full bg-slate-100 ${className}`}>
            <div className="h-full rounded-full bg-gradient-to-r from-[#0E254B] to-[#2C6BA8] transition-all" style={{ width: `${pct}%` }} />
        </div>
    );
}
