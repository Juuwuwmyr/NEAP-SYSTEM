import { useCallback, useEffect, useMemo, useState } from 'react';
import AdminLayout from '@/layouts/AdminLayout';
import {
    fetchPeriodRequirements,
    fetchProgramPeriods,
    rpcErrorMessage,
    upsertPeriodRequirement,
} from '@/lib/data';
import { DOCUMENTS, DOCUMENT_LABELS } from '@/constants/scholarship';
import { Icon, ICONS } from '@/components/icons';
import { EmptyState } from '@/components/ui';
import Modal from '@/components/Modal';
import PageSkeleton from '@/components/PageSkeleton';
import { Field, FormError, PrimaryButton, SecondaryButton, Select, SuccessNote, TextInput, Textarea } from '@/components/Form';
import {
    InfoNotice,
    PeriodSelect,
    ReadOnlyNotice,
    ToggleRow,
    inlineJson,
    parseJsonObject,
    periodLabel,
    prettyJson,
    useConfigAccess,
    usePeriodPicker,
} from '@/components/ConfigControls';

// document_type enum labels accepted by upsert_period_requirement.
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

const EMPTY_FORM = {
    requirement_key: KEY_OPTIONS[0]?.key ?? '',
    label: '',
    submission_mode: 'camera',
    is_required: true,
    sort_order: 0,
    applicability: '{}',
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
    const { loading: accessLoading, canManage } = useConfigAccess();
    const [loadingPeriods, setLoadingPeriods] = useState(true);
    const [periods, setPeriods] = useState([]);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');

    const [requirements, setRequirements] = useState([]);
    const [loadingReqs, setLoadingReqs] = useState(false);
    const [reqError, setReqError] = useState('');

    const { periodId, setPeriodId, selected: selectedPeriod } = usePeriodPicker(periods);

    const [editorOpen, setEditorOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');

    const loadPeriods = useCallback(async () => {
        const rows = await fetchProgramPeriods();
        setPeriods(rows ?? []);
    }, []);

    const loadRequirements = useCallback(async (id) => {
        if (!id) {
            setRequirements([]);
            return;
        }
        setLoadingReqs(true);
        setReqError('');
        try {
            const rows = await fetchPeriodRequirements(id);
            setRequirements(rows ?? []);
        } catch (loadError) {
            setReqError(loadError.message);
        } finally {
            setLoadingReqs(false);
        }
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
                if (active) setLoadingPeriods(false);
            }
        })();
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        loadRequirements(periodId);
    }, [periodId, loadRequirements]);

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

    function openCreate() {
        const nextSort = requirements.length
            ? Math.max(...requirements.map((row) => Number(row.sort_order) || 0)) + 1
            : 0;
        setEditing(null);
        setForm({ ...EMPTY_FORM, applicability: '{}', sort_order: nextSort });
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
            applicability: prettyJson(row.applicability ?? {}),
            instructions: row.instructions ?? '',
            is_active: !!row.is_active,
        });
        setFormError('');
        setEditorOpen(true);
    }

    function setField(key, value) {
        setForm((prev) => ({ ...prev, [key]: value }));
        setFormError('');
    }

    async function submit(event) {
        event.preventDefault();
        setSaving(true);
        setFormError('');
        try {
            const parsed = parseJsonObject(form.applicability, 'Applicability');
            if (!parsed.ok) {
                setFormError(parsed.error);
                return;
            }
            const payload = {
                id: editing?.id ?? null,
                period_id: periodId ? Number(periodId) : null,
                requirement_key: form.requirement_key,
                label: form.label.trim(),
                submission_mode: form.submission_mode,
                is_required: form.is_required,
                sort_order: Number.isFinite(Number(form.sort_order)) ? Math.trunc(Number(form.sort_order)) : 0,
                applicability: parsed.value,
                instructions: form.instructions.trim() || null,
                is_active: form.is_active,
            };
            await upsertPeriodRequirement(payload);
            await loadRequirements(periodId);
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
        ? [...KEY_OPTIONS, { key: form.requirement_key, label: form.requirement_key }]
        : KEY_OPTIONS;

    return (
        <AdminLayout
            title="Program Requirements"
            subtitle="Documentary requirements for each program period — submission mode, order, applicability and instructions."
        >
            <div className="w-full space-y-4">
                <FormError>{error}</FormError>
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
                                {selectedPeriod.status}
                            </Chip>
                            {archived && <span className="text-[11px] font-semibold text-slate-400">Archived periods cannot be modified.</span>}
                            {!archived && !canManage && (
                                <span className="text-[11px] font-semibold text-slate-400">Editing requires config.manage.</span>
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
                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                        {sorted.map((row) => (
                            <article key={row.id} className={`flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${row.is_active ? '' : 'opacity-80'}`}>
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10.5px] font-bold text-slate-600">
                                                #{row.sort_order ?? 0}
                                            </span>
                                            <Chip tone={row.is_active ? 'green' : 'gray'}>{row.is_active ? 'Active' : 'Inactive'}</Chip>
                                            <Chip tone={row.is_required ? 'blue' : 'slate'}>{row.is_required ? 'Required' : 'Optional'}</Chip>
                                            <Chip tone="amber">{MODE_LABEL[row.submission_mode] ?? row.submission_mode}</Chip>
                                        </div>
                                        <h3 className="mt-2 text-sm font-extrabold leading-snug text-[#0E254B]">{row.label}</h3>
                                        <p className="mt-0.5 font-mono text-[11px] text-slate-400">{row.requirement_key}</p>
                                    </div>
                                </div>

                                <dl className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                                    <div>
                                        <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Applicability</dt>
                                        <dd className="mt-0.5 break-all font-mono text-[11px] text-slate-600">{inlineJson(row.applicability)}</dd>
                                    </div>
                                    <div>
                                        <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Min. state (read-only)</dt>
                                        <dd className="mt-0.5 text-slate-600">
                                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px]">{row.min_state ?? 'verified'}</span>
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
                                            {archived ? 'Archived period — read-only.' : 'Read-only — config.manage required to edit.'}
                                        </p>
                                    )}
                                </div>
                            </article>
                        ))}
                    </div>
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
                                    <option key={option.key} value={option.key}>{option.key}</option>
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

                    <Field label="Applicability (JSON object)" hint='e.g. {"level": ["college"]}'>
                        <Textarea
                            value={form.applicability}
                            onChange={(event) => setField('applicability', event.target.value)}
                            rows={3}
                            className="font-mono text-xs"
                            spellCheck={false}
                        />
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
                            <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-slate-700 ring-1 ring-slate-200">
                                {editing ? editing.min_state ?? 'verified' : 'verified (server default)'}
                            </span>{' '}
                            — read-only here because <span className="font-mono">upsert_period_requirement</span> does not accept
                            a min_state parameter.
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
