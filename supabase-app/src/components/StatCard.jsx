import { Link } from 'react-router-dom';
import { Icon } from './icons';

/**
 * Dashboard overview card. Matches the phone layout used across every panel:
 * uppercase label + tinted icon tile on the first row, the value underneath,
 * an optional hint line and an optional thin progress bar.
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

    const body = (
        <div className={`flex h-full flex-col rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm transition-colors hover:border-slate-300/70 ${className}`}>
            <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 pt-0.5 text-[10px] font-bold uppercase leading-snug tracking-[0.12em] text-slate-400">
                    {label}
                </p>
                {icon && (
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${theme.tile}`}>
                        <Icon path={icon} className="h-4 w-4" />
                    </span>
                )}
            </div>

            <div className="mt-2">
                {children ?? (
                    <p className={`text-2xl font-extrabold leading-none tracking-tight ${theme.value}`}>{value}</p>
                )}
            </div>

            {hint && <p className="mt-1 text-[11px] leading-snug text-slate-400">{hint}</p>}

            {pct !== null && (
                <div className="mt-auto pt-2.5">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className={`h-full rounded-full ${theme.bar}`} style={{ width: `${pct}%` }} />
                    </div>
                </div>
            )}
        </div>
    );

    return to ? (
        <Link to={to} className="block h-full rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E254B]/30">
            {body}
        </Link>
    ) : body;
}
