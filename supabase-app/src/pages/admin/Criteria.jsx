import { useEffect, useMemo, useState } from 'react';
import AdminLayout from '@/layouts/AdminLayout';
import {
    fetchAdminEligibilityCriteria,
    fetchProgramPeriods,
    peekAdminEligibilityCriteria,
    peekProgramPeriods,
    rpcErrorMessage,
    upsertEligibilityCriterion,
} from '@/lib/data';
import useWindowsDesktop from '@/lib/useWindowsDesktop';
import useAjaxList from '@/lib/useAjaxList';
import { Icon, ICONS } from '@/components/icons';
import { EmptyState } from '@/components/ui';
import Modal from '@/components/Modal';
import PageSkeleton from '@/components/PageSkeleton';
import Pagination from '@/components/Pagination';
import { Field, FormError, PrimaryButton, SecondaryButton, Select, SuccessNote, TextInput, Textarea } from '@/components/Form';
import {
    InfoNotice,
    PeriodSelect,
    ReadOnlyNotice,
    ToggleRow,
    parseJsonObject,
    periodLabel,
    periodStatusLabel,
    prettyJson,
    useConfigAccess,
    usePeriodPicker,
} from '@/components/ConfigControls';

const PAGE_SIZE = 8;

const TYPES = [
    { value: 'boolean', label: 'Boolean — pass/fail condition' },
    { value: 'threshold', label: 'Threshold — compares against a set limit' },
    { value: 'manual', label: 'Manual — staff judgment' },
];

const TYPE_LABEL = TYPES.reduce((map, type) => {
    map[type.value] = type.label.split(' — ')[0];
    return map;
}, {});

const EMPTY_FORM = {
    code: '',
    label: '',
    description: '',
    criterion_type: 'manual',
    rule: '{}',
    is_required: false,
    sort_order: 0,
    is_active: true,
};

function Chip({ children, tone = 'slate' }) {
    const tones = {
        slate: 'bg-slate-100 text-slate-600',
        green: 'bg-emerald-50 text-emerald-700',
        amber: 'bg-amber-50 text-amber-700',
        blue: 'bg-blue-50 text-blue-700',
        gray: 'bg-slate-200 text-slate-500',
        purple: 'bg-purple-50 text-purple-700',
    };
    return <span className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold ${tones[tone] ?? tones.slate}`}>{children}</span>;
}

function thresholdTextOf(rule) {
    if (!rule || typeof rule !== 'object' || Array.isArray(rule)) return '';
    const value = rule.threshold;
    if (value === null || value === undefined) return '';
    return String(value);
}

/** Plain-language summary of a criterion rule for list displays. */
function ruleSummary(row) {
    const rule = row?.rule && typeof row.rule === 'object' && !Array.isArray(row.rule) ? row.rule : {};
    const hasThreshold = 'threshold' in rule;
    const blank = !hasThreshold || rule.threshold === null || rule.threshold === undefined || rule.threshold === '';
    if (!blank) return `Threshold: ${rule.threshold}`;
    if (row?.criterion_type === 'threshold') return 'Limit not set yet';
    if (row?.criterion_type === 'boolean') return 'Pass / fail check';
    return 'Staff judgment';
}

/** Writes the friendly threshold field into the rule JSON text. */
function withThreshold(ruleText, rawValue) {
    let current = {};
    try {
        const parsed = JSON.parse(String(ruleText ?? '').trim() || '{}');
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) current = parsed;
    } catch {
        current = {};
    }
    const next = { ...current };
    const trimmed = String(rawValue ?? '').trim();
    if (trimmed === '') {
        delete next.threshold;
    } else {
        const numeric = Number(trimmed);
        next.threshold = Number.isFinite(numeric) ? numeric : trimmed;
    }
    return prettyJson(next);
}

export default function AdminCriteria() {
    const windowsDesktop = useWindowsDesktop();
    const { loading: accessLoading, canManage } = useConfigAccess();
    const [message, setMessage] = useState('');
    const [page, setPage] = useState(1);

    const {
        rows: periods,
        loading: loadingPeriods,
        error: periodsError,
    } = useAjaxList('periods', fetchProgramPeriods, peekProgramPeriods);

    const { periodId, setPeriodId, selected: selectedPeriod } = usePeriodPicker(periods);

    const {
        rows: criteria,
        loading: loadingRows,
        refreshing: refreshingRows,
        error: rowsError,
        reload: reloadCriteria,
    } = useAjaxList(periodId, fetchAdminEligibilityCriteria, peekAdminEligibilityCriteria);

    const [editorOpen, setEditorOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [threshold, setThreshold] = useState('');
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');

    const archived = selectedPeriod?.status === 'archived';
    const editable = canManage && !archived;

    const sorted = useMemo(
        () => [...criteria].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id),
        [criteria]
    );

    const counts = useMemo(() => ({
        total: criteria.length,
        active: criteria.filter((row) => row.is_active).length,
        blankThresholds: criteria.filter((row) => {
            const rule = row.rule && typeof row.rule === 'object' ? row.rule : {};
            return (row.criterion_type === 'threshold' || 'threshold' in rule) && (rule.threshold === null || rule.threshold === undefined || rule.threshold === '');
        }).length,
    }), [criteria]);

    useEffect(() => {
        setPage(1);
    }, [periodId, sorted.length]);

    const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const paged = sorted.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    function openCreate() {
        const nextSort = criteria.length
            ? Math.max(...criteria.map((row) => Number(row.sort_order) || 0)) + 1
            : 0;
        setEditing(null);
        setForm({ ...EMPTY_FORM, rule: '{}', sort_order: nextSort });
        setThreshold('');
        setFormError('');
        setEditorOpen(true);
    }

    function openEdit(row) {
        const rule = row.rule && typeof row.rule === 'object' && !Array.isArray(row.rule) ? row.rule : {};
        setEditing(row);
        setForm({
            code: row.code ?? '',
            label: row.label ?? '',
            description: row.description ?? '',
            criterion_type: row.criterion_type ?? 'manual',
            rule: prettyJson(rule),
            is_required: !!row.is_required,
            sort_order: row.sort_order ?? 0,
            is_active: !!row.is_active,
        });
        setThreshold(thresholdTextOf(rule));
        setFormError('');
        setEditorOpen(true);
    }

    function setField(key, value) {
        setForm((prev) => ({ ...prev, [key]: value }));
        setFormError('');
    }

    function onThresholdChange(value) {
        setThreshold(value);
        setForm((prev) => ({ ...prev, rule: withThreshold(prev.rule, value) }));
        setFormError('');
    }

    async function submit(event) {
        event.preventDefault();
        setSaving(true);
        setFormError('');
        try {
            const parsed = parseJsonObject(form.rule, 'Rule');
            if (!parsed.ok) {
                setFormError(parsed.error);
                return;
            }
            const payload = {
                id: editing?.id ?? null,
                period_id: periodId ? Number(periodId) : null,
                code: form.code.trim().toLowerCase(),
                label: form.label.trim(),
                description: form.description.trim() || null,
                criterion_type: form.criterion_type,
                rule: parsed.value,
                is_required: !!form.is_required,
                sort_order: Number.isFinite(Number(form.sort_order)) ? Math.trunc(Number(form.sort_order)) : 0,
                is_active: !!form.is_active,
            };
            await upsertEligibilityCriterion(payload);
            await reloadCriteria();
            setMessage(
                editing
                    ? `Criterion updated for ${periodLabel(selectedPeriod)}. Existing applications were not re-evaluated.`
                    : `Criterion added to ${periodLabel(selectedPeriod)}.`
            );
            setEditorOpen(false);
        } catch (saveError) {
            setFormError(rpcErrorMessage(saveError, 'Could not save the eligibility criterion. Check the values and try again.'));
        } finally {
            setSaving(false);
        }
    }

    if (loadingPeriods || accessLoading) {
        return (
            <AdminLayout title="Eligibility Criteria" subtitle="Evaluation criteria configured per program period.">
                <PageSkeleton rows={4} />
            </AdminLayout>
        );
    }

    return (
        <AdminLayout
            title="Eligibility Criteria"
            subtitle="Evaluation criteria for each program period — type, rule, required flag and display order."
        >
            <div className="panel-table-page w-full space-y-4">
                <FormError>{periodsError}</FormError>
                <SuccessNote>{message}</SuccessNote>

                {!canManage && <ReadOnlyNotice />}

                <InfoNotice>
                    Criteria apply to the <span className="font-bold">selected period only</span> and never rewrite historical
                    applications. Income ceiling and academic standing thresholds start with no limit set until NEAP
                    configures them — set the limit in the form below or leave it blank. Archived periods are read-only.
                </InfoNotice>

                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                        <PeriodSelect periods={periods} value={periodId} onChange={setPeriodId} disabled={!periods.length} />
                        {editable && (
                            <PrimaryButton type="button" onClick={openCreate} disabled={!periodId} className="w-full sm:w-auto">
                                <Icon path={ICONS.plus} className="h-4 w-4" /> New criterion
                            </PrimaryButton>
                        )}
                    </div>
                    {selectedPeriod && (
                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                            <span className="font-bold uppercase tracking-wide text-[10px] text-slate-400">Selected</span>
                            <span className="font-semibold text-slate-700">{periodLabel(selectedPeriod)}</span>
                            <Chip tone={selectedPeriod.status === 'open' ? 'green' : selectedPeriod.status === 'archived' ? 'gray' : 'amber'}>
                                {periodStatusLabel(selectedPeriod.status)}
                            </Chip>
                            {archived && <span className="text-[11px] font-semibold text-slate-400">Archived periods cannot be modified.</span>}
                            {!archived && !canManage && (
                                <span className="text-[11px] font-semibold text-slate-400">Editing requires administrator permission.</span>
                            )}
                            {criteria.length > 0 && (
                                <span className="ml-auto flex flex-wrap gap-1.5">
                                    <Chip>{counts.total} total</Chip>
                                    <Chip tone="green">{counts.active} active</Chip>
                                    {counts.blankThresholds > 0 && (
                                        <Chip tone="amber">{counts.blankThresholds} limit(s) not set</Chip>
                                    )}
                                </span>
                            )}
                        </div>
                    )}
                </div>

                {!periodId ? (
                    <EmptyState
                        title="No program period selected"
                        message="Create a program period first; eligibility criteria are configured per period."
                        icon={<Icon path={ICONS.calendar} className="h-5 w-5" />}
                    />
                ) : windowsDesktop ? (
                    rowsError && sorted.length === 0 ? (
                        <FormError>{rowsError}</FormError>
                    ) : !loadingRows && sorted.length === 0 ? (
                        <EmptyState
                            title="No eligibility criteria for this period"
                            message={
                                editable
                                    ? 'Add a criterion to describe how applicants are evaluated for this period.'
                                    : 'No criteria have been configured for this period yet.'
                            }
                            icon={<Icon path={ICONS.shield} className="h-5 w-5" />}
                        />
                    ) : (
                        <>
                            {rowsError && <FormError>{rowsError}</FormError>}
                            <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                                {refreshingRows && <div className="ajax-loader-bar" aria-hidden="true" />}
                                <div className={`overflow-x-auto transition-opacity duration-200 ${refreshingRows ? 'pointer-events-none opacity-60 delay-150' : ''}`}>
                                    <table className="data-table w-full text-sm">
                                        <thead>
                                            <tr className="border-b border-slate-200 bg-slate-50">
                                                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">#</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Criterion</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Type</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Rule</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Status</th>
                                                <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-500">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {sorted.length === 0 ? (
                                                <tr>
                                                    <td colSpan={6} data-label="" className="px-5 py-10 text-center text-xs text-slate-500">
                                                        Loading criteria…
                                                    </td>
                                                </tr>
                                            ) : paged.map((row) => {
                                            const rule = row.rule && typeof row.rule === 'object' && !Array.isArray(row.rule) ? row.rule : {};
                                            const hasThresholdKey = 'threshold' in rule;
                                            const thresholdBlank = hasThresholdKey && (rule.threshold === null || rule.threshold === undefined || rule.threshold === '');
                                            return (
                                                <tr key={row.id} className={`transition-colors hover:bg-slate-50 ${row.is_active ? '' : 'opacity-75'}`}>
                                                    <td data-label="#" className="px-5 py-3 align-top font-mono text-xs text-slate-500">#{row.sort_order ?? 0}</td>
                                                    <td data-label="Criterion" className="px-5 py-3 align-top">
                                                        <p className="font-semibold text-slate-800">{row.label}</p>
                                                        {row.description && (
                                                            <p className="mt-1 line-clamp-2 max-w-xl text-[11px] leading-relaxed text-slate-500">{row.description}</p>
                                                        )}
                                                    </td>
                                                    <td data-label="Type" className="px-5 py-3 align-top">
                                                        <Chip tone="purple">{TYPE_LABEL[row.criterion_type] ?? 'Manual'}</Chip>
                                                    </td>
                                                    <td data-label="Rule" className="px-5 py-3 align-top">
                                                        <span className={`text-xs font-semibold ${thresholdBlank ? 'text-amber-700' : 'text-slate-600'}`}>
                                                            {ruleSummary(row)}
                                                        </span>
                                                    </td>
                                                    <td data-label="Status" className="px-5 py-3 align-top">
                                                        <div className="flex flex-col items-start gap-1">
                                                            <Chip tone={row.is_active ? 'green' : 'gray'}>{row.is_active ? 'Active' : 'Inactive'}</Chip>
                                                            <Chip tone={row.is_required ? 'blue' : 'slate'}>{row.is_required ? 'Required' : 'Optional'}</Chip>
                                                            {thresholdBlank && <Chip tone="amber">Limit not set</Chip>}
                                                        </div>
                                                    </td>
                                                    <td data-label="Actions" className="px-5 py-3 text-right align-top">
                                                        {editable ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => openEdit(row)}
                                                                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                                            >
                                                                <Icon path={ICONS.edit} className="h-3.5 w-3.5" /> Edit criterion
                                                            </button>
                                                        ) : (
                                                            <span className="text-[11px] font-semibold text-slate-400">
                                                                {archived ? 'Archived period — read-only.' : 'Read-only — administrator permission required to edit.'}
                                                            </span>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                            {sorted.length > 0 && (
                                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                                    <Pagination
                                        page={currentPage}
                                        pageSize={PAGE_SIZE}
                                        total={sorted.length}
                                        onPageChange={setPage}
                                        noun="criterion"
                                        nounPlural="criteria"
                                        extra={`${counts.active} active${counts.blankThresholds > 0 ? ` · ${counts.blankThresholds} limit(s) not set` : ''}`}
                                    />
                                </div>
                            )}
                        </>
                    )
                ) : loadingRows ? (
                    <PageSkeleton variant="list" rows={3} />
                ) : rowsError ? (
                    <FormError>{rowsError}</FormError>
                ) : sorted.length === 0 ? (
                    <EmptyState
                        title="No eligibility criteria for this period"
                        message={
                            editable
                                ? 'Add a criterion to describe how applicants are evaluated for this period.'
                                : 'No criteria have been configured for this period yet.'
                        }
                        icon={<Icon path={ICONS.shield} className="h-5 w-5" />}
                    />
                ) : (
                    <>
                        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                            {paged.map((row) => {
                            const rule = row.rule && typeof row.rule === 'object' && !Array.isArray(row.rule) ? row.rule : {};
                            const hasThresholdKey = 'threshold' in rule;
                            const thresholdBlank = hasThresholdKey && (rule.threshold === null || rule.threshold === undefined || rule.threshold === '');
                            return (
                                <article key={row.id} className={`flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${row.is_active ? '' : 'opacity-80'}`}>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10.5px] font-bold text-slate-600">
                                            #{row.sort_order ?? 0}
                                        </span>
                                        <Chip tone={row.is_active ? 'green' : 'gray'}>{row.is_active ? 'Active' : 'Inactive'}</Chip>
                                        <Chip tone={row.is_required ? 'blue' : 'slate'}>{row.is_required ? 'Required' : 'Optional'}</Chip>
                                        <Chip tone="purple">{TYPE_LABEL[row.criterion_type] ?? 'Manual'}</Chip>
                                        {thresholdBlank && <Chip tone="amber">Limit not set</Chip>}
                                    </div>

                                    <h3 className="mt-2 text-sm font-extrabold leading-snug text-[#0E254B]">{row.label}</h3>
                                    {row.description && (
                                        <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-slate-500">{row.description}</p>
                                    )}

                                    <div className="mt-3 flex-1 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                                        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Rule</p>
                                        <p className={`mt-1 text-xs font-semibold ${thresholdBlank ? 'text-amber-700' : 'text-slate-600'}`}>
                                            {ruleSummary(row)}
                                        </p>
                                    </div>

                                    <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-3">
                                        {editable ? (
                                            <button
                                                type="button"
                                                onClick={() => openEdit(row)}
                                                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                            >
                                                <Icon path={ICONS.edit} className="h-3.5 w-3.5" /> Edit criterion
                                            </button>
                                        ) : (
                                            <p className="flex-1 text-[11px] font-semibold text-slate-400">
                                                {archived ? 'Archived period — read-only.' : 'Read-only — administrator permission required to edit.'}
                                            </p>
                                        )}
                                    </div>
                                </article>
                            );
                        })}
                        </div>

                        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                            <Pagination
                                page={currentPage}
                                pageSize={PAGE_SIZE}
                                total={sorted.length}
                                onPageChange={setPage}
                                noun="criterion"
                                nounPlural="criteria"
                                extra={`${counts.active} active${counts.blankThresholds > 0 ? ` · ${counts.blankThresholds} limit(s) not set` : ''}`}
                            />
                        </div>
                    </>
                )}
            </div>

            <Modal
                open={editorOpen && editable}
                onClose={() => setEditorOpen(false)}
                title={editing ? 'Edit eligibility criterion' : 'New eligibility criterion'}
                subtitle={`Applies to ${periodLabel(selectedPeriod)} only — existing applications are not re-evaluated.`}
                maxWidth="max-w-xl"
            >
                <form onSubmit={submit} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field label="Criterion code" required hint="Short reference — lowercase letters, numbers and underscores only">
                            <TextInput
                                value={form.code}
                                onChange={(event) => setField('code', event.target.value.toLowerCase())}
                                placeholder="e.g. income_limit"
                                maxLength={64}
                                required
                            />
                        </Field>
                        <Field label="Criterion type" required>
                            <Select value={form.criterion_type} onChange={(event) => setField('criterion_type', event.target.value)}>
                                {TYPES.map((type) => (
                                    <option key={type.value} value={type.value}>{type.label}</option>
                                ))}
                            </Select>
                        </Field>
                    </div>

                    <Field label="Label" required hint={`${form.label.length}/200`}>
                        <TextInput
                            value={form.label}
                            onChange={(event) => setField('label', event.target.value)}
                            placeholder="e.g. Annual family income within ceiling"
                            maxLength={200}
                            required
                        />
                    </Field>

                    <Field label="Description" hint="Optional">
                        <Textarea
                            value={form.description}
                            onChange={(event) => setField('description', event.target.value)}
                            rows={2}
                            placeholder="Explain the criterion to reviewers…"
                        />
                    </Field>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                        <Field label="Threshold" hint="Optional · leave blank until NEAP sets the ceiling or standing">
                            <TextInput
                                value={threshold}
                                onChange={(event) => onThresholdChange(event.target.value)}
                                placeholder="No limit set (blank)"
                                inputMode="decimal"
                            />
                        </Field>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                            Income ceiling and academic standing limits stay blank until NEAP configures them.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field label="Sort order" hint="Lower numbers appear first">
                            <TextInput
                                type="number"
                                step="1"
                                value={form.sort_order}
                                onChange={(event) => setField('sort_order', event.target.value)}
                            />
                        </Field>
                        <div className="flex flex-col justify-end">
                            <ToggleRow
                                label="Required"
                                checked={form.is_required}
                                onChange={(value) => setField('is_required', value)}
                            />
                        </div>
                    </div>

                    <ToggleRow
                        label="Active"
                        hint="Inactive criteria stay stored but are hidden from evaluation."
                        checked={form.is_active}
                        onChange={(value) => setField('is_active', value)}
                    />

                    <FormError>{formError}</FormError>

                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <SecondaryButton type="button" onClick={() => setEditorOpen(false)}>Cancel</SecondaryButton>
                        <PrimaryButton type="submit" disabled={saving}>
                            {saving ? 'Saving…' : editing ? 'Save changes' : 'Add criterion'}
                        </PrimaryButton>
                    </div>
                </form>
            </Modal>
        </AdminLayout>
    );
}
