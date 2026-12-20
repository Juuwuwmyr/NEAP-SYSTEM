import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import StaffLayout from '@/layouts/StaffLayout';
import { useAuth } from '@/context/AuthContext';
import {
    acceptApplication,
    deleteApplicationRow,
    fetchApplicantsByUser,
    fetchStaffApplications,
    rpcErrorMessage,
    setApplicationArchived,
} from '@/lib/data';
import { formatDate } from '@/lib/format';
import { useRouteSearch } from '@/lib/useRouteSearch';
import { Icon, ICONS } from '@/components/icons';
import { Field, FormError, PrimaryButton, SecondaryButton, SuccessNote, Textarea } from '@/components/Form';
import Modal, { ConfirmDialog } from '@/components/Modal';
import { useStaffCapabilities } from './useCapabilities';

const PAGE_SIZE = 10;

const CARD = 'rounded-xl border border-[#DDE3EC] bg-white shadow-[0_1px_2px_rgba(16,41,79,0.04)]';

const STATUS_META = {
    draft: { label: 'Draft', badge: 'bg-[#EEF2F6] text-[#4A5A6E]' },
    submitted: { label: 'Submitted', badge: 'bg-[#EAF1F9] text-[#315B91]' },
    under_review: { label: 'Under Review', badge: 'bg-[#FBF3E2] text-[#8A5D00]' },
    waitlisted: { label: 'Waitlisted', badge: 'bg-violet-50 text-violet-700' },
    approved: { label: 'Approved', badge: 'bg-[#E9F4EE] text-[#276749]' },
    rejected: { label: 'Rejected', badge: 'bg-[#FAECEC] text-[#A83232]' },
    incomplete: { label: 'Incomplete', badge: 'bg-[#FDF0E6] text-[#B45F1A]' },
};

const ARCHIVED_META = { label: 'Archived', badge: 'bg-[#EEF2F6] text-[#5E6E82]' };

const STATUS_FILTERS = [
    { value: '', label: 'All statuses' },
    { value: 'draft', label: 'Draft' },
    { value: 'submitted', label: 'Submitted' },
    { value: 'under_review', label: 'Under Review' },
    { value: 'waitlisted', label: 'Waitlisted' },
    { value: 'approved', label: 'Approved' },
    { value: 'rejected', label: 'Rejected' },
    { value: 'incomplete', label: 'Incomplete' },
    { value: '__archived', label: 'Archived' },
];

const TYPE_LABELS = {
    new: 'New Application',
    renewal: 'Renewal',
};

const DATE_FILTERS = [
    { value: '', label: 'Any time' },
    { value: 'today', label: 'Today' },
    { value: '7d', label: 'Last 7 days' },
    { value: '30d', label: 'Last 30 days' },
    { value: 'month', label: 'This month' },
    { value: 'custom', label: 'Custom range' },
];

const FIELD_CLASS =
    'h-9 w-full rounded-md border border-[#DDE3EC] bg-white px-2.5 text-[12.5px] text-[#263445] focus:border-[#315B91] focus:outline-none focus:ring-2 focus:ring-[#315B91]/15';

const ACTION_BUTTON =
    'inline-flex h-8 items-center justify-center rounded-md px-3 text-[12px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315B91]/40 disabled:cursor-not-allowed disabled:opacity-60';
const PRIMARY_ACTION = `${ACTION_BUTTON} bg-[#10294F] text-white hover:bg-[#1B3A66]`;
const SECONDARY_ACTION = `${ACTION_BUTTON} border border-[#DDE3EC] bg-white text-[#10294F] hover:border-[#B9C8D9] hover:bg-[#F3F5F8]`;
const WARN_ACTION = `${ACTION_BUTTON} border border-[#D5A52C]/50 bg-[#FBF6E9] text-[#7A5B10] hover:bg-[#F4E9CE]`;

function studentName(application, applicants) {
    const applicant = applicants[application.user_id];
    if (applicant) return `${applicant.last_name}, ${applicant.given_name}`;
    return application.student?.full_name ?? '—';
}

function studentSecondary(application) {
    if (application.student?.student_id_no) return `LRN ${application.student.student_id_no}`;
    return application.student?.email ?? '';
}

function barangayOf(application, applicants) {
    return applicants[application.user_id]?.barangay?.trim() ?? '';
}

function toDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function matchesDateFilter(application, filter, from, to) {
    if (!filter) return true;
    if (!application.submitted_at) return false;
    const submitted = new Date(application.submitted_at);
    if (Number.isNaN(submitted.getTime())) return false;
    const now = new Date();
    if (filter === 'today') return toDateKey(submitted) === toDateKey(now);
    if (filter === '7d' || filter === '30d') {
        const start = new Date(now);
        start.setHours(0, 0, 0, 0);
        start.setDate(start.getDate() - (filter === '7d' ? 6 : 29));
        return submitted >= start;
    }
    if (filter === 'month') {
        return submitted.getFullYear() === now.getFullYear() && submitted.getMonth() === now.getMonth();
    }
    if (filter === 'custom') {
        const key = toDateKey(submitted);
        if (from && key < from) return false;
        if (to && key > to) return false;
        return true;
    }
    return true;
}

function StatusBadge({ archived, status }) {
    const meta = archived
        ? ARCHIVED_META
        : STATUS_META[status] ?? { label: status ?? '—', badge: 'bg-[#EEF2F6] text-[#4A5A6E]' };
    return (
        <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold ${meta.badge}`}>
            <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" aria-hidden="true" />
            {meta.label}
        </span>
    );
}

function EmptyPanel({ icon, title, message, action }) {
    return (
        <div className="px-5 py-12 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-[#DDE3EC] bg-[#F7F9FB] text-[#718096]">
                <Icon path={icon} className="h-5 w-5" />
            </div>
            <p className="mt-3 text-[13.5px] font-semibold text-[#263445]">{title}</p>
            <p className="mx-auto mt-1 max-w-md text-[12px] leading-relaxed text-[#718096]">{message}</p>
            {action && <div className="mt-4 flex justify-center">{action}</div>}
        </div>
    );
}

function ActionMenu({ items, label = 'More actions' }) {
    const [open, setOpen] = useState(false);
    const [placement, setPlacement] = useState({ top: 0, left: 0 });
    const buttonRef = useRef(null);
    const menuRef = useRef(null);
    const menuId = useId();

    useEffect(() => {
        if (!open) return undefined;
        const onPointerDown = (event) => {
            if (buttonRef.current?.contains(event.target)) return;
            if (menuRef.current?.contains(event.target)) return;
            setOpen(false);
        };
        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                setOpen(false);
                buttonRef.current?.focus();
            }
        };
        const onReflow = () => setOpen(false);
        document.addEventListener('mousedown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        window.addEventListener('resize', onReflow);
        window.addEventListener('scroll', onReflow, true);
        return () => {
            document.removeEventListener('mousedown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('resize', onReflow);
            window.removeEventListener('scroll', onReflow, true);
        };
    }, [open]);

    const toggle = () => {
        if (open) {
            setOpen(false);
            return;
        }
        const rect = buttonRef.current?.getBoundingClientRect();
        if (!rect) return;
        const width = 184;
        const height = items.length * 38 + 10;
        const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
        const spaceBelow = window.innerHeight - rect.bottom;
        const top = spaceBelow >= height + 12 ? rect.bottom + 6 : Math.max(8, rect.top - height - 6);
        setPlacement({ top, left });
        setOpen(true);
    };

    return (
        <>
            <button
                ref={buttonRef}
                type="button"
                onClick={toggle}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={open ? menuId : undefined}
                aria-label={label}
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315B91]/40 ${
                    open
                        ? 'border-[#B9C8D9] bg-[#F3F5F8] text-[#10294F]'
                        : 'border-[#DDE3EC] bg-white text-[#52637A] hover:border-[#B9C8D9] hover:bg-[#F3F5F8] hover:text-[#10294F]'
                }`}
            >
                <Icon path={ICONS.more} className="h-4 w-4" />
            </button>
            {open && (
                <div
                    id={menuId}
                    ref={menuRef}
                    role="menu"
                    aria-label={label}
                    className="fade-in fixed z-50 w-[184px] rounded-lg border border-[#DDE3EC] bg-white p-1 shadow-[0_10px_28px_-8px_rgba(16,41,79,0.28)]"
                    style={{ top: placement.top, left: placement.left }}
                >
                    {items.map((item) => (
                        <button
                            key={item.label}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                                setOpen(false);
                                item.onClick();
                            }}
                            className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[12px] font-semibold transition-colors ${
                                item.danger ? 'text-[#B42318] hover:bg-[#FAECEC]' : 'text-[#263445] hover:bg-[#F3F5F8]'
                            }`}
                        >
                            <Icon path={item.icon} className="h-4 w-4 shrink-0" />
                            {item.label}
                        </button>
                    ))}
                </div>
            )}
        </>
    );
}

export default function StaffApplications() {
    const { role } = useAuth();
    const { can, canAny, loading: capabilitiesLoading } = useStaffCapabilities();
    const canReview = can('application.review');
    const canArchive = can('application.archive');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [applications, setApplications] = useState([]);
    const [applicants, setApplicants] = useState({});
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('');
    const [type, setType] = useState('');
    const [barangay, setBarangay] = useState('');
    useRouteSearch((term) => setSearch(term));
    const [dateFilter, setDateFilter] = useState('');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [page, setPage] = useState(1);
    const [accepting, setAccepting] = useState(null);
    const [archiving, setArchiving] = useState(null);
    const [archiveReason, setArchiveReason] = useState('');
    const [archiveError, setArchiveError] = useState('');
    const [archiveBusy, setArchiveBusy] = useState(false);
    const [restoringId, setRestoringId] = useState(null);
    const [deletingApp, setDeletingApp] = useState(null);
    const [deleteBusy, setDeleteBusy] = useState(false);
    const filterRef = useRef(null);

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

    useEffect(() => {
        if (!filtersOpen) return undefined;
        const onPointerDown = (event) => {
            if (filterRef.current && !filterRef.current.contains(event.target)) setFiltersOpen(false);
        };
        const onKeyDown = (event) => {
            if (event.key === 'Escape') setFiltersOpen(false);
        };
        document.addEventListener('mousedown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('mousedown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [filtersOpen]);

    const reloadList = async () => {
        const rows = await fetchStaffApplications();
        setApplications(rows);
        await loadApplicants(rows);
    };

    const retryLoad = async () => {
        setLoading(true);
        setError('');
        try {
            await reloadList();
        } catch (loadError) {
            setError(loadError.message);
        } finally {
            setLoading(false);
        }
    };

    const accept = async (application) => {
        if (!canReview) {
            setError('You do not have permission to review applications.');
            return;
        }
        setAccepting(application.id);
        setError('');
        try {
            const updated = await acceptApplication(application.id, null);
            setApplications((prev) => prev.map((row) => (row.id === application.id ? { ...row, ...updated } : row)));
        } catch (acceptError) {
            setError(rpcErrorMessage(acceptError, 'Could not accept the application.'));
            await reloadList().catch(() => {});
        } finally {
            setAccepting(null);
        }
    };

    const openArchive = (application) => {
        setArchiveReason('');
        setArchiveError('');
        setArchiving(application);
    };

    const closeArchive = () => {
        if (archiveBusy) return;
        setArchiving(null);
        setArchiveReason('');
        setArchiveError('');
    };

    const confirmArchive = async () => {
        if (!archiving || !canArchive) return;
        if (!archiveReason.trim()) {
            setArchiveError('Enter a reason for archiving this application.');
            return;
        }
        setArchiveBusy(true);
        setArchiveError('');
        setError('');
        try {
            const updated = await setApplicationArchived(archiving, true, archiveReason.trim());
            setApplications((prev) => prev.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)));
            setMessage(`Archived application ${archiving.reference_no}. It is hidden from the normal list until restored.`);
            setArchiving(null);
            setArchiveReason('');
        } catch (archiveFailure) {
            setArchiveError(rpcErrorMessage(archiveFailure, 'Could not archive the application.'));
            await reloadList().catch(() => {});
        } finally {
            setArchiveBusy(false);
        }
    };

    const restore = async (application) => {
        if (!canArchive) {
            setError('You do not have permission to restore applications.');
            return;
        }
        setRestoringId(application.id);
        setError('');
        try {
            const updated = await setApplicationArchived(application, false, 'Restored by NEAP staff.');
            setApplications((prev) => prev.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)));
            setMessage(`Restored application ${application.reference_no}.`);
        } catch (restoreError) {
            setError(rpcErrorMessage(restoreError, 'Could not restore the application.'));
            await reloadList().catch(() => {});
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

    const archivedCount = useMemo(() => applications.filter((app) => app.is_archived).length, [applications]);

    const barangayOptions = useMemo(() => {
        const names = new Map();
        applications.forEach((app) => {
            const value = barangayOf(app, applicants);
            if (value && !names.has(value.toLowerCase())) names.set(value.toLowerCase(), value);
        });
        return [...names.values()].sort((a, b) => a.localeCompare(b));
    }, [applications, applicants]);

    const filtered = useMemo(() => {
        const needle = search.trim().toLowerCase();
        const selectedBarangay = barangay.trim().toLowerCase();
        return applications.filter((app) => {
            // Archived applications are soft-hidden behind their own filter.
            if (status === '__archived') {
                if (!app.is_archived) return false;
            } else {
                if (app.is_archived) return false;
                if (status && app.status !== status) return false;
            }
            if (type && app.application_type !== type) return false;
            if (selectedBarangay) {
                const appBarangay = barangayOf(app, applicants).toLowerCase();
                if (selectedBarangay === '__none') {
                    if (appBarangay) return false;
                } else if (appBarangay !== selectedBarangay) {
                    return false;
                }
            }
            if (!matchesDateFilter(app, dateFilter, dateFrom, dateTo)) return false;
            if (!needle) return true;
            const name = studentName(app, applicants).toLowerCase();
            return (
                name.includes(needle) ||
                (app.reference_no ?? '').toLowerCase().includes(needle) ||
                (app.student?.email ?? '').toLowerCase().includes(needle) ||
                (app.student?.student_id_no ?? '').toLowerCase().includes(needle)
            );
        });
    }, [applications, applicants, search, status, type, barangay, dateFilter, dateFrom, dateTo]);

    useEffect(() => {
        setPage(1);
    }, [search, status, type, barangay, dateFilter, dateFrom, dateTo]);

    const activeFilterCount = [status, type, barangay, dateFilter].filter(Boolean).length;
    const hasAnyFilter = activeFilterCount > 0 || Boolean(search.trim());

    const clearFilters = () => {
        setSearch('');
        setStatus('');
        setType('');
        setBarangay('');
        setDateFilter('');
        setDateFrom('');
        setDateTo('');
    };

    const activeChips = [];
    if (status) {
        activeChips.push({
            key: 'status',
            label: 'Status',
            value: status === '__archived' ? 'Archived' : STATUS_META[status]?.label ?? status,
            onRemove: () => setStatus(''),
        });
    }
    if (type) {
        activeChips.push({ key: 'type', label: 'Type', value: TYPE_LABELS[type] ?? type, onRemove: () => setType('') });
    }
    if (barangay) {
        activeChips.push({
            key: 'barangay',
            label: 'Barangay',
            value: barangay === '__none' ? 'Not provided' : barangay,
            onRemove: () => setBarangay(''),
        });
    }
    if (dateFilter) {
        const preset = DATE_FILTERS.find((option) => option.value === dateFilter);
        activeChips.push({
            key: 'date',
            label: 'Submitted',
            value: dateFilter === 'custom'
                ? (dateFrom || dateTo ? `${dateFrom || 'Any'} to ${dateTo || 'Any'}` : 'Custom range')
                : preset?.label ?? dateFilter,
            onRemove: () => {
                setDateFilter('');
                setDateFrom('');
                setDateTo('');
            },
        });
    }

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const startIndex = (currentPage - 1) * PAGE_SIZE;
    const paged = filtered.slice(startIndex, startIndex + PAGE_SIZE);
    const rangeStart = filtered.length === 0 ? 0 : startIndex + 1;
    const rangeEnd = startIndex + paged.length;

    const menuItemsFor = (application) => {
        const items = [];
        if (!application.is_archived && canArchive) {
            items.push({ label: 'Archive', icon: ICONS.archive, onClick: () => openArchive(application) });
        }
        if (role === 'admin') {
            items.push({ label: 'Delete', icon: ICONS.trash, danger: true, onClick: () => setDeletingApp(application) });
        }
        return items;
    };

    if (loading) {
        return (
            <StaffLayout
                title="Application Management"
                subtitle="Review submitted applications, accept them for evaluation and record decisions."
                hideHeading
            >
                <div className="staff-applications -mx-4 -mt-6 bg-[#F3F5F8] px-4 pb-2 pt-5 sm:-mx-6 sm:-mt-8 sm:px-6 sm:pt-6 lg:-mx-8 lg:px-8">
                    <div className="mx-auto w-full max-w-[1400px]" role="status" aria-live="polite">
                        <span className="sr-only">Loading applications…</span>
                        <div className="animate-pulse space-y-4">
                            <div className="border-b border-[#DDE3EC] pb-4">
                                <div className="h-6 w-56 rounded-md bg-[#DFE7F0]" />
                                <div className="mt-2 h-3 w-96 max-w-full rounded bg-[#E7EDF4]" />
                            </div>
                            <div className={`${CARD} flex items-center gap-2 p-3`}>
                                <div className="h-10 flex-1 rounded-md bg-[#EEF2F7]" />
                                <div className="h-10 w-24 rounded-md bg-[#EEF2F7]" />
                            </div>
                            <div className={`${CARD} overflow-hidden`}>
                                <div className="h-10 border-b border-[#EDF1F5] bg-[#F7F9FB]" />
                                {[0, 1, 2, 3, 4].map((index) => (
                                    <div key={index} className="flex items-center gap-4 border-b border-[#EDF1F5] px-4 py-3.5 last:border-0">
                                        <div className="h-3 w-28 rounded bg-[#EEF2F7]" />
                                        <div className="h-3 flex-1 rounded bg-[#EEF2F7]" />
                                        <div className="hidden h-3 w-24 rounded bg-[#EEF2F7] sm:block" />
                                        <div className="h-5 w-20 rounded bg-[#EEF2F7]" />
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </StaffLayout>
        );
    }

    const loadFailed = Boolean(error) && applications.length === 0;

    return (
        <StaffLayout
            title="Application Management"
            subtitle="Review submitted applications, accept them for evaluation and record decisions. Verify individual documents in Document Verification."
            hideHeading
        >
            <div className="staff-applications -mx-4 -mt-6 bg-[#F3F5F8] px-4 pb-2 pt-5 sm:-mx-6 sm:-mt-8 sm:px-6 sm:pt-6 lg:-mx-8 lg:px-8">
                <div className="mx-auto w-full max-w-[1400px] space-y-4">
                    <header className="border-b border-[#DDE3EC] pb-4">
                        <h1 className="text-[22px] font-bold leading-tight tracking-[-0.01em] text-[#10294F] sm:text-[24px]">
                            Application Management
                        </h1>
                        <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-[#718096]">
                            Review submitted applications, accept them for evaluation and record decisions. Verify individual documents in Document Verification.
                        </p>
                    </header>

                    <FormError>{applications.length > 0 ? error : ''}</FormError>
                    <SuccessNote>{message}</SuccessNote>

                    {!capabilitiesLoading && !canAny('application.review', 'application.archive') && (
                        <div className="flex items-start gap-2.5 rounded-xl border border-[#DDE3EC] bg-[#F7F9FB] px-3.5 py-3 text-[12.5px] leading-relaxed text-[#52637A]">
                            <Icon path={ICONS.eye} className="mt-0.5 h-4 w-4 shrink-0 text-[#718096]" />
                            <span>
                                You have read-only access to applications. Accepting, archiving, and restoring applications
                                require the review or archive capability — ask an administrator if you need to take action.
                            </span>
                        </div>
                    )}

                    {loadFailed ? (
                        <div className={`${CARD} px-5 py-12 text-center`}>
                            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600">
                                <Icon path={ICONS.alert} className="h-5 w-5" />
                            </div>
                            <p className="mt-3 text-[13.5px] font-semibold text-[#263445]">Unable to load applications</p>
                            <p className="mx-auto mt-1 max-w-md text-[12px] leading-relaxed text-[#718096]">{error}</p>
                            <button
                                type="button"
                                onClick={retryLoad}
                                className="mt-4 inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-[#10294F] px-4 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#1B3A66]"
                            >
                                <Icon path={ICONS.refresh} className="h-4 w-4" />
                                Try again
                            </button>
                        </div>
                    ) : (
                        <>
                            {/* Search + filters */}
                            <div className={CARD}>
                                <div className="flex items-center gap-2 p-3">
                                    <div className="relative min-w-0 flex-1">
                                        <Icon
                                            path={ICONS.search}
                                            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]"
                                        />
                                        <input
                                            type="text"
                                            placeholder="Search by student name, email, reference number, or LRN…"
                                            value={search}
                                            onChange={(event) => setSearch(event.target.value)}
                                            aria-label="Search applications"
                                            className="h-10 w-full rounded-md border border-[#DDE3EC] bg-white pl-9 pr-9 text-[13px] text-[#263445] placeholder:text-[#9AA7B8] focus:border-[#315B91] focus:outline-none focus:ring-2 focus:ring-[#315B91]/15"
                                        />
                                        {search && (
                                            <button
                                                type="button"
                                                onClick={() => setSearch('')}
                                                aria-label="Clear search"
                                                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#718096] transition-colors hover:bg-[#F3F5F8] hover:text-[#10294F]"
                                            >
                                                <Icon path={ICONS.x} className="h-3.5 w-3.5" strokeWidth={2.2} />
                                            </button>
                                        )}
                                    </div>

                                    <div className="relative shrink-0" ref={filterRef}>
                                        <button
                                            type="button"
                                            onClick={() => setFiltersOpen((open) => !open)}
                                            aria-expanded={filtersOpen}
                                            aria-haspopup="dialog"
                                            className={`inline-flex h-10 items-center gap-1.5 rounded-md border px-3.5 text-[12px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315B91]/40 ${
                                                filtersOpen || activeFilterCount > 0
                                                    ? 'border-[#10294F] bg-[#10294F] text-white'
                                                    : 'border-[#DDE3EC] bg-white text-[#263445] hover:border-[#B9C8D9] hover:bg-[#F7F9FB]'
                                            }`}
                                        >
                                            <Icon path={ICONS.filter} className="h-4 w-4" />
                                            Filters
                                            {activeFilterCount > 0 && (
                                                <span
                                                    className={`inline-flex h-4 min-w-[16px] items-center justify-center rounded px-1 text-[10px] font-bold ${
                                                        filtersOpen ? 'bg-white/20 text-white' : 'bg-[#10294F] text-white'
                                                    }`}
                                                >
                                                    {activeFilterCount}
                                                </span>
                                            )}
                                        </button>

                                        {filtersOpen && (
                                            <div
                                                className="fade-in absolute right-0 top-[calc(100%+8px)] z-40 w-[min(86vw,344px)] rounded-lg border border-[#DDE3EC] bg-white p-4 shadow-[0_18px_40px_-12px_rgba(16,41,79,0.32)]"
                                                role="dialog"
                                                aria-label="Filter applications"
                                            >
                                                <div className="flex items-center justify-between gap-2 pb-3">
                                                    <p className="text-[13px] font-bold text-[#10294F]">Filter applications</p>
                                                    <button
                                                        type="button"
                                                        onClick={() => setFiltersOpen(false)}
                                                        aria-label="Close filters"
                                                        className="-mr-1 rounded-md p-1.5 text-[#718096] transition-colors hover:bg-[#F3F5F8] hover:text-[#10294F]"
                                                    >
                                                        <Icon path={ICONS.x} className="h-4 w-4" strokeWidth={2.2} />
                                                    </button>
                                                </div>
                                                <div className="grid gap-3 border-t border-[#EDF1F5] pt-3 sm:grid-cols-2">
                                                    <label className="block">
                                                        <span className="mb-1 block text-[11.5px] font-semibold text-[#52637A]">Application Status</span>
                                                        <select
                                                            value={status}
                                                            onChange={(event) => setStatus(event.target.value)}
                                                            className={FIELD_CLASS}
                                                        >
                                                            {STATUS_FILTERS.map((option) => (
                                                                <option key={option.value} value={option.value}>{option.label}</option>
                                                            ))}
                                                        </select>
                                                    </label>
                                                    <label className="block">
                                                        <span className="mb-1 block text-[11.5px] font-semibold text-[#52637A]">Application Type</span>
                                                        <select
                                                            value={type}
                                                            onChange={(event) => setType(event.target.value)}
                                                            className={FIELD_CLASS}
                                                        >
                                                            <option value="">All types</option>
                                                            <option value="new">New Application</option>
                                                            <option value="renewal">Renewal</option>
                                                        </select>
                                                    </label>
                                                    <label className="block">
                                                        <span className="mb-1 block text-[11.5px] font-semibold text-[#52637A]">Barangay</span>
                                                        <select
                                                            value={barangay}
                                                            onChange={(event) => setBarangay(event.target.value)}
                                                            className={FIELD_CLASS}
                                                        >
                                                            <option value="">All barangays</option>
                                                            {barangayOptions.map((name) => (
                                                                <option key={name} value={name}>{name}</option>
                                                            ))}
                                                            <option value="__none">Not provided</option>
                                                        </select>
                                                    </label>
                                                    <label className="block">
                                                        <span className="mb-1 block text-[11.5px] font-semibold text-[#52637A]">Submission Date</span>
                                                        <select
                                                            value={dateFilter}
                                                            onChange={(event) => {
                                                                const value = event.target.value;
                                                                setDateFilter(value);
                                                                if (value !== 'custom') {
                                                                    setDateFrom('');
                                                                    setDateTo('');
                                                                }
                                                            }}
                                                            className={FIELD_CLASS}
                                                        >
                                                            {DATE_FILTERS.map((option) => (
                                                                <option key={option.value} value={option.value}>{option.label}</option>
                                                            ))}
                                                        </select>
                                                    </label>
                                                    {dateFilter === 'custom' && (
                                                        <div className="grid grid-cols-2 gap-2 sm:col-span-2">
                                                            <label className="block">
                                                                <span className="mb-1 block text-[11.5px] font-semibold text-[#52637A]">From</span>
                                                                <input
                                                                    type="date"
                                                                    value={dateFrom}
                                                                    max={dateTo || undefined}
                                                                    onChange={(event) => setDateFrom(event.target.value)}
                                                                    className={FIELD_CLASS}
                                                                />
                                                            </label>
                                                            <label className="block">
                                                                <span className="mb-1 block text-[11.5px] font-semibold text-[#52637A]">To</span>
                                                                <input
                                                                    type="date"
                                                                    value={dateTo}
                                                                    min={dateFrom || undefined}
                                                                    onChange={(event) => setDateTo(event.target.value)}
                                                                    className={FIELD_CLASS}
                                                                />
                                                            </label>
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#EDF1F5] pt-3">
                                                    <button
                                                        type="button"
                                                        onClick={clearFilters}
                                                        disabled={!hasAnyFilter}
                                                        className="text-[12px] font-semibold text-[#315B91] hover:text-[#10294F] hover:underline disabled:cursor-default disabled:text-[#9AA7B8] disabled:no-underline"
                                                    >
                                                        Clear all filters
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setFiltersOpen(false)}
                                                        className="inline-flex h-8 items-center rounded-md bg-[#10294F] px-3.5 text-[12px] font-semibold text-white transition-colors hover:bg-[#1B3A66]"
                                                    >
                                                        Done
                                                    </button>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {activeChips.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1.5 border-t border-[#EDF1F5] px-3 py-2">
                                        <span className="text-[11px] font-semibold text-[#718096]">Active filters:</span>
                                        {activeChips.map((chip) => (
                                            <span
                                                key={chip.key}
                                                className="inline-flex items-center gap-1 rounded-md border border-[#DDE3EC] bg-[#F7F9FB] py-0.5 pl-2 pr-1 text-[11px] font-medium text-[#263445]"
                                            >
                                                <span className="text-[#718096]">{chip.label}:</span>
                                                {chip.value}
                                                <button
                                                    type="button"
                                                    onClick={chip.onRemove}
                                                    aria-label={`Remove ${chip.label} filter`}
                                                    className="rounded p-0.5 text-[#718096] transition-colors hover:bg-[#E4EBF3] hover:text-[#10294F]"
                                                >
                                                    <Icon path={ICONS.x} className="h-3 w-3" strokeWidth={2.2} />
                                                </button>
                                            </span>
                                        ))}
                                        <button
                                            type="button"
                                            onClick={clearFilters}
                                            className="ml-1 text-[11px] font-semibold text-[#315B91] hover:text-[#10294F] hover:underline"
                                        >
                                            Clear all
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* Applications list */}
                            <div className={`${CARD} overflow-hidden`}>
                                {filtered.length === 0 ? (
                                    applications.length === 0 ? (
                                        <EmptyPanel
                                            icon={ICONS.clipboard}
                                            title="No applications yet"
                                            message="Student applications will appear here once they are submitted."
                                        />
                                    ) : (
                                        <EmptyPanel
                                            icon={ICONS.search}
                                            title="No matching applications"
                                            message="No applications match your current search or filters. Try adjusting or clearing them."
                                            action={(
                                                <button
                                                    type="button"
                                                    onClick={clearFilters}
                                                    className="inline-flex h-8 items-center justify-center rounded-md border border-[#DDE3EC] bg-white px-3.5 text-[12px] font-semibold text-[#10294F] transition-colors hover:border-[#B9C8D9] hover:bg-[#F3F5F8]"
                                                >
                                                    Clear all filters
                                                </button>
                                            )}
                                        />
                                    )
                                ) : (
                                    <>
                                        {/* Mobile cards */}
                                        <ul className="divide-y divide-[#EDF1F5] md:hidden">
                                            {paged.map((app) => {
                                                const secondary = studentSecondary(app);
                                                const brgy = barangayOf(app, applicants);
                                                const canAccept = !app.is_archived && app.status === 'submitted' && canReview;
                                                const menuItems = menuItemsFor(app);
                                                return (
                                                    <li key={app.id} className={`px-4 py-3.5 ${app.is_archived ? 'bg-[#FAFBFD]' : ''}`}>
                                                        <div className="flex items-start justify-between gap-2">
                                                            <div className="min-w-0">
                                                                <span className="font-mono text-[11.5px] text-[#52637A]">
                                                                    {app.reference_no ?? '—'}
                                                                </span>
                                                                <p className="mt-1 break-words text-[13.5px] font-semibold leading-snug text-[#10294F]">
                                                                    {studentName(app, applicants)}
                                                                </p>
                                                                {secondary && (
                                                                    <p className="mt-0.5 break-words text-[11.5px] leading-snug text-[#718096]">
                                                                        {secondary}
                                                                    </p>
                                                                )}
                                                            </div>
                                                            <StatusBadge archived={app.is_archived} status={app.status} />
                                                        </div>
                                                        <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11.5px] leading-snug">
                                                            <p className="min-w-0">
                                                                <span className="text-[#718096]">Type: </span>
                                                                <span className="font-medium text-[#263445]">
                                                                    {TYPE_LABELS[app.application_type] ?? 'New Application'}
                                                                </span>
                                                            </p>
                                                            <p className="min-w-0">
                                                                <span className="text-[#718096]">Barangay: </span>
                                                                <span className="font-medium text-[#263445]">{brgy || '—'}</span>
                                                            </p>
                                                            <p className="col-span-2 min-w-0">
                                                                <span className="text-[#718096]">Submitted: </span>
                                                                <span className="font-medium text-[#263445]">
                                                                    {app.submitted_at
                                                                        ? formatDate(app.submitted_at, { month: 'short', day: 'numeric', year: 'numeric' })
                                                                        : '—'}
                                                                </span>
                                                            </p>
                                                        </div>
                                                        <div className="mt-3 flex items-center gap-2 border-t border-[#EDF1F5] pt-3">
                                                            <Link
                                                                to={`/staff/applications/${app.id}`}
                                                                className={`${PRIMARY_ACTION} min-w-0 flex-1`}
                                                            >
                                                                View
                                                            </Link>
                                                            {canAccept && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => accept(app)}
                                                                    disabled={accepting === app.id}
                                                                    className={`${SECONDARY_ACTION} min-w-0 flex-1`}
                                                                >
                                                                    {accepting === app.id ? 'Accepting…' : 'Accept'}
                                                                </button>
                                                            )}
                                                            {app.is_archived && canArchive && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => restore(app)}
                                                                    disabled={restoringId === app.id}
                                                                    className={`${WARN_ACTION} min-w-0 flex-1 gap-1.5`}
                                                                >
                                                                    <Icon path={ICONS.restore} className="h-3.5 w-3.5" />
                                                                    {restoringId === app.id ? 'Restoring…' : 'Restore'}
                                                                </button>
                                                            )}
                                                            {menuItems.length > 0 && (
                                                                <ActionMenu
                                                                    items={menuItems}
                                                                    label={`More actions for ${app.reference_no ?? 'application'}`}
                                                                />
                                                            )}
                                                        </div>
                                                    </li>
                                                );
                                            })}
                                        </ul>

                                        {/* Desktop table */}
                                        <div className="hidden overflow-x-auto md:block">
                                            <table className="w-full min-w-[1040px] border-collapse text-left">
                                                <thead>
                                                    <tr className="border-b border-[#EDF1F5] bg-[#F7F9FB]">
                                                        <th scope="col" className="px-4 py-2.5 text-[11.5px] font-semibold text-[#5E6E82]">Reference Number</th>
                                                        <th scope="col" className="px-4 py-2.5 text-[11.5px] font-semibold text-[#5E6E82]">Student</th>
                                                        <th scope="col" className="px-4 py-2.5 text-[11.5px] font-semibold text-[#5E6E82]">Application Type</th>
                                                        <th scope="col" className="px-4 py-2.5 text-[11.5px] font-semibold text-[#5E6E82]">Barangay</th>
                                                        <th scope="col" className="px-4 py-2.5 text-[11.5px] font-semibold text-[#5E6E82]">Status</th>
                                                        <th scope="col" className="px-4 py-2.5 text-[11.5px] font-semibold text-[#5E6E82]">Submitted Date</th>
                                                        <th scope="col" className="px-4 py-2.5 text-right text-[11.5px] font-semibold text-[#5E6E82]">Actions</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {paged.map((app) => {
                                                        const secondary = studentSecondary(app);
                                                        const brgy = barangayOf(app, applicants);
                                                        const canAccept = !app.is_archived && app.status === 'submitted' && canReview;
                                                        const menuItems = menuItemsFor(app);
                                                        return (
                                                            <tr
                                                                key={app.id}
                                                                className={`border-b border-[#EDF1F5] transition-colors last:border-0 hover:bg-[#F7F9FB] ${
                                                                    app.is_archived ? 'bg-[#FAFBFD]' : ''
                                                                }`}
                                                            >
                                                                <td className="whitespace-nowrap px-4 py-3 align-middle">
                                                                    <span className="font-mono text-[12px] text-[#52637A]">{app.reference_no ?? '—'}</span>
                                                                </td>
                                                                <td className="px-4 py-3 align-middle">
                                                                    <p className="min-w-[180px] text-[13px] font-semibold leading-snug text-[#10294F]">
                                                                        {studentName(app, applicants)}
                                                                    </p>
                                                                    {secondary && (
                                                                        <p className="mt-0.5 text-[11.5px] leading-snug text-[#718096]">{secondary}</p>
                                                                    )}
                                                                </td>
                                                                <td className="whitespace-nowrap px-4 py-3 align-middle text-[12.5px] text-[#52637A]">
                                                                    {TYPE_LABELS[app.application_type] ?? 'New Application'}
                                                                </td>
                                                                <td className="whitespace-nowrap px-4 py-3 align-middle text-[12.5px] text-[#52637A]">
                                                                    {brgy || '—'}
                                                                </td>
                                                                <td className="whitespace-nowrap px-4 py-3 align-middle">
                                                                    <StatusBadge archived={app.is_archived} status={app.status} />
                                                                </td>
                                                                <td className="whitespace-nowrap px-4 py-3 align-middle text-[12.5px] tabular-nums text-[#52637A]">
                                                                    {app.submitted_at
                                                                        ? formatDate(app.submitted_at, { month: 'short', day: 'numeric', year: 'numeric' })
                                                                        : '—'}
                                                                </td>
                                                                <td className="whitespace-nowrap px-4 py-3 align-middle">
                                                                    <div className="flex items-center justify-end gap-1.5">
                                                                        <Link
                                                                            to={`/staff/applications/${app.id}`}
                                                                            className={`${PRIMARY_ACTION} shrink-0`}
                                                                        >
                                                                            View
                                                                        </Link>
                                                                        {canAccept && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => accept(app)}
                                                                                disabled={accepting === app.id}
                                                                                className={`${SECONDARY_ACTION} shrink-0`}
                                                                            >
                                                                                {accepting === app.id ? 'Accepting…' : 'Accept'}
                                                                            </button>
                                                                        )}
                                                                        {app.is_archived && canArchive && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => restore(app)}
                                                                                disabled={restoringId === app.id}
                                                                                className={`${WARN_ACTION} shrink-0 gap-1.5`}
                                                                            >
                                                                                <Icon path={ICONS.restore} className="h-3.5 w-3.5" />
                                                                                {restoringId === app.id ? 'Restoring…' : 'Restore'}
                                                                            </button>
                                                                        )}
                                                                        {menuItems.length > 0 && (
                                                                            <ActionMenu
                                                                                items={menuItems}
                                                                                label={`More actions for ${app.reference_no ?? 'application'}`}
                                                                            />
                                                                        )}
                                                                    </div>
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>

                                        {/* Record counts + pagination */}
                                        <div className="flex flex-col gap-2 border-t border-[#EDF1F5] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                                            <p className="text-[11.5px] leading-relaxed text-[#718096]">
                                                Showing <span className="font-semibold text-[#263445]">{rangeStart}–{rangeEnd}</span> of{' '}
                                                <span className="font-semibold text-[#263445]">{filtered.length}</span>{' '}
                                                {filtered.length === 1 ? 'application' : 'applications'}
                                                <span className="text-[#9AA7B8]">
                                                    {' · '}
                                                    {applications.length} total {applications.length === 1 ? 'record' : 'records'}
                                                    {archivedCount > 0
                                                        ? ` · ${archivedCount} archived ${status === '__archived' ? 'shown' : 'hidden'}`
                                                        : ''}
                                                </span>
                                            </p>
                                            {totalPages > 1 && (
                                                <div className="flex items-center justify-end gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => setPage(Math.max(1, currentPage - 1))}
                                                        disabled={currentPage <= 1}
                                                        className="inline-flex h-8 items-center justify-center rounded-md border border-[#DDE3EC] bg-white px-3 text-[12px] font-semibold text-[#10294F] transition-colors hover:border-[#B9C8D9] hover:bg-[#F3F5F8] disabled:cursor-not-allowed disabled:opacity-50"
                                                    >
                                                        Previous
                                                    </button>
                                                    <span className="text-[11.5px] font-medium text-[#52637A]">
                                                        Page {currentPage} of {totalPages}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                                                        disabled={currentPage >= totalPages}
                                                        className="inline-flex h-8 items-center justify-center rounded-md border border-[#DDE3EC] bg-white px-3 text-[12px] font-semibold text-[#10294F] transition-colors hover:border-[#B9C8D9] hover:bg-[#F3F5F8] disabled:cursor-not-allowed disabled:opacity-50"
                                                    >
                                                        Next
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </>
                                )}
                            </div>
                        </>
                    )}
                </div>
            </div>

            <Modal
                open={Boolean(archiving)}
                onClose={closeArchive}
                title="Archive application?"
                subtitle={archiving?.reference_no ?? undefined}
                maxWidth="max-w-md"
            >
                <p className="text-sm leading-relaxed text-slate-600">
                    {archiving?.reference_no ?? 'This application'} will be hidden from the normal list and from the
                    student&apos;s active application. All data is kept and can be restored anytime.
                </p>
                <div className="mt-4">
                    <Field label="Reason for archiving" htmlFor="archive-reason" required>
                        <Textarea
                            id="archive-reason"
                            value={archiveReason}
                            onChange={(event) => setArchiveReason(event.target.value)}
                            placeholder="e.g. Duplicate application, withdrawn by student"
                            rows={3}
                        />
                    </Field>
                </div>
                <FormError>{archiveError}</FormError>
                <div className="mt-5 flex justify-end gap-2">
                    <SecondaryButton type="button" onClick={closeArchive} disabled={archiveBusy}>
                        Cancel
                    </SecondaryButton>
                    <PrimaryButton type="button" onClick={confirmArchive} busy={archiveBusy}>
                        {archiveBusy ? 'Archiving…' : 'Archive application'}
                    </PrimaryButton>
                </div>
            </Modal>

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
