import { useCallback, useEffect, useMemo, useState } from 'react';
import StaffLayout from '@/layouts/StaffLayout';
import {
    createBeneficiary,
    fetchBeneficiaries,
    fetchEligibleBeneficiaryApplications,
    fetchProgramPeriods,
    rpcErrorMessage,
} from '@/lib/data';
import { formatDate } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { RecordCard } from '@/components/RecordCard';
import { EmptyState, StatusChip } from '@/components/ui';
import Modal from '@/components/Modal';
import PageSkeleton from '@/components/PageSkeleton';
import { Field, FormError, PrimaryButton, SecondaryButton, Select, SuccessNote, Textarea } from '@/components/Form';
import { useStaffCapabilities } from './useCapabilities';

const PAGE_SIZE = 12;

const CARD = 'rounded-xl border border-[#DDE3EC] bg-white shadow-[0_1px_2px_rgba(16,41,79,0.04)]';

const STATUS_META = {
    active: { label: 'Active', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    inactive: { label: 'Inactive', cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
    withdrawn: { label: 'Withdrawn', cls: 'bg-red-50 text-red-700 ring-red-200' },
    graduated: { label: 'Graduated', cls: 'bg-sky-50 text-sky-700 ring-sky-200' },
    completed: { label: 'Completed', cls: 'bg-[#E9F4EE] text-[#276749] ring-emerald-200' },
};

const STATUS_FILTERS = [
    { value: '', label: 'All statuses' },
    { value: 'active', label: 'Active' },
    { value: 'inactive', label: 'Inactive' },
    { value: 'withdrawn', label: 'Withdrawn' },
    { value: 'graduated', label: 'Graduated' },
    { value: 'completed', label: 'Completed' },
];

const LEVEL_LABELS = { college: 'College', shs: 'SHS' };

function levelLabel(level) {
    return LEVEL_LABELS[level] ?? 'Not set';
}

function periodText(period, fallbackYear, fallbackSemester) {
    const year = period?.academic_year ?? fallbackYear ?? '';
    const semester = period?.semester ?? fallbackSemester ?? '';
    return [year, semester].filter(Boolean).join(' · ') || 'No period';
}

function statusChip(status) {
    const meta = STATUS_META[status] ?? { label: status ?? '—', cls: 'bg-slate-100 text-slate-600 ring-slate-200' };
    return <StatusChip label={meta.label} cls={meta.cls} />;
}

function MetricCard({ label, value, icon, iconCls = 'text-[#718096]' }) {
    return (
        <div className={`${CARD} flex min-h-[88px] flex-col justify-between px-4 py-3.5 sm:min-h-[96px]`}>
            <div className="flex items-start justify-between gap-2">
                <p className="text-[11.5px] font-semibold leading-snug text-[#718096]">{label}</p>
                <Icon path={icon} className={`mt-0.5 h-4 w-4 shrink-0 ${iconCls}`} />
            </div>
            <p className="mt-2 text-[22px] font-bold leading-none tracking-tight text-[#10294F] tabular-nums sm:text-[24px]">{value}</p>
        </div>
    );
}

export default function Beneficiaries() {
    const { loading: capabilitiesLoading, can } = useStaffCapabilities();
    const canManage = can('beneficiary.manage');

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');

    const [beneficiaries, setBeneficiaries] = useState([]);
    const [eligibleApps, setEligibleApps] = useState([]);
    const [periods, setPeriods] = useState([]);

    const [search, setSearch] = useState('');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [periodFilter, setPeriodFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [levelFilter, setLevelFilter] = useState('');
    const [limit, setLimit] = useState(PAGE_SIZE);

    const [registerOpen, setRegisterOpen] = useState(false);
    const [registerAppId, setRegisterAppId] = useState('');
    const [registerLevel, setRegisterLevel] = useState('');
    const [registerRemarks, setRegisterRemarks] = useState('');
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');

    const load = useCallback(async () => {
        const [beneficiaryRows, applicationRows, periodRows] = await Promise.all([
            fetchBeneficiaries(),
            fetchEligibleBeneficiaryApplications(),
            fetchProgramPeriods(),
        ]);
        setBeneficiaries(beneficiaryRows ?? []);
        setEligibleApps(applicationRows ?? []);
        setPeriods(periodRows ?? []);
    }, []);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                await load();
            } catch (loadError) {
                if (active) setError(loadError.message ?? 'Could not load beneficiaries.');
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, [load]);

    useEffect(() => {
        setLimit(PAGE_SIZE);
    }, [search, periodFilter, statusFilter, levelFilter]);

    const filtered = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return beneficiaries.filter((row) => {
            if (periodFilter && String(row.period_id ?? '') !== periodFilter) return false;
            if (statusFilter && row.status !== statusFilter) return false;
            if (levelFilter && (row.level ?? '') !== levelFilter) return false;
            if (!needle) return true;
            const haystack = [
                row.student?.full_name,
                row.student?.student_id_no,
                row.application?.reference_no,
                row.remarks,
                row.school_year,
                row.semester,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return haystack.includes(needle);
        });
    }, [beneficiaries, periodFilter, statusFilter, levelFilter, search]);

    const stats = useMemo(
        () => ({
            total: beneficiaries.length,
            active: beneficiaries.filter((row) => row.status === 'active').length,
            college: beneficiaries.filter((row) => row.level === 'college').length,
            shs: beneficiaries.filter((row) => row.level === 'shs').length,
            pending: eligibleApps.length,
        }),
        [beneficiaries, eligibleApps]
    );

    const activeFilters = [periodFilter, statusFilter, levelFilter].filter(Boolean).length;
    const visible = filtered.slice(0, limit);
    const selectedApp = eligibleApps.find((app) => String(app.id) === registerAppId) ?? null;

    function openRegister() {
        setRegisterAppId('');
        setRegisterLevel('');
        setRegisterRemarks('');
        setFormError('');
        setRegisterOpen(true);
    }

    function closeRegister() {
        if (saving) return;
        setRegisterOpen(false);
        setFormError('');
    }

    async function submitRegister(event) {
        event.preventDefault();
        if (!canManage) {
            setFormError('You do not have permission to register beneficiaries.');
            return;
        }
        if (!registerAppId) {
            setFormError('Select an approved application to register.');
            return;
        }
        setSaving(true);
        setFormError('');
        setMessage('');
        try {
            await createBeneficiary(Number(registerAppId), registerLevel || null, registerRemarks);
            setRegisterOpen(false);
            setMessage('Beneficiary registered from the approved application.');
            await load();
        } catch (saveError) {
            setFormError(rpcErrorMessage(saveError, 'Could not register the beneficiary.'));
            await load().catch(() => {});
        } finally {
            setSaving(false);
        }
    }

    if (loading || capabilitiesLoading) {
        return (
            <StaffLayout
                title="Beneficiaries"
                subtitle="Registered scholars, their grant level and standing for each program period."
            >
                <PageSkeleton rows={4} />
            </StaffLayout>
        );
    }

    return (
        <StaffLayout
            title="Beneficiaries"
            subtitle="Registered scholars, their grant level and standing for each program period."
        >
            <div className="w-full space-y-4">
                <FormError>{error}</FormError>
                {message && <SuccessNote>{message}</SuccessNote>}
                {!canManage && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[12px] leading-relaxed text-slate-600">
                        <Icon path={ICONS.eye} className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        <span>
                            You have read-only access to beneficiaries. Registering a beneficiary from an approved application
                            requires the beneficiary-manage capability — ask an administrator if you need to take action.
                        </span>
                    </div>
                )}

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                    <MetricCard label="Registered" value={stats.total} icon={ICONS.users} />
                    <MetricCard label="Active" value={stats.active} icon={ICONS.check} iconCls="text-[#2F7D4F]" />
                    <MetricCard label="College" value={stats.college} icon={ICONS.folder} iconCls="text-[#315B91]" />
                    <MetricCard label="SHS" value={stats.shs} icon={ICONS.doc} iconCls="text-[#9A6A10]" />
                    <MetricCard label="Awaiting registration" value={stats.pending} icon={ICONS.alert} iconCls="text-[#C2701E]" />
                </div>

                {canManage && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[12px] leading-relaxed text-slate-500">
                            {stats.pending > 0
                                ? `${stats.pending} approved application${stats.pending === 1 ? '' : 's'} can still be registered as beneficiary.`
                                : 'Every approved application already has a beneficiary record.'}
                        </p>
                        <PrimaryButton type="button" onClick={openRegister} disabled={eligibleApps.length === 0}>
                            <Icon path={ICONS.plus} className="h-4 w-4" />
                            Register beneficiary
                        </PrimaryButton>
                    </div>
                )}

                <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                    <div className="flex items-center gap-2">
                        <div className="relative min-w-0 flex-1">
                            <Icon path={ICONS.search} className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Search student, reference no, ID no…"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-700 focus:border-[#0E254B] focus:outline-none focus:ring-2 focus:ring-[#0E254B]/20"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={() => setFiltersOpen((open) => !open)}
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                                activeFilters > 0 || filtersOpen
                                    ? 'border-[#0E254B] bg-[#0E254B] text-white'
                                    : 'border-slate-200 text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                            }`}
                        >
                            <Icon path={ICONS.filter} className="h-4 w-4" />
                            Filters
                            {activeFilters > 0 && (
                                <span className="rounded-full bg-white/20 px-1.5 text-[10px]">{activeFilters}</span>
                            )}
                        </button>
                    </div>

                    {filtersOpen && (
                        <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                            <div className="grid gap-2 sm:grid-cols-3">
                                <Select value={periodFilter} onChange={(event) => setPeriodFilter(event.target.value)} aria-label="Filter by period">
                                    <option value="">All periods</option>
                                    {periods.map((period) => (
                                        <option key={period.id} value={String(period.id)}>
                                            {period.academic_year} · {period.semester}
                                        </option>
                                    ))}
                                </Select>
                                <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter by status">
                                    {STATUS_FILTERS.map((option) => (
                                        <option key={option.value} value={option.value}>
                                            {option.label}
                                        </option>
                                    ))}
                                </Select>
                                <Select value={levelFilter} onChange={(event) => setLevelFilter(event.target.value)} aria-label="Filter by level">
                                    <option value="">All levels</option>
                                    <option value="college">College</option>
                                    <option value="shs">SHS</option>
                                </Select>
                            </div>
                            {activeFilters > 0 && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPeriodFilter('');
                                        setStatusFilter('');
                                        setLevelFilter('');
                                    }}
                                    className="text-xs font-semibold text-slate-500 underline-offset-2 hover:text-[#0E254B] hover:underline"
                                >
                                    Clear filters
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {filtered.length === 0 ? (
                    <EmptyState
                        title="No beneficiaries for this period yet"
                        message="Approved applications appear here after approval. Register a beneficiary from an approved application to start tracking releases and service obligations."
                        icon={<Icon path={ICONS.users} className="h-5 w-5" />}
                    />
                ) : (
                    <>
                        <div className="space-y-3 md:hidden">
                            {visible.map((row) => {
                                const meta = STATUS_META[row.status] ?? { label: row.status ?? '—' };
                                return (
                                    <RecordCard
                                        key={row.id}
                                        code={row.application?.reference_no ?? `BEN-${row.id}`}
                                        codeIcon="tag"
                                        status={meta.label}
                                        statusClass={meta.cls}
                                        title={row.student?.full_name ?? 'Unknown scholar'}
                                        subtitle={`${levelLabel(row.level)} · ${periodText(row.period, row.school_year, row.semester)}`}
                                        meta={[
                                            row.student?.student_id_no ? { icon: 'id', text: `Student ID: ${row.student.student_id_no}` } : null,
                                            { icon: 'calendar', text: row.approved_at ? `Approved ${formatDate(row.approved_at)}` : 'Approval date not recorded' },
                                            row.remarks ? { icon: 'document', text: `Remarks: ${row.remarks}` } : null,
                                        ]}
                                    />
                                );
                            })}
                        </div>

                        <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
                            <div className="overflow-x-auto">
                                <table className="data-table w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 bg-slate-50">
                                            {['Scholar', 'Reference', 'Level', 'School year / Semester', 'Status', 'Approved', 'Remarks'].map((heading) => (
                                                <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                                                    {heading}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {visible.map((row) => (
                                            <tr key={row.id} className="transition-colors hover:bg-slate-50">
                                                <td data-label="Scholar" className="px-5 py-3">
                                                    <p className="font-semibold text-slate-800">{row.student?.full_name ?? 'Unknown scholar'}</p>
                                                    {row.student?.student_id_no && (
                                                        <p className="text-[11px] text-slate-400">ID: {row.student.student_id_no}</p>
                                                    )}
                                                </td>
                                                <td data-label="Reference" className="px-5 py-3 font-mono text-xs text-slate-600">
                                                    {row.application?.reference_no ?? `BEN-${row.id}`}
                                                </td>
                                                <td data-label="Level" className="px-5 py-3 text-slate-700">{levelLabel(row.level)}</td>
                                                <td data-label="School year / Semester" className="px-5 py-3 text-slate-600">
                                                    {periodText(row.period, row.school_year, row.semester)}
                                                </td>
                                                <td data-label="Status" className="px-5 py-3">{statusChip(row.status)}</td>
                                                <td data-label="Approved" className="px-5 py-3 text-xs text-slate-500">
                                                    {row.approved_at ? formatDate(row.approved_at) : '—'}
                                                </td>
                                                <td data-label="Remarks" className="max-w-[220px] px-5 py-3 text-xs text-slate-500">
                                                    <span className="line-clamp-2" title={row.remarks ?? ''}>
                                                        {row.remarks || '—'}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                            <span>
                                Showing {visible.length} of {filtered.length} beneficiar{filtered.length === 1 ? 'y' : 'ies'}
                            </span>
                            {visible.length < filtered.length && (
                                <button
                                    type="button"
                                    onClick={() => setLimit((current) => current + PAGE_SIZE)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                >
                                    Show more
                                </button>
                            )}
                        </div>
                    </>
                )}
            </div>

            <Modal
                open={registerOpen}
                onClose={closeRegister}
                title="Register beneficiary"
                subtitle="Create a beneficiary record from an approved application."
            >
                {eligibleApps.length === 0 ? (
                    <EmptyState
                        title="No approved applications are waiting"
                        message="Approve an application first. Applications that already have a beneficiary record for their period are not listed again."
                        icon={<Icon path={ICONS.check} className="h-5 w-5" />}
                    />
                ) : (
                    <form onSubmit={submitRegister} className="space-y-4">
                        <Field label="Approved application" htmlFor="beneficiary-application" required>
                            <Select
                                id="beneficiary-application"
                                value={registerAppId}
                                onChange={(event) => setRegisterAppId(event.target.value)}
                                disabled={saving}
                            >
                                <option value="">Select an approved application…</option>
                                {eligibleApps.map((app) => (
                                    <option key={app.id} value={String(app.id)}>
                                        {app.student?.full_name ?? 'Unknown student'} — {app.reference_no ?? `#${app.id}`} (
                                        {[app.school_year, app.semester].filter(Boolean).join(' ') || 'No period'})
                                    </option>
                                ))}
                            </Select>
                        </Field>

                        {selectedApp && (
                            <dl className="grid gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs sm:grid-cols-3">
                                <div>
                                    <dt className="font-semibold text-slate-400">Student</dt>
                                    <dd className="mt-0.5 font-semibold text-slate-700">{selectedApp.student?.full_name ?? '—'}</dd>
                                </div>
                                <div>
                                    <dt className="font-semibold text-slate-400">Reference</dt>
                                    <dd className="mt-0.5 font-mono text-slate-700">{selectedApp.reference_no ?? '—'}</dd>
                                </div>
                                <div>
                                    <dt className="font-semibold text-slate-400">School year / Semester</dt>
                                    <dd className="mt-0.5 text-slate-700">
                                        {[selectedApp.school_year, selectedApp.semester].filter(Boolean).join(' · ') || 'No period'}
                                    </dd>
                                </div>
                            </dl>
                        )}

                        <Field label="Grant level (optional)" htmlFor="beneficiary-level" hint="Used to match grant releases">
                            <Select
                                id="beneficiary-level"
                                value={registerLevel}
                                onChange={(event) => setRegisterLevel(event.target.value)}
                                disabled={saving}
                            >
                                <option value="">Not set</option>
                                <option value="college">College</option>
                                <option value="shs">SHS</option>
                            </Select>
                        </Field>

                        <Field label="Remarks (optional)" htmlFor="beneficiary-remarks">
                            <Textarea
                                id="beneficiary-remarks"
                                rows={3}
                                value={registerRemarks}
                                onChange={(event) => setRegisterRemarks(event.target.value)}
                                disabled={saving}
                                placeholder="Notes for the beneficiary record…"
                            />
                        </Field>

                        <FormError>{formError}</FormError>

                        <div className="flex justify-end gap-2">
                            <SecondaryButton type="button" onClick={closeRegister} disabled={saving}>
                                Cancel
                            </SecondaryButton>
                            <PrimaryButton type="submit" busy={saving} disabled={!canManage || !registerAppId}>
                                Register beneficiary
                            </PrimaryButton>
                        </div>
                    </form>
                )}
            </Modal>
        </StaffLayout>
    );
}
