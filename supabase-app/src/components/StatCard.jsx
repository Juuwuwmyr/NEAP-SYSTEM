import { Link } from 'react-router-dom';
import { Icon } from './icons';

/**
 * Dashboard overview card. Matches the phone layout used across every panel:
 * label + tinted icon tile on the first row, the value underneath, an optional
 * hint line and an optional thin progress bar. The card stays plain white —
 * colour is carried only by the icon tile and the value.
 */
const TONES = {
    navy:    { tile: 'bg-[#0E254B]/[0.06] text-[#0E254B]', value: 'text-[#0E254B]', bar: 'bg-[#0E254B]' },
    blue:    { tile: 'bg-blue-50 text-blue-600',           value: 'text-blue-800',   bar: 'bg-blue-600' },
    amber:   { tile: 'bg-amber-50 text-amber-600',         value: 'text-amber-700',  bar: 'bg-amber-500' },
    green:   { tile: 'bg-emerald-50 text-emerald-600',     value: 'text-emerald-700', bar: 'bg-emerald-500' },
    emerald: { tile: 'bg-emerald-50 text-emerald-600',     value: 'text-emerald-700', bar: 'bg-emerald-500' },
    red:     { tile: 'bg-red-50 text-red-600',             value: 'text-red-700',    bar: 'bg-red-500' },
    orange:  { tile: 'bg-orange-50 text-orange-600',       value: 'text-orange-700', bar: 'bg-orange-500' },
    violet:  { tile: 'bg-violet-50 text-violet-600',       value: 'text-violet-700', bar: 'bg-violet-500' },
    slate:   { tile: 'bg-slate-100 text-slate-500',        value: 'text-slate-700',  bar: 'bg-slate-500' },
};

// Long peso figures (e.g. ₱1,250,000.00) need a smaller size so they never
// overflow a narrow grid cell.
function valueSizeFor(text) {
    if (text.length > 11) return 'text-[20px] sm:text-[22px]';
    if (text.length > 7) return 'text-[24px] sm:text-[26px]';
    return 'text-[28px] sm:text-[32px]';
}

export default function StatCard({
    label,
    icon,
    value,
    hint,
    tone = 'navy',
    progress,
    to,
    children,
    className = '',
}) {
    const theme = TONES[tone] ?? TONES.navy;
    const pct = typeof progress === 'number' ? Math.max(0, Math.min(100, progress)) : null;
    const valueText = children == null && value != null ? String(value) : '';

    const body = (
        <div className="flex h-full flex-col rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm transition-colors hover:border-slate-300/70 sm:p-5">
            <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 pt-0.5 text-[11.5px] font-semibold uppercase leading-snug tracking-[0.08em] text-slate-500 sm:text-xs">
                    {label}
                </p>
                {icon && (
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl sm:h-10 sm:w-10 ${theme.tile}`}>
                        <Icon path={icon} className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
                    </span>
                )}
            </div>

            <div className="mt-3 sm:mt-4">
                {children ?? (
                    <p className={`${valueSizeFor(valueText)} font-bold leading-none tracking-tight tabular-nums ${theme.value}`}>
                        {value}
                    </p>
                )}
            </div>

            {hint && <p className="mt-2 text-xs leading-relaxed text-slate-500 sm:text-[12.5px]">{hint}</p>}

            {pct !== null && (
                <div className="mt-auto pt-4">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full rounded-full ${theme.bar}`} style={{ width: `${pct}%` }} />
                    </div>
                </div>
            )}
        </div>
    );

    if (to) {
        return (
            <Link
                to={to}
                className={`block h-full rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E254B]/30 ${className}`}
            >
                {body}
            </Link>
        );
    }

    return className ? <div className={`h-full ${className}`}>{body}</div> : body;
}
