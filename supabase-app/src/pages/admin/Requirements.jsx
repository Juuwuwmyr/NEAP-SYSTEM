import { useEffect, useMemo, useState } from 'react';
import AdminLayout from '@/layouts/AdminLayout';
import {
    fetchPeriodRequirements,
    fetchProgramPeriods,
    peekPeriodRequirements,
    peekProgramPeriods,
    rpcErrorMessage,
    upsertPeriodRequirement,
} from '@/lib/data';
import { DOCUMENTS, DOCUMENT_LABELS } from '@/constants/scholarship';
import { humanize } from '@/lib/format';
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
    periodLabel,
    periodStatusLabel,
    useConfigAccess,
    usePeriodPicker,
} from '@/components/ConfigControls';

// document_type enum labels accepted by upsert_period_requirement.
const PAGE_SIZE = 8;

const KEY_OPTIONS = [
    ...DOCUMENTS.map((doc) => ({ key: doc.key, label: doc.label })),
    { key: 'others', label: 'Others' },
];

const MODES = [
    { value: 'camera', label: 'Camera capture' },
    { value: 'upload', label: 'File upload' },
    { value: 'f2f', label: 'Face-to-face (NEAP office)' },
];

const MODE_LABEL = MODES.reduce((map, mode) => {
    map[mode.value] = mode.label;
    return map;
}, {});

const APPLIES_TO = [
    { value: 'all', label: 'All students' },
    { value: 'college', label: 'College students only' },
    { value: 'shs', label: 'Senior High School students only' },
];

const APPLIES_LABEL = APPLIES_TO.reduce((map, item) => {
    map[item.value] = item.label;
    return map;
}, {});

/** Reads the stored applicability object without exposing its structure. */
function appliesToMode(applicability) {
    const source = applicability && typeof applicability === 'object' && !Array.isArray(applicability) ? applicability : {};
    const levels = Array.isArray(source.level) ? source.level.map((item) => String(item).toLowerCase()) : [];
    if (levels.length === 0) return 'all';
    if (levels.includes('college') && levels.includes('shs')) return 'all';
    if (levels.length === 1 && levels[0] === 'college') return 'college';
    if (levels.length === 1 && (levels[0] === 'shs' || levels[0] === 'senior_high')) return 'shs';
    return 'all';
}

function appliesToRest(applicability) {
    const source = applicability && typeof applicability === 'object' && !Array.isArray(applicability) ? applicability : {};
    const extra = { ...source };
    delete extra.level;
    return extra;
}

function appliesToText(applicability) {
    const mode = appliesToMode(applicability);
    const source = applicability && typeof applicability === 'object' && !Array.isArray(applicability) ? applicability : {};
    const levels = Array.isArray(source.level) ? source.level.map((item) => String(item).toLowerCase()) : [];
    const known = levels.every((item) => item === 'college' || item === 'shs' || item === 'senior_high');
    if (!known) return levels.map((item) => humanize(item)).join(' · ') || 'All students';
    return APPLIES_LABEL[mode] ?? 'All students';
}

const EMPTY_FORM = {
    requirement_key: KEY_OPTIONS[0]?.key ?? '',
    label: '',
    submission_mode: 'camera',
    is_required: true,
    sort_order: 0,
    instructions: '',
    is_active: true,
};

function Chip({ children, tone = 'slate' }) {
    const tones = {
        slate: 'bg-slate-100 text-slate-600',
        green: 'bg-emerald-50 text-emerald-700',
        amber: 'bg-amber-50 text-amber-700',
        blue: 'bg-blue-50 text-blue-700',
        gray: 'bg-slate-200 text-slate-500',
    };
    return <span className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold ${tones[tone] ?? tones.slate}`}>{children}</span>;
}

export default function AdminRequirements() {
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
        rows: requirements,
        loading: loadingReqs,
        refreshing: refreshingReqs,
        error: reqError,
        reload: reloadRequirements,
    } = useAjaxList(periodId, fetchPeriodRequirements, peekPeriodRequirements);

    const [editorOpen, setEditorOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [appliesTo, setAppliesTo] = useState('all');
    const [appliesToExtra, setAppliesToExtra] = useState({});
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');

    const archived = selectedPeriod?.status === 'archived';
    const editable = canManage && !archived;

    const sorted = useMemo(
        () => [...requirements].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id),
        [requirements]
    );

    const counts = useMemo(() => ({
        total: requirements.length,
        required: requirements.filter((row) => row.is_required).length,
        active: requirements.filter((row) => row.is_active).length,
    }), [requirements]);

    useEffect(() => {
        setPage(1);
    }, [periodId, sorted.length]);

    const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const paged = sorted.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    function openCreate() {
        const nextSort = requirements.length
            ? Math.max(...requirements.map((row) => Number(row.sort_order) || 0)) + 1
            : 0;
        setEditing(null);
        setForm({ ...EMPTY_FORM, sort_order: nextSort });
        setAppliesTo('all');
        setAppliesToExtra({});
        setFormError('');
        setEditorOpen(true);
    }

    function openEdit(row) {
        setEditing(row);
        setForm({
            requirement_key: row.requirement_key ?? '',
            label: row.label ?? '',
            submission_mode: row.submission_mode ?? 'camera',
            is_required: !!row.is_required,
            sort_order: row.sort_order ?? 0,
            instructions: row.instructions ?? '',
            is_active: !!row.is_active,
        });
        setAppliesTo(appliesToMode(row.applicability));
        setAppliesToExtra(appliesToRest(row.applicability));
        setFormError('');
        setEditorOpen(true);
    }

    function setField(key, value) {
        setForm((prev) => ({ ...prev, [key]: value }));
        setFormError('');
    }

    function buildApplicability() {
        const next = { ...appliesToExtra };
        if (appliesTo === 'college') next.level = ['college'];
        else if (appliesTo === 'shs') next.level = ['shs'];
        else delete next.level;
        return next;
    }

    async function submit(event) {
        event.preventDefault();
        setSaving(true);
        setFormError('');
        try {
            const payload = {
                id: editing?.id ?? null,
                period_id: periodId ? Number(periodId) : null,
                requirement_key: form.requirement_key,
                label: form.label.trim(),
                submission_mode: form.submission_mode,
                is_required: form.is_required,
                sort_order: Number.isFinite(Number(form.sort_order)) ? Math.trunc(Number(form.sort_order)) : 0,
                applicability: buildApplicability(),
                instructions: form.instructions.trim() || null,
                is_active: form.is_active,
            };
            await upsertPeriodRequirement(payload);
            await reloadRequirements();
            setMessage(
                editing
                    ? `Requirement updated for ${periodLabel(selectedPeriod)}. Historical applications were not changed.`
                    : `Requirement added to ${periodLabel(selectedPeriod)}.`
            );
            setEditorOpen(false);
        } catch (saveError) {
            setFormError(rpcErrorMessage(saveError, 'Could not save the requirement. Check the values and try again.'));
        } finally {
            setSaving(false);
        }
    }

    if (loadingPeriods || accessLoading) {
        return (
            <AdminLayout title="Program Requirements" subtitle="Documentary requirements configured per program period.">
                <PageSkeleton rows={4} />
            </AdminLayout>
        );
    }

    const keyOptions = editing && form.requirement_key && !KEY_OPTIONS.some((option) => option.key === form.requirement_key)
        ? [...KEY_OPTIONS, { key: form.requirement_key, label: humanize(form.requirement_key) }]
        : KEY_OPTIONS;

    return (
        <AdminLayout
            title="Program Requirements"
            subtitle="Documentary requirements for each program period — submission mode, order, applicability and instructions."
        >
            <div className="panel-table-page w-full space-y-4">
                <FormError>{periodsError}</FormError>
                <SuccessNote>{message}</SuccessNote>

                {!canManage && <ReadOnlyNotice />}

                <InfoNotice>
                    Requirement changes apply to the <span className="font-bold">selected period only</span>. Saving never
                    rewrites historical applications — applications already submitted keep the requirements and document
                    records they were processed with. Requirements of an archived period are read-only.
                </InfoNotice>

                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                        <PeriodSelect periods={periods} value={periodId} onChange={setPeriodId} disabled={!periods.length} />
                        {editable && (
                            <PrimaryButton type="button" onClick={openCreate} disabled={!periodId} className="w-full sm:w-auto">
                                <Icon path={ICONS.plus} className="h-4 w-4" /> New requirement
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
                            {requirements.length > 0 && (
                                <span className="ml-auto flex flex-wrap gap-1.5">
                                    <Chip>{counts.total} total</Chip>
                                    <Chip tone="blue">{counts.required} required</Chip>
                                    <Chip tone="green">{counts.active} active</Chip>
                                </span>
                            )}
                        </div>
                    )}
                </div>

                {!periodId ? (
                    <EmptyState
                        title="No program period selected"
                        message="Create a program period first; requirements are configured per period."
                        icon={<Icon path={ICONS.calendar} className="h-5 w-5" />}
                    />
                ) : windowsDesktop ? (
                    reqError && sorted.length === 0 ? (
                        <FormError>{reqError}</FormError>
                    ) : !loadingReqs && sorted.length === 0 ? (
                        <EmptyState
                            title="No requirements for this period"
                            message={
                                editable
                                    ? 'Add a requirement to tell students which documents to capture or upload for this period.'
                                    : 'No requirements have been configured for this period yet.'
                            }
                            icon={<Icon path={ICONS.clipboard} className="h-5 w-5" />}
                        />
                    ) : (
                        <>
                            {reqError && <FormError>{reqError}</FormError>}
                            <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                                {refreshingReqs && <div className="ajax-loader-bar" aria-hidden="true" />}
                                <div className={`overflow-x-auto transition-opacity duration-200 ${refreshingReqs ? 'pointer-events-none opacity-60 delay-150' : ''}`}>
                                    <table className="data-table w-full text-sm">
                                        <thead>
                                            <tr className="border-b border-slate-200 bg-slate-50">
                                                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">#</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Requirement</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Mode</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Applicability</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Min. state</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Status</th>
                                                <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-500">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {sorted.length === 0 ? (
                                                <tr>
                                                    <td colSpan={7} data-label="" className="px-5 py-10 text-center text-xs text-slate-500">
                                                        Loading requirements…
                                                    </td>
                                                </tr>
                                            ) : paged.map((row) => (
                                                <tr key={row.id} className={`transition-colors hover:bg-slate-50 ${row.is_active ? '' : 'opacity-75'}`}>
                                                    <td data-label="#" className="px-5 py-3 align-top font-mono text-xs text-slate-500">#{row.sort_order ?? 0}</td>
                                                    <td data-label="Requirement" className="px-5 py-3 align-top">
                                                        <p className="font-semibold text-slate-800">{row.label}</p>
                                                        {row.instructions && (
                                                            <p className="mt-1 line-clamp-2 max-w-xl text-[11px] leading-relaxed text-slate-500">{row.instructions}</p>
                                                        )}
                                                    </td>
                                                    <td data-label="Mode" className="px-5 py-3 align-top">
                                                        <Chip tone="amber">{MODE_LABEL[row.submission_mode] ?? 'Submission'}</Chip>
                                                    </td>
                                                    <td data-label="Applicability" className="px-5 py-3 align-top">
                                                        <span className="text-xs font-semibold text-slate-600">{appliesToText(row.applicability)}</span>
                                                    </td>
                                                    <td data-label="Min. state" className="px-5 py-3 align-top">
                                                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{humanize(row.min_state ?? 'verified')}</span>
                                                    </td>
                                                    <td data-label="Status" className="px-5 py-3 align-top">
                                                        <div className="flex flex-col items-start gap-1">
                                                            <Chip tone={row.is_active ? 'green' : 'gray'}>{row.is_active ? 'Active' : 'Inactive'}</Chip>
                                                            <Chip tone={row.is_required ? 'blue' : 'slate'}>{row.is_required ? 'Required' : 'Optional'}</Chip>
                                                        </div>
                                                    </td>
                                                    <td data-label="Actions" className="px-5 py-3 text-right align-top">
                                                        {editable ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => openEdit(row)}
                                                                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                                            >
                                                                <Icon path={ICONS.edit} className="h-3.5 w-3.5" /> Edit requirement
                                                            </button>
                                                        ) : (
                                                            <span className="text-[11px] font-semibold text-slate-400">
                                                                {archived ? 'Archived period — read-only.' : 'Read-only — administrator permission required to edit.'}
                                                            </span>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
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
                                        noun="requirement"
                                        extra={`${counts.required} required · ${counts.active} active`}
                                    />
                                </div>
                            )}
                        </>
                    )
                ) : loadingReqs ? (
                    <PageSkeleton variant="list" rows={3} />
                ) : reqError ? (
                    <FormError>{reqError}</FormError>
                ) : sorted.length === 0 ? (
                    <EmptyState
                        title="No requirements for this period"
                        message={
                            editable
                                ? 'Add a requirement to tell students which documents to capture or upload for this period.'
                                : 'No requirements have been configured for this period yet.'
                        }
                        icon={<Icon path={ICONS.clipboard} className="h-5 w-5" />}
                    />
                ) : (
                    <>
                        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                            {paged.map((row) => (
                            <article key={row.id} className={`flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${row.is_active ? '' : 'opacity-80'}`}>
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10.5px] font-bold text-slate-600">
                                                #{row.sort_order ?? 0}
                                            </span>
                                            <Chip tone={row.is_active ? 'green' : 'gray'}>{row.is_active ? 'Active' : 'Inactive'}</Chip>
                                            <Chip tone={row.is_required ? 'blue' : 'slate'}>{row.is_required ? 'Required' : 'Optional'}</Chip>
                                            <Chip tone="amber">{MODE_LABEL[row.submission_mode] ?? 'Submission'}</Chip>
                                        </div>
                                        <h3 className="mt-2 text-sm font-extrabold leading-snug text-[#0E254B]">{row.label}</h3>
                                    </div>
                                </div>

                                <dl className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                                    <div>
                                        <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Applies to</dt>
                                        <dd className="mt-0.5 text-slate-600">{appliesToText(row.applicability)}</dd>
                                    </div>
                                    <div>
                                        <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Minimum state (read-only)</dt>
                                        <dd className="mt-0.5 text-slate-600">
                                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold">{humanize(row.min_state ?? 'verified')}</span>
                                        </dd>
                                    </div>
                                </dl>

                                {row.instructions && (
                                    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-500">{row.instructions}</p>
                                )}

                                <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-3">
                                    {editable ? (
                                        <button
                                            type="button"
                                            onClick={() => openEdit(row)}
                                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                        >
                                            <Icon path={ICONS.edit} className="h-3.5 w-3.5" /> Edit requirement
                                        </button>
                                    ) : (
                                        <p className="flex-1 text-[11px] font-semibold text-slate-400">
                                            {archived ? 'Archived period — read-only.' : 'Read-only — administrator permission required to edit.'}
                                        </p>
                                    )}
                                </div>
                            </article>
                        ))}
                        </div>

                        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                            <Pagination
                                page={currentPage}
                                pageSize={PAGE_SIZE}
                                total={sorted.length}
                                onPageChange={setPage}
                                noun="requirement"
                                extra={`${counts.required} required · ${counts.active} active`}
                            />
                        </div>
                    </>
                )}
            </div>

            <Modal
                open={editorOpen && editable}
                onClose={() => setEditorOpen(false)}
                title={editing ? 'Edit requirement' : 'New requirement'}
                subtitle={`Applies to ${periodLabel(selectedPeriod)} only — historical applications are not rewritten.`}
                maxWidth="max-w-xl"
            >
                <form onSubmit={submit} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field label="Requirement key" required hint="Document type">
                            <Select
                                value={form.requirement_key}
                                onChange={(event) => {
                                    const nextKey = event.target.value;
                                    setForm((prev) => ({
                                        ...prev,
                                        requirement_key: nextKey,
                                        // Helpful default label only when creating and the label is still blank.
                                        label: !editing && !prev.label.trim()
                                            ? DOCUMENT_LABELS[nextKey] ?? nextKey
                                            : prev.label,
                                    }));
                                    setFormError('');
                                }}
                            >
                                {keyOptions.map((option) => (
                                    <option key={option.key} value={option.key}>{option.label}</option>
                                ))}
                            </Select>
                        </Field>
                        <Field label="Submission mode" required>
                            <Select value={form.submission_mode} onChange={(event) => setField('submission_mode', event.target.value)}>
                                {MODES.map((mode) => (
                                    <option key={mode.value} value={mode.value}>{mode.label}</option>
                                ))}
                            </Select>
                        </Field>
                    </div>

                    <Field label="Label" required hint={`${form.label.length}/200`}>
                        <TextInput
                            value={form.label}
                            onChange={(event) => setField('label', event.target.value)}
                            placeholder={DOCUMENT_LABELS[form.requirement_key] ?? 'Label shown to students'}
                            maxLength={200}
                            required
                        />
                    </Field>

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
                                hint="Students must submit this requirement."
                                checked={form.is_required}
                                onChange={(value) => setField('is_required', value)}
                            />
                        </div>
                    </div>

                    <Field label="Applies to" hint="Which students must submit this requirement">
                        <Select value={appliesTo} onChange={(event) => { setAppliesTo(event.target.value); setFormError(''); }}>
                            {APPLIES_TO.map((option) => (
                                <option key={option.value} value={option.value}>{option.label}</option>
                            ))}
                        </Select>
                    </Field>

                    <Field label="Instructions" hint="Optional · shown to students">
                        <Textarea
                            value={form.instructions}
                            onChange={(event) => setField('instructions', event.target.value)}
                            rows={3}
                            placeholder="Tell students what the document must show…"
                        />
                    </Field>

                    <ToggleRow
                        label="Active"
                        hint="Inactive requirements are hidden from new submissions."
                        checked={form.is_active}
                        onChange={(value) => setField('is_active', value)}
                    />

                    <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[11px] leading-relaxed text-slate-500">
                        <Icon path={ICONS.lock} className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>
                            Minimum document state:{' '}
                            <span className="rounded-md bg-white px-1.5 py-0.5 font-semibold text-slate-700 ring-1 ring-slate-200">
                                {humanize(editing ? editing.min_state ?? 'verified' : 'verified')}
                            </span>{' '}
                            — fixed by the system for every requirement.
                        </span>
                    </div>

                    <FormError>{formError}</FormError>

                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <SecondaryButton type="button" onClick={() => setEditorOpen(false)}>Cancel</SecondaryButton>
                        <PrimaryButton type="submit" disabled={saving}>
                            {saving ? 'Saving…' : editing ? 'Save changes' : 'Add requirement'}
                        </PrimaryButton>
                    </div>
                </form>
            </Modal>
        </AdminLayout>
    );
}
