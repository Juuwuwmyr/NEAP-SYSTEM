// Shared building blocks for the Phase 3 admin configuration console
// (Periods, Requirements, Criteria, Grants, Retention). Keeps permission
// gating, read-only notices, toggles and form value conversions in one place
// so the five pages present the same restrained institutional design.

import { useMemo, useState } from 'react';
import { useStaffCapabilities } from '@/pages/staff/useCapabilities';
import { Icon, ICONS } from '@/components/icons';
import { Select } from '@/components/Form';

const PERIOD_STATUS_LABEL = {
    draft: 'Draft',
    open: 'Open',
    closed: 'Closed',
    archived: 'Archived',
};

/** Friendly label for a program period status (never the raw stored value). */
export function periodStatusLabel(status) {
    return PERIOD_STATUS_LABEL[status] ?? 'Draft';
}

/**
 * Capability gate for config pages. Administrators implicitly hold every
 * capability server-side (and in useStaffCapabilities), so they always get
 * canManage = true. The RPCs remain authoritative for every write.
 */
export function useConfigAccess() {
    const { loading, isAdmin, error, can } = useStaffCapabilities();
    return useMemo(
        () => ({ loading, isAdmin, error, canManage: can('config.manage') }),
        [loading, isAdmin, error, can]
    );
}

/** Shown on every config page when the signed-in user lacks config.manage. */
export function ReadOnlyNotice() {
    return (
        <div
            role="note"
            className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-800"
        >
            <Icon path={ICONS.lock} className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
                <span className="font-bold">Read-only view.</span> Your account does not have permission to change
                configuration, so editing is disabled. Ask an administrator to grant configuration access under Staff
                Permissions if you need to make changes. Existing configuration is still visible below.
            </span>
        </div>
    );
}

/** Blue informational notice matching the existing admin Settings page. */
export function InfoNotice({ children, tone = 'blue' }) {
    const tones = {
        blue: 'border-blue-200 bg-blue-50 text-blue-800',
        amber: 'border-amber-200 bg-amber-50 text-amber-800',
        red: 'border-red-200 bg-red-50 text-red-700',
    };
    return (
        <div className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs leading-relaxed ${tones[tone] ?? tones.blue}`}>
            <Icon path={tone === 'blue' ? ICONS.info : ICONS.alert} className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{children}</span>
        </div>
    );
}

/** Accessible switch matching the Settings page toggle. */
export function Toggle({ checked, onChange, label, disabled = false }) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={!!checked}
            aria-label={label}
            disabled={disabled}
            onClick={() => onChange?.(!checked)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                checked ? 'bg-emerald-500' : 'bg-slate-300'
            }`}
        >
            <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    checked ? 'translate-x-6' : 'translate-x-1'
                }`}
            />
        </button>
    );
}

/** Label + control row used for boolean fields inside modals. */
export function ToggleRow({ label, hint, checked, onChange, disabled = false }) {
    return (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="min-w-0">
                <p className="text-sm font-bold text-slate-800">{label}</p>
                {hint && <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{hint}</p>}
            </div>
            <Toggle checked={checked} onChange={onChange} label={label} disabled={disabled} />
        </div>
    );
}

export function periodLabel(period) {
    if (!period) return '';
    return `AY ${period.academic_year} · ${period.semester}`;
}

/** Period selector used by Requirements, Criteria and Grants. */
export function PeriodSelect({ periods = [], value, onChange, id = 'period-select', disabled = false, label = 'Program period' }) {
    return (
        <label htmlFor={id} className="block">
            <span className="mb-1.5 block text-[12px] font-bold text-slate-600">{label}</span>
            <Select id={id} value={value ?? ''} onChange={(event) => onChange?.(event.target.value)} disabled={disabled || !periods.length}>
                {!periods.length && <option value="">No program periods yet</option>}
                {periods.map((period) => (
                    <option key={period.id} value={String(period.id)}>
                        {periodLabel(period)} ({periodStatusLabel(period.status)})
                    </option>
                ))}
            </Select>
        </label>
    );
}

/**
 * Keeps the selected period id valid as the period list loads/refreshes.
 * Defaults to the open period, otherwise the first (newest) period.
 */
export function usePeriodPicker(periods) {
    const list = useMemo(() => periods ?? [], [periods]);
    const [picked, setPicked] = useState('');
    // Derive the active period synchronously from the list so the first render
    // with cached periods already has a valid selection (no lag frame where the
    // page looks like no period exists).
    const fallbackId = useMemo(() => {
        const open = list.find((period) => period.status === 'open');
        const first = open ?? list[0];
        return first ? String(first.id) : '';
    }, [list]);
    const valid = picked && list.some((period) => String(period.id) === String(picked));
    const periodId = valid ? picked : fallbackId;

    const selected = list.find((period) => String(period.id) === String(periodId)) ?? null;
    return { periodId, setPeriodId: setPicked, selected };
}

/** ISO timestamp → value for <input type="datetime-local"> (local time). */
export function toLocalInput(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** <input type="datetime-local"> value → ISO timestamp (null when blank). */
export function fromLocalInput(value) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date.toISOString();
}

/** Parse a textarea as a JSON object; blank input yields {}. */
export function parseJsonObject(text, label = 'JSON') {
    const raw = String(text ?? '').trim();
    if (!raw) return { ok: true, value: {} };
    try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return { ok: false, error: `${label} must be a JSON object, for example {"level": ["college"]}.` };
        }
        return { ok: true, value: parsed };
    } catch {
        return { ok: false, error: `${label} is not valid JSON. Check quotes, commas and brackets.` };
    }
}

export function prettyJson(value) {
    try {
        return JSON.stringify(value ?? {}, null, 2);
    } catch {
        return '{}';
    }
}

/** Compact one-line rendering of a stored JSON object for list rows. */
export function inlineJson(value) {
    try {
        const text = JSON.stringify(value ?? {});
        return text === '{}' ? '—' : text;
    } catch {
        return '—';
    }
}
