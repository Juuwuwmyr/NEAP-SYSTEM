import { useCallback, useEffect, useMemo, useState } from 'react';
import AdminLayout from '@/layouts/AdminLayout';
import { fetchProgramPeriods, rpcErrorMessage, upsertProgramPeriod } from '@/lib/data';
import { formatDateTime } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { EmptyState } from '@/components/ui';
import Modal from '@/components/Modal';
import PageSkeleton from '@/components/PageSkeleton';
import { Field, FormError, PrimaryButton, SecondaryButton, Select, SuccessNote, TextInput } from '@/components/Form';
import {
    InfoNotice,
    ReadOnlyNotice,
    fromLocalInput,
    toLocalInput,
    useConfigAccess,
} from '@/components/ConfigControls';

const SEMESTER_OPTIONS = ['1st Semester', '2nd Semester', 'Summer'];

// Every key here is in the upsert_program_period allow-list (M11). The RPC
// rejects unknown keys and non-boolean/null values, so each flag is edited as
// a tri-state: "Not set" omits the key (system default), On/Off writes a
// boolean. Unknown keys already stored on a period are carried through as-is.
const FLAG_GROUPS = [
    {
        title: 'Application workflow',
        flags: [
            { key: 'require_period_window', label: 'Require period window', hint: 'Accept applications only between the opening and closing dates.' },
            { key: 'allow_correction_after_close', label: 'Allow corrections after close', hint: 'Applicants may correct submitted information after the period closes.' },
            { key: 'allow_new_application_after_rejection', label: 'Allow new application after rejection', hint: 'A rejected applicant may start a fresh application.' },
            { key: 'allow_document_reopen_after_decision', label: 'Allow document reopening after decision', hint: 'Documents can be reopened for capture after a decision is recorded.' },
            { key: 'allow_document_waivers', label: 'Allow document waivers', hint: 'Staff may waive individual document requirements for an application.' },
        ],
    },
    {
        title: 'Verification and decision gates',
        flags: [
            { key: 'require_documents_verified_before_evaluation', label: 'Require verified documents before evaluation' },
            { key: 'require_documents_verified_before_decision', label: 'Require verified documents before decision' },
            { key: 'require_evaluation_before_decision', label: 'Require evaluation before decision' },
            { key: 'require_endorsement_before_decision', label: 'Require endorsement before decision' },
            { key: 'decision_remarks_required', label: 'Decision remarks required' },
        ],
    },
    {
        title: 'Approval and service',
        flags: [
            { key: 'auto_create_beneficiary_on_approval', label: 'Auto-create beneficiary on approval' },
            { key: 'service_require_approved_beneficiary', label: 'Service requires an approved beneficiary' },
        ],
    },
    {
        title: 'Separation of duties',
        flags: [
            { key: 'sod.endorser_not_evaluator', label: 'Endorser is not the evaluator', hint: 'The staff member who endorses may not be the one who evaluated.' },
            { key: 'sod.decider_not_evaluator', label: 'Decider is not the evaluator', hint: 'Treated as on when left unset.' },
            { key: 'sod.decider_not_endorser', label: 'Decider is not the endorser' },
        ],
    },
];

const FLAG_KEYS = FLAG_GROUPS.flatMap((group) => group.flags.map((flag) => flag.key));

const STATUS_STYLE = {
    draft: 'bg-slate-100 text-slate-600 ring-slate-200',
    open: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    closed: 'bg-amber-50 text-amber-700 ring-amber-200',
    archived: 'bg-slate-200 text-slate-500 ring-slate-300',
};

// Mirror of the M11 transition graph: draft→open|archived, open→closed,
// closed→archived. Archived periods are immutable.
const NEXT_STATUSES = {
    draft: ['open', 'archived'],
    open: ['closed'],
    closed: ['archived'],
    archived: [],
};

const EMPTY_FORM = {
    academic_year: '',
    semester: SEMESTER_OPTIONS[0],
    opens_at: '',
    closes_at: '',
    reapplication_opens_at: '',
    status: 'draft',
};

function flagsFromConfig(config) {
    const source = config && typeof config === 'object' && !Array.isArray(config) ? config : {};
    const flags = {};
    FLAG_KEYS.forEach((key) => {
        if (!(key in source)) {
            flags[key] = 'default';
        } else if (source[key] === null) {
            flags[key] = 'default';
        } else {
            flags[key] = source[key] ? 'true' : 'false';
        }
    });
    return flags;
}

function StatusBadge({ status }) {
    return (
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${STATUS_STYLE[status] ?? STATUS_STYLE.draft}`}>
            <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
            {status}
        </span>
    );
}

export default function AdminPeriods() {
    const { loading: accessLoading, canManage } = useConfigAccess();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [periods, setPeriods] = useState([]);

    const [editorOpen, setEditorOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [baseConfig, setBaseConfig] = useState({});
    const [form, setForm] = useState(EMPTY_FORM);
    const [flags, setFlags] = useState(() => flagsFromConfig({}));
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');

    const loadPeriods = useCallback(async () => {
        const rows = await fetchProgramPeriods();
        setPeriods(rows ?? []);
    }, []);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const rows = await fetchProgramPeriods();
                if (active) setPeriods(rows ?? []);
            } catch (loadError) {
                if (active) setError(loadError.message);
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, []);

    const sorted = useMemo(() => {
        const order = { open: 0, draft: 1, closed: 2, archived: 3 };
        return [...periods].sort((a, b) => {
            const byStatus = (order[a.status] ?? 9) - (order[b.status] ?? 9);
            if (byStatus !== 0) return byStatus;
            const year = String(b.academic_year ?? '').localeCompare(String(a.academic_year ?? ''));
            if (year !== 0) return year;
            return String(a.semester ?? '').localeCompare(String(b.semester ?? ''));
        });
    }, [periods]);

    const counts = useMemo(() => ({
        open: periods.filter((period) => period.status === 'open').length,
        draft: periods.filter((period) => period.status === 'draft').length,
        closed: periods.filter((period) => period.status === 'closed').length,
        archived: periods.filter((period) => period.status === 'archived').length,
    }), [periods]);

    function statusOptionsFor(period) {
        if (!period) return ['draft', 'open'];
        const current = period.status;
        return [current, ...(NEXT_STATUSES[current] ?? [])];
    }

    function openCreate() {
        setEditing(null);
        setBaseConfig({});
        setForm({ ...EMPTY_FORM, status: 'draft' });
        setFlags(flagsFromConfig({}));
        setFormError('');
        setEditorOpen(true);
    }

    function openEdit(period) {
        setEditing(period);
        setBaseConfig(period.config && typeof period.config === 'object' && !Array.isArray(period.config) ? period.config : {});
        setForm({
            academic_year: period.academic_year ?? '',
            semester: period.semester ?? '',
            opens_at: toLocalInput(period.opens_at),
            closes_at: toLocalInput(period.closes_at),
            reapplication_opens_at: toLocalInput(period.reapplication_opens_at),
            status: period.status ?? 'draft',
        });
        setFlags(flagsFromConfig(period.config));
        setFormError('');
        setEditorOpen(true);
    }

    function setField(key, value) {
        setForm((prev) => ({ ...prev, [key]: value }));
        setFormError('');
    }

    function setFlag(key, value) {
        setFlags((prev) => ({ ...prev, [key]: value }));
    }

    function buildConfig() {
        // Start from the stored config so keys this console does not manage
        // (existing or future) survive the save untouched.
        const next = { ...baseConfig };
        FLAG_KEYS.forEach((key) => {
            const state = flags[key] ?? 'default';
            if (state === 'default') {
                delete next[key];
            } else {
                next[key] = state === 'true';
            }
        });
        return next;
    }

    async function submit(event) {
        event.preventDefault();
        setSaving(true);
        setFormError('');
        try {
            const payload = {
                id: editing?.id ?? null,
                academic_year: form.academic_year.trim(),
                semester: form.semester.trim(),
                opens_at: fromLocalInput(form.opens_at),
                closes_at: fromLocalInput(form.closes_at),
                reapplication_opens_at: fromLocalInput(form.reapplication_opens_at),
                status: form.status,
                config: buildConfig(),
            };
            await upsertProgramPeriod(payload);
            await loadPeriods();
            setMessage(
                editing
                    ? 'Program period updated. Historical applications under this period were not changed.'
                    : 'Program period created.'
            );
            setEditorOpen(false);
        } catch (saveError) {
            setFormError(rpcErrorMessage(saveError, 'Could not save the program period. Check the values and try again.'));
        } finally {
            setSaving(false);
        }
    }

    if (loading || accessLoading) {
        return (
            <AdminLayout title="Program Periods" subtitle="Configure academic periods, windows and workflow flags.">
                <PageSkeleton rows={4} />
            </AdminLayout>
        );
    }

    const statusChoices = statusOptionsFor(editing);

    return (
        <AdminLayout
            title="Program Periods"
            subtitle="Academic periods, application windows, status and per-period workflow configuration."
        >
            <div className="w-full space-y-4">
                <FormError>{error}</FormError>
                <SuccessNote>{message}</SuccessNote>

                {!canManage && <ReadOnlyNotice />}

                <InfoNotice>
                    Closing or editing a program period changes configuration only — it <span className="font-bold">does not alter
                    historical applications</span>, documents or decisions already submitted under it. Archived periods are
                    permanent and cannot be modified. Only one period may be open at a time; statuses move{' '}
                    <span className="font-mono">draft → open → closed → archived</span>.
                </InfoNotice>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap gap-2">
                        <span className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 shadow-sm">{counts.open} open</span>
                        <span className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 shadow-sm">{counts.draft} draft</span>
                        <span className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-500 shadow-sm">{counts.closed} closed</span>
                        <span className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-400 shadow-sm">{counts.archived} archived</span>
                    </div>
                    {canManage && (
                        <PrimaryButton type="button" onClick={openCreate} className="shrink-0">
                            <Icon path={ICONS.plus} className="h-4 w-4" /> New period
                        </PrimaryButton>
                    )}
                </div>

                {sorted.length === 0 ? (
                    <EmptyState
                        title="No program periods yet"
                        message="Create a program period to define the academic year, semester, application window and workflow flags."
                        icon={<Icon path={ICONS.calendar} className="h-5 w-5" />}
                    />
                ) : (
                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                        {sorted.map((period) => {
                            const config = period.config && typeof period.config === 'object' && !Array.isArray(period.config) ? period.config : {};
                            const entries = Object.entries(config);
                            const unknownKeys = entries.filter(([key]) => !FLAG_KEYS.includes(key));
                            const archived = period.status === 'archived';
                            return (
                                <article key={period.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <h3 className="text-base font-extrabold leading-snug text-[#0E254B]">
                                                AY {period.academic_year} · {period.semester}
                                            </h3>
                                            <p className="mt-0.5 text-[11px] text-slate-400">Period #{period.id}</p>
                                        </div>
                                        <StatusBadge status={period.status} />
                                    </div>

                                    <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
                                        <div>
                                            <dt className="font-bold uppercase tracking-wide text-[10px] text-slate-400">Opens</dt>
                                            <dd className="mt-0.5 text-slate-700">{period.opens_at ? formatDateTime(period.opens_at) : '—'}</dd>
                                        </div>
                                        <div>
                                            <dt className="font-bold uppercase tracking-wide text-[10px] text-slate-400">Closes</dt>
                                            <dd className="mt-0.5 text-slate-700">{period.closes_at ? formatDateTime(period.closes_at) : '—'}</dd>
                                        </div>
                                        <div>
                                            <dt className="font-bold uppercase tracking-wide text-[10px] text-slate-400">Re-application opens</dt>
                                            <dd className="mt-0.5 text-slate-700">{period.reapplication_opens_at ? formatDateTime(period.reapplication_opens_at) : '—'}</dd>
                                        </div>
                                    </dl>

                                    <div className="mt-3 flex-1 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                                            Configuration · {entries.length} key{entries.length === 1 ? '' : 's'} set
                                        </p>
                                        {entries.length === 0 ? (
                                            <p className="mt-1 text-xs text-slate-400">No flags set — system defaults apply.</p>
                                        ) : (
                                            <div className="mt-2 flex flex-wrap gap-1.5">
                                                {entries.map(([key, value]) => (
                                                    <span
                                                        key={key}
                                                        className={`rounded-md px-1.5 py-0.5 font-mono text-[10.5px] ring-1 ${
                                                            unknownKeys.some(([k]) => k === key)
                                                                ? 'bg-purple-50 text-purple-700 ring-purple-200'
                                                                : value === true
                                                                    ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                                                                    : value === false
                                                                        ? 'bg-slate-100 text-slate-500 ring-slate-200'
                                                                        : 'bg-white text-slate-500 ring-slate-200'
                                                        }`}
                                                    >
                                                        {key}: {value === true ? 'on' : value === false ? 'off' : value === null ? 'default' : String(value)}
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-3">
                                        {archived ? (
                                            <p className="flex-1 text-[11px] font-semibold text-slate-400">
                                                Archived — immutable. Existing applications keep their recorded configuration.
                                            </p>
                                        ) : canManage ? (
                                            <button
                                                type="button"
                                                onClick={() => openEdit(period)}
                                                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                            >
                                                <Icon path={ICONS.edit} className="h-3.5 w-3.5" /> Edit period
                                            </button>
                                        ) : (
                                            <p className="flex-1 text-[11px] font-semibold text-slate-400">Read-only — config.manage required to edit.</p>
                                        )}
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                )}
            </div>

            <Modal
                open={editorOpen && canManage}
                onClose={() => setEditorOpen(false)}
                title={editing ? 'Edit program period' : 'New program period'}
                subtitle="Changes apply to future actions only; historical applications are never rewritten."
                maxWidth="max-w-2xl"
            >
                <form onSubmit={submit} className="space-y-5">
                    <InfoNotice tone="amber">
                        Closing or editing this period does not alter applications already submitted under it. An archived
                        period cannot be edited again.
                    </InfoNotice>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field label="Academic year" required hint="e.g. 2026–2027">
                            <TextInput
                                value={form.academic_year}
                                onChange={(event) => setField('academic_year', event.target.value)}
                                placeholder="2026–2027"
                                maxLength={100}
                                required
                            />
                        </Field>
                        <Field label="Semester" required hint="Free text · suggestions shown">
                            <TextInput
                                list="period-semester-options"
                                value={form.semester}
                                onChange={(event) => setField('semester', event.target.value)}
                                placeholder="1st Semester"
                                maxLength={100}
                                required
                            />
                            <datalist id="period-semester-options">
                                {SEMESTER_OPTIONS.map((semester) => (
                                    <option key={semester} value={semester} />
                                ))}
                            </datalist>
                        </Field>
                    </div>

                    <Field
                        label="Status"
                        hint={editing ? 'Only valid next statuses are offered' : 'New periods start as draft or open'}
                    >
                        <Select value={form.status} onChange={(event) => setField('status', event.target.value)}>
                            {statusChoices.map((status) => (
                                <option key={status} value={status}>
                                    {status}
                                    {editing && status !== editing.status ? ' (next status)' : ''}
                                </option>
                            ))}
                        </Select>
                    </Field>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <Field label="Opens at" hint="Local time">
                            <TextInput
                                type="datetime-local"
                                value={form.opens_at}
                                onChange={(event) => setField('opens_at', event.target.value)}
                            />
                        </Field>
                        <Field label="Closes at" hint="After opening">
                            <TextInput
                                type="datetime-local"
                                value={form.closes_at}
                                onChange={(event) => setField('closes_at', event.target.value)}
                            />
                        </Field>
                        <Field label="Re-application opens at" hint="Optional">
                            <TextInput
                                type="datetime-local"
                                value={form.reapplication_opens_at}
                                onChange={(event) => setField('reapplication_opens_at', event.target.value)}
                            />
                        </Field>
                    </div>
                    <p className="-mt-2 text-[11px] leading-relaxed text-slate-400">
                        Dates are saved in UTC from your local time. Clearing a date removes the limit it represents.
                        Leave a flag on “Not set” to keep the system default (separation-of-duties flags have their own
                        defaults).
                    </p>

                    <div className="space-y-4">
                        {FLAG_GROUPS.map((group) => (
                            <fieldset key={group.title} className="rounded-xl border border-slate-200 p-3.5">
                                <legend className="px-1 text-[11px] font-bold uppercase tracking-wider text-[#0E254B]">{group.title}</legend>
                                <div className="space-y-2.5">
                                    {group.flags.map((flag) => (
                                        <div key={flag.key} className="flex flex-col gap-1.5 rounded-lg bg-slate-50/70 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                                            <div className="min-w-0">
                                                <p className="text-xs font-bold text-slate-700">{flag.label}</p>
                                                <p className="font-mono text-[10px] text-slate-400">{flag.key}</p>
                                                {flag.hint && <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{flag.hint}</p>}
                                            </div>
                                            <Select
                                                aria-label={`${flag.label} configuration value`}
                                                value={flags[flag.key] ?? 'default'}
                                                onChange={(event) => setFlag(flag.key, event.target.value)}
                                                className="w-full py-1.5 text-xs sm:w-36 sm:shrink-0"
                                            >
                                                <option value="default">Not set</option>
                                                <option value="true">On</option>
                                                <option value="false">Off</option>
                                            </Select>
                                        </div>
                                    ))}
                                </div>
                            </fieldset>
                        ))}
                    </div>

                    <FormError>{formError}</FormError>

                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <SecondaryButton type="button" onClick={() => setEditorOpen(false)}>Cancel</SecondaryButton>
                        <PrimaryButton type="submit" disabled={saving}>
                            {saving ? 'Saving…' : editing ? 'Save changes' : 'Create period'}
                        </PrimaryButton>
                    </div>
                </form>
            </Modal>
        </AdminLayout>
    );
}
