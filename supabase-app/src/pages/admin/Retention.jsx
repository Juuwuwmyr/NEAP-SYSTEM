import { useCallback, useEffect, useMemo, useState } from 'react';
import AdminLayout from '@/layouts/AdminLayout';
import { adminUpdateRetentionPolicy, fetchRetentionPolicies, rpcErrorMessage } from '@/lib/data';
import { formatDateTime, humanize } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { EmptyState } from '@/components/ui';
import Modal from '@/components/Modal';
import PageSkeleton from '@/components/PageSkeleton';
import Pagination from '@/components/Pagination';
import { Field, FormError, PrimaryButton, SecondaryButton, SuccessNote, TextInput, Textarea } from '@/components/Form';
import { ReadOnlyNotice, ToggleRow, useConfigAccess } from '@/components/ConfigControls';

const PAGE_SIZE = 10;

const ACTION_LABEL = {
    purge_files: 'Delete old files',
    delete_rows: 'Delete old records',
    anonymize_fields: 'Hide personal details',
    none: 'No action',
};

const CATEGORY_LABEL = {
    documents: 'Scholarship documents',
    document_versions: 'Document version history',
    verification_metadata: 'Verification records',
    capture_sessions: 'Capture session records',
    screening_assessments: 'Automated screening results',
    activity_logs: 'Activity logs',
    notifications: 'Notifications',
    application_records: 'Application records',
};

const ANCHOR_LABEL = {
    created_at: 'Date the record was created',
    updated_at: 'Date the record was last updated',
    final_decision: 'Date of the final decision',
    final_application_decision: 'Date of the final decision',
};

const FIELD_LABEL = {
    device_information: 'Device information',
    ip_address: 'IP address',
    email: 'Email address',
    full_name: 'Full name',
    contact_number: 'Contact number',
};

function categoryLabel(value) {
    return CATEGORY_LABEL[value] ?? humanize(value);
}

function anchorLabel(value) {
    if (!value) return '—';
    return ANCHOR_LABEL[value] ?? humanize(value);
}

function fieldLabel(value) {
    return FIELD_LABEL[value] ?? humanize(value);
}

const ACTION_STYLE = {
    purge_files: 'bg-amber-50 text-amber-700 ring-amber-200',
    delete_rows: 'bg-amber-50 text-amber-700 ring-amber-200',
    anonymize_fields: 'bg-blue-50 text-blue-700 ring-blue-200',
    none: 'bg-slate-100 text-slate-600 ring-slate-200',
};

const EMPTY_FORM = { retention_months: '', active: true, legal_basis_note: '' };

function ActionBadge({ action }) {
    return (
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-bold ring-1 ${ACTION_STYLE[action] ?? ACTION_STYLE.none}`}>
            <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
            {ACTION_LABEL[action] ?? 'Other'}
        </span>
    );
}

export default function AdminRetention() {
    const { loading: accessLoading, canManage } = useConfigAccess();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [policies, setPolicies] = useState([]);
    const [page, setPage] = useState(1);

    const [editorOpen, setEditorOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');

    const loadPolicies = useCallback(async () => {
        const rows = await fetchRetentionPolicies();
        setPolicies(rows ?? []);
    }, []);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const rows = await fetchRetentionPolicies();
                if (active) setPolicies(rows ?? []);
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

    const sorted = useMemo(
        () => [...policies].sort((a, b) => categoryLabel(a.data_category).localeCompare(categoryLabel(b.data_category))),
        [policies]
    );

    const counts = useMemo(() => ({
        total: policies.length,
        active: policies.filter((row) => row.active).length,
    }), [policies]);

    useEffect(() => {
        setPage(1);
    }, [sorted.length]);

    const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const paged = sorted.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    function openEdit(policy) {
        setEditing(policy);
        setForm({
            retention_months: policy.retention_months === null || policy.retention_months === undefined ? '' : String(policy.retention_months),
            active: !!policy.active,
            legal_basis_note: policy.legal_basis_note ?? '',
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
        if (!editing) return;
        setSaving(true);
        setFormError('');
        try {
            const months = Number(form.retention_months);
            if (form.retention_months === '' || !Number.isFinite(months) || !Number.isInteger(months) || months <= 0) {
                setFormError('Retention months must be a whole number greater than zero.');
                return;
            }
            await adminUpdateRetentionPolicy(editing.data_category, {
                retention_months: months,
                active: !!form.active,
                // Sent as-is: an empty string clears the note on the server.
                legal_basis_note: form.legal_basis_note,
            });
            await loadPolicies();
            setMessage(`Retention policy for “${categoryLabel(editing.data_category)}” updated. No automatic deletion was scheduled or run.`);
            setEditorOpen(false);
        } catch (saveError) {
            setFormError(rpcErrorMessage(saveError, 'Could not update the retention policy. Check the values and try again.'));
        } finally {
            setSaving(false);
        }
    }

    if (loading || accessLoading) {
        return (
            <AdminLayout title="Retention Policies" subtitle="Data retention register — reference only; no purge runs automatically.">
                <PageSkeleton rows={5} />
            </AdminLayout>
        );
    }

    return (
        <AdminLayout
            title="Retention Policies"
            subtitle="Catalogue of how long each data category is kept, what action is planned and the legal basis."
        >
            <div className="w-full space-y-4">
                <FormError>{error}</FormError>
                <SuccessNote>{message}</SuccessNote>

                <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-3.5 text-sm leading-relaxed text-amber-900"
                >
                    <Icon path={ICONS.alert} className="mt-0.5 h-5 w-5 shrink-0" />
                    <span>
                        <span className="font-extrabold">No automatic purge runs.</span> Deletion/anonymisation requires an
                        approved backup and restore drill and NEAP sign-off.
                    </span>
                </div>

                {!canManage && <ReadOnlyNotice />}

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap gap-2">
                        <span className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 shadow-sm">{counts.total} categories</span>
                        <span className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 shadow-sm">{counts.active} active</span>
                        <span className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-500 shadow-sm">{counts.total - counts.active} inactive</span>
                    </div>
                    {canManage && (
                        <p className="text-[11px] leading-relaxed text-slate-400 sm:max-w-xs sm:text-right">
                            Editable: retention months, active flag and legal basis note. Anchor, action and anonymisation
                            targets are fixed in the register.
                        </p>
                    )}
                </div>

                {sorted.length === 0 ? (
                    <EmptyState
                        title="No retention policies found"
                        message="The retention policy register is empty or not readable by this account."
                        icon={<Icon path={ICONS.archive} className="h-5 w-5" />}
                    />
                ) : (
                    <>
                        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                            {paged.map((policy) => {
                            const fields = Array.isArray(policy.fields_to_anonymize) ? policy.fields_to_anonymize : [];
                            return (
                                <article key={policy.id ?? policy.data_category} className={`flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${policy.active ? '' : 'opacity-80'}`}>
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <h3 className="text-base font-extrabold leading-snug text-[#0E254B]">
                                                {categoryLabel(policy.data_category)}
                                            </h3>
                                        </div>
                                        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-bold ring-1 ${policy.active ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-slate-200 text-slate-500 ring-slate-300'}`}>
                                            <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
                                            {policy.active ? 'Active' : 'Inactive'}
                                        </span>
                                    </div>

                                    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                                        <div>
                                            <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Retention</dt>
                                            <dd className="mt-0.5 font-bold text-slate-800">{policy.retention_months} month{policy.retention_months === 1 ? '' : 's'}</dd>
                                        </div>
                                        <div>
                                            <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Counted from</dt>
                                            <dd className="mt-0.5 font-semibold text-slate-700">{anchorLabel(policy.anchor)}</dd>
                                        </div>
                                        <div className="col-span-2">
                                            <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Planned action</dt>
                                            <dd className="mt-1">
                                                <ActionBadge action={policy.action} />
                                            </dd>
                                        </div>
                                        <div className="col-span-2">
                                            <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Personal details to hide</dt>
                                            <dd className="mt-1">
                                                {fields.length === 0 ? (
                                                    <span className="text-slate-400">—</span>
                                                ) : (
                                                    <span className="flex flex-wrap gap-1">
                                                        {fields.map((field) => (
                                                            <span key={field} className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-blue-700 ring-1 ring-blue-200">
                                                                {fieldLabel(field)}
                                                            </span>
                                                        ))}
                                                    </span>
                                                )}
                                            </dd>
                                        </div>
                                        <div className="col-span-2">
                                            <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Legal basis note</dt>
                                            <dd className="mt-0.5 leading-relaxed text-slate-600">
                                                {policy.legal_basis_note ? policy.legal_basis_note : <span className="text-slate-400">No note recorded</span>}
                                            </dd>
                                        </div>
                                    </dl>

                                    <div className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
                                        <p className="text-[11px] text-slate-400">
                                            Updated {policy.updated_at ? formatDateTime(policy.updated_at) : '—'}
                                        </p>
                                        {canManage ? (
                                            <button
                                                type="button"
                                                onClick={() => openEdit(policy)}
                                                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                            >
                                                <Icon path={ICONS.edit} className="h-3.5 w-3.5" /> Edit policy
                                            </button>
                                        ) : (
                                            <p className="text-[11px] font-semibold text-slate-400">Read-only — administrator permission required to edit.</p>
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
                                noun="category"
                                nounPlural="categories"
                                extra={`${counts.active} active · ${counts.total - counts.active} inactive`}
                            />
                        </div>
                    </>
                )}
            </div>

            <Modal
                open={editorOpen && canManage}
                onClose={() => setEditorOpen(false)}
                title="Edit retention policy"
                subtitle={editing ? `${categoryLabel(editing.data_category)} · no automatic deletion runs` : ''}
                maxWidth="max-w-lg"
            >
                {editing && (
                    <form onSubmit={submit} className="space-y-4">
                        <div
                            role="note"
                            className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-800"
                        >
                            <Icon path={ICONS.alert} className="mt-0.5 h-4 w-4 shrink-0" />
                            <span>
                                <span className="font-bold">No automatic purge runs.</span> Deletion/anonymisation requires an
                                approved backup and restore drill and NEAP sign-off. Saving changes only updates this register.
                            </span>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Fixed in the register (read-only)</p>
                            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                                <div>
                                    <dt className="text-slate-400">Data category</dt>
                                    <dd className="mt-0.5 font-semibold text-slate-700">{categoryLabel(editing.data_category)}</dd>
                                </div>
                                <div>
                                    <dt className="text-slate-400">Counted from</dt>
                                    <dd className="mt-0.5 font-semibold text-slate-700">{anchorLabel(editing.anchor)}</dd>
                                </div>
                                <div>
                                    <dt className="text-slate-400">Planned action</dt>
                                    <dd className="mt-1"><ActionBadge action={editing.action} /></dd>
                                </div>
                                <div>
                                    <dt className="text-slate-400">Personal details to hide</dt>
                                    <dd className="mt-0.5 flex flex-wrap gap-1">
                                        {(Array.isArray(editing.fields_to_anonymize) && editing.fields_to_anonymize.length > 0)
                                            ? editing.fields_to_anonymize.map((field) => (
                                                <span key={field} className="rounded-md bg-white px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-600 ring-1 ring-slate-200">
                                                    {fieldLabel(field)}
                                                </span>
                                            ))
                                            : <span className="text-slate-400">—</span>}
                                    </dd>
                                </div>
                            </dl>
                        </div>

                        <Field label="Retention months" required hint="Whole number greater than zero">
                            <TextInput
                                type="number"
                                min="1"
                                step="1"
                                value={form.retention_months}
                                onChange={(event) => setField('retention_months', event.target.value)}
                                required
                            />
                        </Field>

                        <ToggleRow
                            label="Active"
                            hint="Whether this retention policy is marked as in force in the register."
                            checked={form.active}
                            onChange={(value) => setField('active', value)}
                        />

                        <Field label="Legal basis note" hint="Optional · leave blank to clear">
                            <Textarea
                                value={form.legal_basis_note}
                                onChange={(event) => setField('legal_basis_note', event.target.value)}
                                rows={3}
                                maxLength={1000}
                                placeholder="Cite the legal or policy basis for this retention period…"
                            />
                        </Field>
                        <p className="-mt-2 text-[11px] leading-relaxed text-slate-400">
                            {form.legal_basis_note.length}/1000 characters. Clearing the text removes the stored note.
                        </p>

                        <FormError>{formError}</FormError>

                        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                            <SecondaryButton type="button" onClick={() => setEditorOpen(false)}>Cancel</SecondaryButton>
                            <PrimaryButton type="submit" disabled={saving}>
                                {saving ? 'Saving…' : 'Save policy'}
                            </PrimaryButton>
                        </div>
                    </form>
                )}
            </Modal>
        </AdminLayout>
    );
}
