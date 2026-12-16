import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import StaffLayout from '@/layouts/StaffLayout';
import { useAuth } from '@/context/AuthContext';
import {
    deleteApplicationRow,
    fetchApplicantsByUser,
    fetchStaffApplications,
    setApplicationArchived,
    updateApplicationStaff,
} from '@/lib/data';
import { APPLICATION_STATUS, formatDate } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { RecordCard } from '@/components/RecordCard';
import { EmptyState, StatusChip } from '@/components/ui';
import PageSkeleton from '@/components/PageSkeleton';
import { FormError, SuccessNote } from '@/components/Form';
import { ConfirmDialog } from '@/components/Modal';

const STATUS_FILTERS = [
    { value: '', label: 'All' },
    { value: 'submitted', label: 'Submitted' },
    { value: 'under_review', label: 'Under review' },
    { value: 'approved', label: 'Approved' },
    { value: 'incomplete', label: 'Incomplete' },
    { value: 'rejected', label: 'Rejected' },
    { value: 'draft', label: 'Draft' },
    { value: '__archived', label: 'Archived' },
];

const ARCHIVED_CHIP = { label: 'Archived', cls: 'bg-slate-100 text-slate-600 ring-slate-200' };

function studentName(application, applicants) {
    const applicant = applicants[application.user_id];
    if (applicant) return `${applicant.last_name}, ${applicant.given_name}`;
    return application.student?.full_name ?? '—';
}

export default function StaffApplications() {
    const { user, role } = useAuth();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [applications, setApplications] = useState([]);
    const [applicants, setApplicants] = useState({});
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('');
    const [type, setType] = useState('');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [accepting, setAccepting] = useState(null);
    const [archiving, setArchiving] = useState(null);
    const [archiveBusy, setArchiveBusy] = useState(false);
    const [restoringId, setRestoringId] = useState(null);
    const [deletingApp, setDeletingApp] = useState(null);
    const [deleteBusy, setDeleteBusy] = useState(false);

    const loadApplicants = async (rows) => {
        const userIds = [...new Set(rows.map((row) => row.user_id))];
        const people = await fetchApplicantsByUser(userIds);
        setApplicants(people);
    };

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const rows = await fetchStaffApplications();
                if (!active) return;
                setApplications(rows);
                await loadApplicants(rows);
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

    const accept = async (application) => {
        if (!user) return;
        setAccepting(application.id);
        setError('');
        try {
            const updated = await updateApplicationStaff(
                application.id,
                {
                    status: 'under_review',
                    evaluated_by: user.id,
                    evaluated_at: new Date().toISOString(),
                },
                `Application ${application.reference_no} accepted for evaluation.`,
            );
            setApplications((prev) => prev.map((row) => (row.id === application.id ? { ...row, ...updated } : row)));
        } catch (acceptError) {
            setError(acceptError.message);
        } finally {
            setAccepting(null);
        }
    };

    const confirmArchive = async () => {
        if (!archiving) return;
        setArchiveBusy(true);
        setError('');
        try {
            const updated = await setApplicationArchived(archiving, true);
            setApplications((prev) => prev.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)));
            setMessage(`Archived application ${archiving.reference_no}. It is hidden from the normal list until restored.`);
            setArchiving(null);
        } catch (archiveError) {
            setError(archiveError.message);
        } finally {
            setArchiveBusy(false);
        }
    };

    const restore = async (application) => {
        setRestoringId(application.id);
        setError('');
        try {
            const updated = await setApplicationArchived(application, false);
            setApplications((prev) => prev.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)));
            setMessage(`Restored application ${application.reference_no}.`);
        } catch (restoreError) {
            setError(restoreError.message);
        } finally {
            setRestoringId(null);
        }
    };

    const confirmDelete = async () => {
        if (!deletingApp) return;
        setDeleteBusy(true);
        setError('');
        try {
            await deleteApplicationRow(deletingApp);
            setApplications((prev) => prev.filter((row) => row.id !== deletingApp.id));
            setMessage(`Permanently deleted application ${deletingApp.reference_no}.`);
            setDeletingApp(null);
        } catch (deleteError) {
            setError(deleteError.message);
        } finally {
            setDeleteBusy(false);
        }
    };

    const filtered = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return applications.filter((app) => {
            // Archived applications are soft-hidden behind their own filter.
            if (status === '__archived') {
                if (!app.is_archived) return false;
            } else {
                if (app.is_archived) return false;
                if (status && app.status !== status) return false;
            }
            if (type && app.application_type !== type) return false;
            if (!needle) return true;
            const name = studentName(app, applicants).toLowerCase();
            return (
                name.includes(needle) ||
                (app.reference_no ?? '').toLowerCase().includes(needle) ||
                (app.student?.email ?? '').toLowerCase().includes(needle) ||
                (app.student?.student_id_no ?? '').toLowerCase().includes(needle)
            );
        });
    }, [applications, applicants, search, status, type]);

    const activeFilters = [search, status, type].filter(Boolean).length;

    if (loading) {
        return (
            <StaffLayout title="Application Management" subtitle="Review submitted applications.">
                <PageSkeleton rows={4} />
            </StaffLayout>
        );
    }

    return (
        <StaffLayout
            title="Application Management"
            subtitle="Whole-application workspace: review student information, accept for evaluation and approve or reject. Verify individual documents in Document Verification."
        >
            <div className="w-full space-y-4">
                <FormError>{error}</FormError>
                <SuccessNote>{message}</SuccessNote>

                <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                    <div className="flex items-center gap-2">
                        <div className="relative min-w-0 flex-1">
                            <Icon path={ICONS.search} className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Search name, email, reference no, LRN…"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-700 focus:border-[#0E254B] focus:outline-none focus:ring-2 focus:ring-[#0E254B]/20"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={() => setFiltersOpen((open) => !open)}
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                                activeFilters > 1 || filtersOpen
                                    ? 'border-[#0E254B] bg-[#0E254B] text-white'
                                    : 'border-slate-200 text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                            }`}
                            aria-expanded={filtersOpen}
                        >
                            <Icon path={ICONS.filter} className="h-4 w-4" />
                            Filters
                            {activeFilters > 0 && (
                                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-white/25 px-1 text-[10px]">
                                    {activeFilters}
                                </span>
                            )}
                        </button>
                    </div>

                    {filtersOpen && (
                        <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                            <div className="flex flex-wrap items-center gap-2">
                                <select
                                    value={type}
                                    onChange={(event) => setType(event.target.value)}
                                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 focus:border-[#0E254B] focus:outline-none"
                                >
                                    <option value="">All application types</option>
                                    <option value="new">New applications</option>
                                    <option value="renewal">Renewals</option>
                                </select>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSearch('');
                                        setStatus('');
                                        setType('');
                                    }}
                                    className="text-[11.5px] font-bold text-[#2C6BA8] hover:underline"
                                >
                                    Clear all filters
                                </button>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {STATUS_FILTERS.map((filter) => (
                                    <button
                                        key={filter.value}
                                        type="button"
                                        onClick={() => setStatus(filter.value)}
                                        className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                                            status === filter.value
                                                ? 'bg-[#0E254B] text-white'
                                                : 'border border-slate-200 bg-white text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                                        }`}
                                    >
                                        {filter.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    <div className="space-y-3 p-3 md:hidden">
                        {filtered.length === 0 ? (
                            <EmptyState title="No applications found" message="Try clearing the search or filters." />
                        ) : (
                            filtered.map((app) => {
                                const chip = app.is_archived
                                    ? ARCHIVED_CHIP
                                    : APPLICATION_STATUS[app.status] ?? APPLICATION_STATUS.draft;
                                const applicant = applicants[app.user_id];
                                return (
                                    <RecordCard
                                        key={app.id}
                                        code={app.reference_no}
                                        status={chip.label}
                                        statusClass={chip.cls}
                                        title={studentName(app, applicants)}
                                        subtitle={`${app.application_type === 'renewal' ? 'Semester renewal' : 'New application'}${applicant?.barangay ? ` · Brgy. ${applicant.barangay}` : ''}`}
                                        meta={[
                                            { icon: 'calendar', text: app.submitted_at ? `Submitted ${formatDate(app.submitted_at)}` : 'Not yet submitted' },
                                            app.student?.student_id_no ? { icon: 'id', text: `LRN ${app.student.student_id_no}` } : null,
                                            app.student?.email ? { icon: 'mail', text: app.student.email } : null,
                                        ]}
                                        actions={(
                                            <>
                                                <Link to={`/staff/applications/${app.id}`} className="inline-flex flex-1 items-center justify-center rounded-lg bg-[#0E254B] px-3 py-2 text-xs font-bold text-white hover:bg-[#1a3a6b]">
                                                    View application
                                                </Link>
                                                {!app.is_archived && app.status === 'submitted' && (
                                                    <button
                                                        type="button"
                                                        onClick={() => accept(app)}
                                                        disabled={accepting === app.id}
                                                        className="inline-flex flex-1 items-center justify-center rounded-lg border border-[#0E254B]/25 px-3 py-2 text-xs font-bold text-[#0E254B] hover:bg-[#0E254B]/5 disabled:opacity-50"
                                                    >
                                                        {accepting === app.id ? 'Accepting…' : 'Accept'}
                                                    </button>
                                                )}
                                                {app.is_archived ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => restore(app)}
                                                        disabled={restoringId === app.id}
                                                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
                                                    >
                                                        <Icon path={ICONS.restore} className="h-3.5 w-3.5" />
                                                        {restoringId === app.id ? 'Restoring…' : 'Restore'}
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => setArchiving(app)}
                                                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:border-amber-300 hover:text-amber-800"
                                                    >
                                                        <Icon path={ICONS.archive} className="h-3.5 w-3.5" /> Archive
                                                    </button>
                                                )}
                                                {role === 'admin' && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setDeletingApp(app)}
                                                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-50"
                                                    >
                                                        <Icon path={ICONS.trash} className="h-3.5 w-3.5" /> Delete
                                                    </button>
                                                )}
                                            </>
                                        )}
                                    />
                                );
                            })
                        )}
                    </div>

                    <div className="hidden overflow-x-auto md:block">
                        <table className="data-table w-full text-sm">
                            <thead>
                                <tr className="border-b border-slate-200 bg-slate-50">
                                    <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">Reference</th>
                                    <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">Student</th>
                                    <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">Type</th>
                                    <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">Barangay</th>
                                    <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">Status</th>
                                    <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">Submitted</th>
                                    <th className="px-4 py-3" />
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {filtered.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-400">No applications found.</td>
                                    </tr>
                                ) : (
                                    filtered.map((app) => {
                                        const chip = app.is_archived
                                            ? ARCHIVED_CHIP
                                            : APPLICATION_STATUS[app.status] ?? APPLICATION_STATUS.draft;
                                        const applicant = applicants[app.user_id];
                                        return (
                                            <tr key={app.id} className={`transition-colors ${app.is_archived ? 'bg-slate-50/80' : 'hover:bg-slate-50'}`}>
                                                <td data-label="Reference" className="px-4 py-3 font-mono text-xs text-slate-700">{app.reference_no}</td>
                                                <td data-label="Student" className="px-4 py-3">
                                                    <p className="font-medium text-slate-800">{studentName(app, applicants)}</p>
                                                    <p className="text-[11px] text-slate-400">{app.student?.student_id_no ?? app.student?.email ?? ''}</p>
                                                </td>
                                                <td data-label="Type" className="px-4 py-3">
                                                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${app.application_type === 'renewal' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                                                        {app.application_type === 'renewal' ? 'Renewal' : 'New'}
                                                    </span>
                                                </td>
                                                <td data-label="Barangay" className="px-4 py-3 text-slate-600">{applicant?.barangay ?? '—'}</td>
                                                <td data-label="Status" className="px-4 py-3"><StatusChip label={chip.label} cls={chip.cls} /></td>
                                                <td data-label="Submitted" className="px-4 py-3 text-slate-500">{app.submitted_at ? formatDate(app.submitted_at) : '—'}</td>
                                                <td data-label="Actions" className="px-4 py-3">
                                                    <div className="flex flex-wrap items-center justify-end gap-2">
                                                        <Link to={`/staff/applications/${app.id}`} className="rounded-lg bg-[#0E254B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1a3a6b]">
                                                            View
                                                        </Link>
                                                        {!app.is_archived && app.status === 'submitted' && (
                                                            <button
                                                                type="button"
                                                                onClick={() => accept(app)}
                                                                disabled={accepting === app.id}
                                                                className="rounded-lg border border-[#0E254B]/25 px-3 py-1.5 text-xs font-semibold text-[#0E254B] hover:bg-[#0E254B]/5 disabled:opacity-50"
                                                            >
                                                                {accepting === app.id ? 'Accepting…' : 'Accept'}
                                                            </button>
                                                        )}
                                                        {app.is_archived ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => restore(app)}
                                                                disabled={restoringId === app.id}
                                                                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
                                                            >
                                                                <Icon path={ICONS.restore} className="h-3.5 w-3.5" />
                                                                {restoringId === app.id ? 'Restoring…' : 'Restore'}
                                                            </button>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                onClick={() => setArchiving(app)}
                                                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-amber-300 hover:text-amber-800"
                                                            >
                                                                <Icon path={ICONS.archive} className="h-3.5 w-3.5" /> Archive
                                                            </button>
                                                        )}
                                                        {role === 'admin' && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setDeletingApp(app)}
                                                                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                                                            >
                                                                <Icon path={ICONS.trash} className="h-3.5 w-3.5" /> Delete
                                                            </button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                <p className="text-[11px] text-slate-400">
                    Showing {filtered.length} of {applications.length} application{applications.length === 1 ? '' : 's'}
                    {status === '__archived' ? ' (archived)' : ' (archived applications are hidden)'}.
                </p>
            </div>

            <ConfirmDialog
                open={Boolean(archiving)}
                onClose={() => setArchiving(null)}
                onConfirm={confirmArchive}
                title="Archive application?"
                message={archiving
                    ? `${archiving.reference_no ?? 'This application'} will be hidden from the normal list and from the student's active application. All data is kept and can be restored anytime.`
                    : ''}
                confirmLabel="Archive application"
                busy={archiveBusy}
            />

            <ConfirmDialog
                open={Boolean(deletingApp)}
                onClose={() => setDeletingApp(null)}
                onConfirm={confirmDelete}
                title="Delete application permanently?"
                message={deletingApp
                    ? `${deletingApp.reference_no ?? 'This application'} and its submitted documents, verifications and requests will be deleted permanently. This cannot be undone.`
                    : ''}
                confirmLabel="Delete permanently"
                danger
                busy={deleteBusy}
            />
        </StaffLayout>
    );
}
