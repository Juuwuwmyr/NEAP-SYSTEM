import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import AdminLayout from '@/layouts/AdminLayout';
import StaffLayout from '@/layouts/StaffLayout';
import {
    fetchLandBankAccounts,
    fetchProgramPeriods,
    logActivity,
    rpcErrorMessage,
    saveLandBankAccountReview,
} from '@/lib/data';
import { DOCUMENT_STATUS, formatDateTime } from '@/lib/format';
import { downloadXlsx } from '@/lib/xlsx';
import { useRouteSearch } from '@/lib/useRouteSearch';
import { Icon, ICONS } from '@/components/icons';
import { RecordCard } from '@/components/RecordCard';
import { EmptyState, StatusChip } from '@/components/ui';
import Modal from '@/components/Modal';
import { DocumentViewer } from '@/components/DocumentPreviewModal';
import PageSkeleton from '@/components/PageSkeleton';
import Pagination from '@/components/Pagination';
import { Field, FormError, PrimaryButton, SecondaryButton, Select, SuccessNote, Textarea, TextInput } from '@/components/Form';

const PAGE_SIZE = 12;
const CARD = 'rounded-xl border border-[#DDE3EC] bg-white shadow-[0_1px_2px_rgba(16,41,79,0.04)]';

const REVIEW_META = {
    pending: { label: 'Awaiting review', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
    confirmed: { label: 'Account confirmed', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    needs_correction: { label: 'Needs correction', cls: 'bg-orange-50 text-orange-700 ring-orange-200' },
};

const REVIEW_FILTERS = [
    { value: '', label: 'All account reviews' },
    { value: 'pending', label: 'Awaiting review' },
    { value: 'confirmed', label: 'Account confirmed' },
    { value: 'needs_correction', label: 'Needs correction' },
];

function reviewMeta(status) {
    return REVIEW_META[status] ?? REVIEW_META.pending;
}

function screenshotMeta(status) {
    return DOCUMENT_STATUS[status] ?? { label: 'Not recorded', cls: 'bg-slate-100 text-slate-600 ring-slate-200' };
}

function periodLabel(row) {
    return [row.academic_year ?? row.school_year, row.period_semester ?? row.semester].filter(Boolean).join(' · ') || 'No period';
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

function AccountNumber({ value, onCopy, copied }) {
    if (!value) return <span className="text-slate-400">Not recorded</span>;
    return (
        <div className="flex items-center gap-2">
            <span className="font-mono text-[13px] font-bold tracking-wide text-[#10294F]">{value}</span>
            <button
                type="button"
                onClick={() => onCopy(value)}
                className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-[#0E254B]"
                aria-label="Copy account number"
                title={copied ? 'Copied' : 'Copy account number'}
            >
                <Icon path={copied ? ICONS.check : ICONS.copy} className="h-3.5 w-3.5" />
            </button>
        </div>
    );
}

export default function LandBankAccountsManager({ portal = 'staff', canReview = false }) {
    const isAdmin = portal === 'admin';
    const Layout = isAdmin ? AdminLayout : StaffLayout;
    const includeArchived = isAdmin;

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [rows, setRows] = useState([]);
    const [periods, setPeriods] = useState([]);
    const [search, setSearch] = useState('');
    useRouteSearch((term) => setSearch(term));
    const [periodFilter, setPeriodFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [page, setPage] = useState(1);

    const [selected, setSelected] = useState(null);
    const [form, setForm] = useState({ accountNumber: '', accountName: '', reviewStatus: 'confirmed', remarks: '' });
    const [saving, setSaving] = useState(false);
    const [actionError, setActionError] = useState('');
    const [copied, setCopied] = useState(false);

    const load = useCallback(async () => {
        const [accountRows, periodRows] = await Promise.all([
            fetchLandBankAccounts({ includeArchived }),
            fetchProgramPeriods(),
        ]);
        setRows(accountRows ?? []);
        setPeriods(periodRows ?? []);
    }, [includeArchived]);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                await load();
            } catch (loadError) {
                if (active) setError(loadError.message ?? 'Could not load LandBank accounts.');
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, [load]);

    useEffect(() => {
        setPage(1);
    }, [search, periodFilter, statusFilter]);

    const stats = useMemo(() => ({
        total: rows.length,
        pending: rows.filter((row) => row.review_status === 'pending').length,
        confirmed: rows.filter((row) => row.review_status === 'confirmed').length,
        correction: rows.filter((row) => row.review_status === 'needs_correction').length,
        archived: rows.filter((row) => row.is_archived).length,
    }), [rows]);

    const filtered = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return rows.filter((row) => {
            if (periodFilter && String(row.period_id ?? '') !== periodFilter) return false;
            if (statusFilter && row.review_status !== statusFilter) return false;
            if (!needle) return true;
            return [
                row.full_name,
                row.student_id_no,
                row.reference_no,
                row.account_number,
                row.account_name,
                row.email,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(needle);
        });
    }, [rows, search, periodFilter, statusFilter]);

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const paged = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
    const activeFilters = [periodFilter, statusFilter].filter(Boolean).length;
    const reviewUnavailable = rows.length > 0 && rows.every((row) => row.review_available === false);

    function openRow(row) {
        setSelected(row);
        setCopied(false);
        setActionError('');
        setMessage('');
        setForm({
            accountNumber: row.account_number ?? '',
            accountName: row.account_name ?? '',
            reviewStatus: row.review_status === 'needs_correction' ? 'needs_correction' : 'confirmed',
            remarks: row.review_remarks ?? '',
        });
    }

    function closeModal() {
        if (saving) return;
        setSelected(null);
        setActionError('');
    }

    async function copyNumber(value) {
        try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1600);
        } catch {
            setActionError('The account number could not be copied. Select it manually from the details.');
        }
    }

    async function submitReview(event) {
        event.preventDefault();
        if (!selected || !canReview) return;
        if (!selected.review_available) {
            setActionError('Saving LandBank reviews needs a system update. Ask the administrator to apply the latest LandBank account review update.');
            return;
        }
        if (selected.is_archived) {
            setActionError('Archived applications cannot be reviewed.');
            return;
        }
        const accountNumber = form.accountNumber.replace(/\D/g, '');
        if (form.reviewStatus === 'confirmed' && (accountNumber.length < 6 || accountNumber.length > 32)) {
            setActionError('Enter a LandBank account number using 6 to 32 digits.');
            return;
        }
        if (form.reviewStatus === 'needs_correction' && !form.remarks.trim()) {
            setActionError('Explain what the student needs to correct.');
            return;
        }

        setSaving(true);
        setActionError('');
        try {
            const saved = await saveLandBankAccountReview({
                documentId: selected.document_id,
                documentVersion: selected.document_version,
                accountNumber,
                accountName: form.accountName,
                reviewStatus: form.reviewStatus,
                remarks: form.remarks,
            });
            const merged = {
                ...selected,
                account_number: saved.account_number,
                account_name: saved.account_name,
                review_status: saved.review_status,
                review_remarks: saved.remarks,
                reviewed_by: saved.reviewed_by,
                reviewer_name: saved.reviewed_by ? 'You' : null,
                reviewed_at: saved.reviewed_at,
                review_available: true,
            };
            setRows((prev) => prev.map((row) => (row.document_id === merged.document_id ? merged : row)));
            setSelected(merged);
            setMessage(`LandBank account ${saved.review_status === 'confirmed' ? 'confirmed' : 'marked for correction'}.`);
        } catch (saveError) {
            setActionError(rpcErrorMessage(saveError, 'Could not save the LandBank account review.'));
        } finally {
            setSaving(false);
        }
    }

    function exportAccounts() {
        if (!filtered.length) return;
        const generated = new Date();
        const periodText = periodFilter
            ? periods.find((period) => String(period.id) === periodFilter)
            : null;
        const periodDescription = periodText
            ? `${periodText.academic_year} · ${periodText.semester}`
            : 'All program periods';
        const dataRows = filtered.map((row, index) => [
            index + 1,
            row.full_name,
            row.student_id_no || '',
            row.reference_no || '',
            periodLabel(row),
            row.account_number || '',
            row.account_name || '',
            reviewMeta(row.review_status).label,
            screenshotMeta(row.document_status).label,
            row.submitted_at ? formatDateTime(row.submitted_at) : '',
            row.reviewer_name || '',
            row.reviewed_at ? formatDateTime(row.reviewed_at) : '',
            row.review_remarks || '',
            row.is_archived ? 'Archived' : 'Active',
        ]);
        downloadXlsx(`NEAP-LandBank-Accounts-${generated.toISOString().slice(0, 10)}`, {
            sheetName: 'LandBank Accounts',
            freezeRows: 3,
            widths: [6, 28, 16, 18, 24, 20, 26, 20, 18, 22, 24, 22, 36, 12],
            rows: [
                [{ value: 'NAUJAN EDUCATIONAL ASSISTANCE PROGRAM', style: 'title' }],
                [{ value: `LandBank Account Roster · ${periodDescription} · Generated ${formatDateTime(generated.toISOString())}`, style: 'meta' }],
                [
                    { value: 'No.', style: 'header' },
                    { value: 'Student Name', style: 'header' },
                    { value: 'Student ID', style: 'header' },
                    { value: 'Reference No.', style: 'header' },
                    { value: 'Period', style: 'header' },
                    { value: 'LandBank Account No.', style: 'header' },
                    { value: 'Account Name', style: 'header' },
                    { value: 'Account Review', style: 'header' },
                    { value: 'Screenshot Status', style: 'header' },
                    { value: 'Submitted', style: 'header' },
                    { value: 'Reviewed By', style: 'header' },
                    { value: 'Reviewed At', style: 'header' },
                    { value: 'Review Remarks', style: 'header' },
                    { value: 'Application', style: 'header' },
                ],
                ...dataRows,
            ],
        });
        logActivity({
            action: 'landbank.export',
            category: 'document',
            description: `Exported LandBank account roster (${filtered.length} record${filtered.length === 1 ? '' : 's'}).`,
            subjectType: 'report',
            subjectId: null,
            properties: { count: filtered.length, period_id: periodFilter || null },
        }).catch(() => {});
        setMessage(`Exported ${filtered.length} LandBank account record${filtered.length === 1 ? '' : 's'}.`);
    }

    if (loading) {
        return (
            <Layout title="LandBank Accounts" subtitle="Student LandBank screenshots, account numbers and review status.">
                <PageSkeleton rows={5} />
            </Layout>
        );
    }

    const selectedReview = selected ? reviewMeta(selected.review_status) : null;
    const selectedScreenshot = selected ? screenshotMeta(selected.document_status) : null;
    const canEditSelected = Boolean(canReview && selected?.review_available && !selected?.is_archived);

    return (
        <Layout
            title="LandBank Accounts"
            subtitle={isAdmin ? 'Oversight of student LandBank screenshots, account details and staff reviews.' : 'Review student LandBank screenshots and record the verified account details on file.'}
        >
            <div className="panel-table-page w-full space-y-4">
                <FormError>{error}</FormError>
                {message && <SuccessNote>{message}</SuccessNote>}

                <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-3 text-[12px] leading-relaxed text-blue-800">
                    <Icon path={ICONS.shield} className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                        LandBank account numbers and screenshots are sensitive. Access is limited to authorized NEAP staff and
                        administrators. Screenshots open through a private, time-limited link and account numbers are not written
                        to the activity log.
                    </span>
                </div>

                {reviewUnavailable && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[12px] leading-relaxed text-amber-800">
                        Submitted screenshots are visible, but saving account reviews needs the latest database update. Ask the
                        administrator to apply the LandBank account review update.
                    </div>
                )}

                {!isAdmin && !canReview && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[12px] leading-relaxed text-slate-600">
                        You have read-only access to LandBank accounts. Recording an account number or review decision requires the
                        document verification permission.
                    </div>
                )}

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                    <MetricCard label="Screenshots submitted" value={stats.total} icon={ICONS.doc} iconCls="text-[#10294F]" />
                    <MetricCard label="Awaiting review" value={stats.pending} icon={ICONS.clock} iconCls="text-[#9A6A10]" />
                    <MetricCard label="Account confirmed" value={stats.confirmed} icon={ICONS.check} iconCls="text-[#2F7D4F]" />
                    <MetricCard label="Needs correction" value={stats.correction} icon={ICONS.alert} iconCls="text-[#C2701E]" />
                    <MetricCard label={isAdmin ? 'Archived applications' : 'College submissions'} value={isAdmin ? stats.archived : rows.filter((row) => row.application_status).length} icon={ICONS.archive} />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[12px] leading-relaxed text-slate-500">
                        {isAdmin
                            ? 'Use this roster for account-verification oversight. Exports follow the active filters.'
                            : 'Open a submission to compare the screenshot with the account details before confirming it.'}
                    </p>
                    {isAdmin && (
                        <PrimaryButton type="button" onClick={exportAccounts} disabled={!filtered.length}>
                            <Icon path={ICONS.download} className="h-4 w-4" />
                            Export Excel
                        </PrimaryButton>
                    )}
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                    <div className="flex items-center gap-2">
                        <div className="relative min-w-0 flex-1">
                            <Icon path={ICONS.search} className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                                type="search"
                                placeholder="Search student, ID, reference or account no…"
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
                            {activeFilters > 0 && <span className="rounded-full bg-white/20 px-1.5 text-[10px]">{activeFilters}</span>}
                        </button>
                    </div>

                    {filtersOpen && (
                        <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                            <div className="grid gap-2 sm:grid-cols-2">
                                <Select value={periodFilter} onChange={(event) => setPeriodFilter(event.target.value)} aria-label="Filter by program period">
                                    <option value="">All program periods</option>
                                    {periods.map((period) => (
                                        <option key={period.id} value={String(period.id)}>
                                            {period.academic_year} · {period.semester}
                                        </option>
                                    ))}
                                </Select>
                                <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter by account review status">
                                    {REVIEW_FILTERS.map((option) => (
                                        <option key={option.value} value={option.value}>{option.label}</option>
                                    ))}
                                </Select>
                            </div>
                            {activeFilters > 0 && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPeriodFilter('');
                                        setStatusFilter('');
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
                        title="No LandBank submissions found"
                        message="College students who submit a LandBank screenshot will appear here for account review."
                        icon={<Icon path={ICONS.money} className="h-5 w-5" />}
                    />
                ) : (
                    <>
                        <div className="space-y-3 md:hidden">
                            {paged.map((row) => {
                                const review = reviewMeta(row.review_status);
                                const screenshot = screenshotMeta(row.document_status);
                                return (
                                    <RecordCard
                                        key={row.document_id}
                                        code={row.reference_no || `APP-${row.application_id}`}
                                        codeIcon="document"
                                        status={review.label}
                                        statusClass={review.cls}
                                        title={row.full_name}
                                        subtitle={periodLabel(row)}
                                        meta={[
                                            row.student_id_no ? { icon: 'id', text: `Student ID: ${row.student_id_no}` } : null,
                                            { icon: 'money', text: `LandBank: ${row.account_number || 'Not recorded'}` },
                                            { icon: 'shield', text: `Screenshot: ${screenshot.label}` },
                                            { icon: 'calendar', text: row.submitted_at ? `Submitted ${formatDateTime(row.submitted_at)}` : 'Submission date not recorded' },
                                            row.is_archived ? { icon: 'archive', text: 'Archived application' } : null,
                                        ]}
                                        actions={
                                            <>
                                                <button
                                                    type="button"
                                                    onClick={() => openRow(row)}
                                                    className="inline-flex flex-1 items-center justify-center rounded-lg bg-[#0E254B] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#143D73]"
                                                >
                                                    <Icon path={ICONS.eye} className="mr-1.5 h-4 w-4" />
                                                    View details
                                                </button>
                                                {!isAdmin && canReview && row.review_status === 'pending' && (
                                                    <button
                                                        type="button"
                                                        onClick={() => openRow(row)}
                                                        className="inline-flex flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                                    >
                                                        Review account
                                                    </button>
                                                )}
                                            </>
                                        }
                                    />
                                );
                            })}
                        </div>

                        <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
                            <div className="overflow-x-auto">
                                <table className="data-table w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 bg-slate-50">
                                            {['Student', 'Reference', 'LandBank account', 'Account review', 'Screenshot', 'Submitted', 'Actions'].map((heading) => (
                                                <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                                                    {heading}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {paged.map((row) => {
                                            const review = reviewMeta(row.review_status);
                                            const screenshot = screenshotMeta(row.document_status);
                                            return (
                                                <tr key={row.document_id} className="transition-colors hover:bg-slate-50">
                                                    <td data-label="Student" className="px-5 py-3">
                                                        <p className="font-semibold text-slate-800">{row.full_name}</p>
                                                        <p className="text-[11px] text-slate-400">
                                                            {[row.student_id_no ? `ID: ${row.student_id_no}` : null, periodLabel(row), row.is_archived ? 'Archived' : null].filter(Boolean).join(' · ')}
                                                        </p>
                                                    </td>
                                                    <td data-label="Reference" className="px-5 py-3 font-mono text-xs text-slate-600">{row.reference_no || `APP-${row.application_id}`}</td>
                                                    <td data-label="LandBank account" className="px-5 py-3">
                                                        <AccountNumber value={row.account_number} onCopy={copyNumber} copied={copied} />
                                                        {row.account_name && <p className="mt-0.5 text-[11px] text-slate-400">{row.account_name}</p>}
                                                    </td>
                                                    <td data-label="Account review" className="px-5 py-3">
                                                        <StatusChip label={review.label} cls={review.cls} />
                                                        {row.reviewer_name && <p className="mt-1 text-[11px] text-slate-400">by {row.reviewer_name}</p>}
                                                    </td>
                                                    <td data-label="Screenshot" className="px-5 py-3">
                                                        <StatusChip label={screenshot.label} cls={screenshot.cls} />
                                                    </td>
                                                    <td data-label="Submitted" className="px-5 py-3 text-xs text-slate-500">{formatDateTime(row.submitted_at)}</td>
                                                    <td data-label="Actions" className="px-5 py-3">
                                                        <button
                                                            type="button"
                                                            onClick={() => openRow(row)}
                                                            className="inline-flex items-center justify-center rounded-lg bg-[#0E254B] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#143D73]"
                                                        >
                                                            View details
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                            <Pagination
                                page={currentPage}
                                pageSize={PAGE_SIZE}
                                total={filtered.length}
                                onPageChange={setPage}
                                noun="LandBank submission"
                                nounPlural="LandBank submissions"
                                extra={`${stats.pending} awaiting review`}
                            />
                        </div>
                    </>
                )}
            </div>

            <Modal
                open={Boolean(selected)}
                onClose={closeModal}
                title="LandBank account details"
                subtitle={selected ? `${selected.full_name} · ${selected.reference_no || `Application ${selected.application_id}`}` : ''}
                maxWidth="max-w-6xl"
            >
                {selected && (
                    <div className="space-y-4">
                        <dl className="grid gap-x-4 gap-y-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 sm:grid-cols-2 lg:grid-cols-4">
                            <div>
                                <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Student</dt>
                                <dd className="mt-0.5 text-[12.5px] font-semibold text-slate-800">{selected.full_name}</dd>
                            </div>
                            <div>
                                <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Student ID</dt>
                                <dd className="mt-0.5 text-[12.5px] font-semibold text-slate-800">{selected.student_id_no || '—'}</dd>
                            </div>
                            <div>
                                <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Program period</dt>
                                <dd className="mt-0.5 text-[12.5px] font-semibold text-slate-800">{periodLabel(selected)}</dd>
                            </div>
                            <div>
                                <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Screenshot version</dt>
                                <dd className="mt-0.5 text-[12.5px] font-semibold text-slate-800">Version {selected.document_version}</dd>
                            </div>
                        </dl>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                                <StatusChip label={selectedReview.label} cls={selectedReview.cls} />
                                <StatusChip label={`Screenshot: ${selectedScreenshot.label}`} cls={selectedScreenshot.cls} />
                                {selected.is_archived && <StatusChip label="Archived application" cls="bg-slate-100 text-slate-600 ring-slate-200" />}
                            </div>
                            {!isAdmin && (
                                <Link
                                    to={`/staff/applications/${selected.application_id}`}
                                    className="text-xs font-bold text-[#0E254B] hover:underline"
                                >
                                    Open full application →
                                </Link>
                            )}
                        </div>

                        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
                            <div className="min-w-0 space-y-2">
                                <DocumentViewer
                                    filePath={selected.file_path}
                                    fileType={selected.file_type}
                                    fileName={selected.original_filename}
                                    title="LandBank screenshot"
                                    heightClass="h-[42dvh] min-h-[260px] sm:h-[54dvh]"
                                    emptyLabel="No LandBank screenshot was uploaded."
                                />
                                <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-500">
                                    Private student screenshot shown through a time-limited link. Close this window when finished.
                                </p>
                            </div>

                            <div className="min-w-0 space-y-3">
                                <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
                                    <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">Recorded LandBank account</p>
                                    <div className="mt-2">
                                        <AccountNumber value={selected.account_number} onCopy={copyNumber} copied={copied} />
                                    </div>
                                    <p className="mt-2 text-[12px] text-slate-600">{selected.account_name || 'Account name not recorded'}</p>
                                    {selected.reviewed_at && (
                                        <p className="mt-2 border-t border-slate-100 pt-2 text-[11px] text-slate-400">
                                            Reviewed {formatDateTime(selected.reviewed_at)}{selected.reviewer_name ? ` by ${selected.reviewer_name}` : ''}.
                                        </p>
                                    )}
                                </div>

                                {isAdmin ? (
                                    <div className="rounded-xl border border-blue-100 bg-blue-50 px-3.5 py-3 text-[12px] leading-relaxed text-blue-800">
                                        Admin oversight is read-only. Staff record and confirm account details; administrators
                                        monitor review completion and export the filtered roster for record oversight.
                                    </div>
                                ) : canReview ? (
                                    <form onSubmit={submitReview} className="space-y-3">
                                        <Field label="LandBank account number" htmlFor="landbank-account-number" required={form.reviewStatus === 'confirmed'}>
                                            <TextInput
                                                id="landbank-account-number"
                                                value={form.accountNumber}
                                                onChange={(event) => setForm((prev) => ({ ...prev, accountNumber: event.target.value.replace(/\D/g, '').slice(0, 32) }))}
                                                inputMode="numeric"
                                                placeholder="Enter the account number from the screenshot"
                                                disabled={saving || !selected.review_available || selected.is_archived}
                                            />
                                        </Field>

                                        <Field label="Account name" htmlFor="landbank-account-name" hint="Optional, but useful for matching the student.">
                                            <TextInput
                                                id="landbank-account-name"
                                                value={form.accountName}
                                                onChange={(event) => setForm((prev) => ({ ...prev, accountName: event.target.value }))}
                                                placeholder="Name shown on the LandBank account"
                                                maxLength={200}
                                                disabled={saving || !selected.review_available || selected.is_archived}
                                            />
                                        </Field>

                                        <div>
                                            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">Review decision</p>
                                            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="LandBank review decision">
                                                {[
                                                    { value: 'confirmed', label: 'Confirm account' },
                                                    { value: 'needs_correction', label: 'Needs correction' },
                                                ].map((option) => {
                                                    const active = form.reviewStatus === option.value;
                                                    return (
                                                        <button
                                                            key={option.value}
                                                            type="button"
                                                            role="radio"
                                                            aria-checked={active}
                                                            onClick={() => setForm((prev) => ({ ...prev, reviewStatus: option.value }))}
                                                            className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                                                                active
                                                                    ? 'border-[#0E254B] bg-[#0E254B] text-white'
                                                                    : 'border-slate-200 bg-white text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                                                            }`}
                                                        >
                                                            {option.label}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        <Field label="Remarks" htmlFor="landbank-review-remarks" required={form.reviewStatus === 'needs_correction'}>
                                            <Textarea
                                                id="landbank-review-remarks"
                                                value={form.remarks}
                                                onChange={(event) => setForm((prev) => ({ ...prev, remarks: event.target.value }))}
                                                rows={3}
                                                maxLength={1000}
                                                placeholder={form.reviewStatus === 'needs_correction' ? 'Explain what the student needs to correct…' : 'Optional review note…'}
                                                disabled={saving || !selected.review_available || selected.is_archived}
                                            />
                                        </Field>

                                        <FormError>{actionError}</FormError>

                                        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                                            <SecondaryButton type="button" onClick={closeModal} disabled={saving}>Close</SecondaryButton>
                                            <PrimaryButton type="submit" busy={saving} disabled={!canEditSelected}>
                                                {saving ? 'Saving…' : 'Save review'}
                                            </PrimaryButton>
                                        </div>
                                    </form>
                                ) : (
                                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[12px] leading-relaxed text-slate-600">
                                        You have read-only access. Recording a LandBank account review requires the document verification permission.
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                )}
            </Modal>
        </Layout>
    );
}
