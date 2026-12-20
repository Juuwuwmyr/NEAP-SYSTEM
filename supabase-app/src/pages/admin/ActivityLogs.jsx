import { useEffect, useMemo, useState } from 'react';
import AdminLayout from '@/layouts/AdminLayout';
import { fetchActivityLogs } from '@/lib/data';
import { formatDateTime, humanize, plainDescription } from '@/lib/format';
import { downloadXlsx } from '@/lib/xlsx';
import { useRouteSearch } from '@/lib/useRouteSearch';
import { Icon, ICONS } from '@/components/icons';
import { RecordCard } from '@/components/RecordCard';
import { EmptyState } from '@/components/ui';
import Modal from '@/components/Modal';
import PageSkeleton from '@/components/PageSkeleton';
import Pagination from '@/components/Pagination';
import { FormError } from '@/components/Form';

const PAGE_SIZE = 15;

const CATEGORIES = [
    'application', 'document', 'auth', 'profile', 'admin', 'announcement', 'settings', 'service', 'release', 'messaging',
];

const CATEGORY_STYLE = {
    application: 'bg-blue-50 text-blue-700',
    document: 'bg-indigo-50 text-indigo-700',
    auth: 'bg-slate-100 text-slate-600',
    profile: 'bg-teal-50 text-teal-700',
    admin: 'bg-red-50 text-red-700',
    announcement: 'bg-amber-50 text-amber-700',
    settings: 'bg-purple-50 text-purple-700',
    service: 'bg-emerald-50 text-emerald-700',
    release: 'bg-green-50 text-green-700',
    messaging: 'bg-cyan-50 text-cyan-700',
};

// Internal event names and stored values are never shown verbatim — every
// technical token is mapped to plain office language before rendering.
const ACTION_LABELS = {
    retention_policy_updated: 'Retention policy updated',
    config_updated: 'Configuration updated',
    capability_updated: 'Staff permissions updated',
};

const PROPERTY_LABELS = {
    data_category: 'Data category',
    retention_months: 'Retention period (months)',
    anchor: 'Retention counts from',
    action: 'Planned action',
    active: 'Marked active',
    no_purge_job: 'Automatic deletion scheduled',
    legal_basis_note: 'Legal basis note',
    reason: 'Reason',
    role: 'Role',
    status: 'Status',
    from_status: 'Previous status',
    to_status: 'New status',
    period: 'Program period',
    amount: 'Amount',
    document_type: 'Document',
    capability: 'Permission',
    capabilities: 'Permissions',
    email: 'Email',
    full_name: 'Full name',
    reference_no: 'Reference number',
};

const VALUE_LABELS = {
    delete_rows: 'Delete old records',
    purge_files: 'Delete old files',
    anonymize_fields: 'Hide personal details',
    none: 'No action',
    activity_logs: 'Activity logs',
    created_at: 'Date created',
    updated_at: 'Date last updated',
    final_decision: 'Date of final decision',
    final_application_decision: 'Date of final decision',
    device_information: 'Device information',
    ip_address: 'IP address',
    documents: 'Scholarship documents',
    document_versions: 'Document version history',
    verification_metadata: 'Verification records',
    capture_sessions: 'Capture session records',
    screening_assessments: 'Automated screening results',
    notifications: 'Notifications',
    application_records: 'Application records',
    settings: 'Settings',
    release: 'Release',
    beneficiary: 'Beneficiary',
    assessment: 'Assessment',
    training: 'Training',
    clearance: 'Clearance',
    student: 'Student',
    staff: 'Staff',
    admin: 'Administrator',
};

const ROLE_LABELS = {
    student: 'Student',
    staff: 'Staff',
    admin: 'Administrator',
};

function roleLabel(role) {
    if (!role) return 'Automated';
    return ROLE_LABELS[String(role).toLowerCase()] ?? sentenceCase(String(role).replace(/_/g, ' '));
}

function sentenceCase(text) {
    const clean = String(text ?? '').trim();
    if (!clean) return '—';
    return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function humanToken(value) {
    const text = String(value ?? '').trim();
    if (!text) return '—';
    if (VALUE_LABELS[text]) return VALUE_LABELS[text];
    const part = text.includes('.') ? text.split('.').pop() : text;
    if (ACTION_LABELS[part]) return ACTION_LABELS[part];
    return sentenceCase(part.replace(/_/g, ' '));
}

function humanAction(action) {
    const text = String(action ?? '').trim();
    if (!text) return 'Activity recorded';
    const part = text.includes('.') ? text.split('.').pop() : text;
    if (ACTION_LABELS[part]) return ACTION_LABELS[part];
    return sentenceCase(part.replace(/_/g, ' '));
}

function humanValue(key, value) {
    if (key === 'no_purge_job') return value ? 'No' : 'Yes';
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (Array.isArray(value)) {
        if (!value.length) return '—';
        return value.map((item) => humanValue('', item)).join(', ');
    }
    if (typeof value === 'object') {
        const entries = Object.entries(value);
        if (!entries.length) return '—';
        return entries.map(([childKey, childValue]) => `${humanLabel(childKey)}: ${humanValue(childKey, childValue)}`).join(' · ');
    }
    if (typeof value === 'string') return humanToken(value);
    return String(value);
}

function humanLabel(key) {
    return PROPERTY_LABELS[key] ?? sentenceCase(String(key ?? '').replace(/_/g, ' '));
}

function detailRows(entry) {
    const rows = [
        ['Activity', humanAction(entry.action)],
        ['Category', sentenceCase(String(entry.category ?? 'other').replace(/_/g, ' '))],
    ];
    const props = entry.properties && typeof entry.properties === 'object' ? entry.properties : null;
    if (props) {
        Object.entries(props).forEach(([key, value]) => {
            const label = humanLabel(key);
            if (rows.some(([existing]) => existing === label)) return;
            rows.push([label, humanValue(key, value)]);
        });
    }
    return rows;
}

function EntryDetails({ entry, className = '' }) {
    const rows = detailRows(entry);
    return (
        <dl className={`grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs sm:grid-cols-2 ${className}`}>
            {rows.map(([label, value]) => (
                <div key={label} className="min-w-0">
                    <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</dt>
                    <dd className="mt-0.5 break-words font-semibold text-slate-700">{value}</dd>
                </div>
            ))}
        </dl>
    );
}

export default function AdminActivityLogs() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [logs, setLogs] = useState([]);
    const [search, setSearch] = useState('');
    useRouteSearch((term) => setSearch(term));
    const [category, setCategory] = useState('');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [selectedId, setSelectedId] = useState(null);
    const [page, setPage] = useState(1);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const rows = await fetchActivityLogs({ limit: 500 });
                if (active) setLogs(rows);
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

    const filtered = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return logs.filter((entry) => {
            if (category && (entry.category ?? '') !== category) return false;
            if (!needle) return true;
            return (
                (entry.description ?? '').toLowerCase().includes(needle) ||
                (entry.user_name ?? '').toLowerCase().includes(needle) ||
                (entry.action ?? '').toLowerCase().includes(needle) ||
                (entry.user_role ?? '').toLowerCase().includes(needle)
            );
        });
    }, [logs, search, category]);

    useEffect(() => {
        setPage(1);
        setSelectedId(null);
    }, [search, category]);

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const paged = useMemo(
        () => filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
        [filtered, currentPage]
    );

    const todayCount = useMemo(() => {
        const today = new Date().toDateString();
        return logs.filter((entry) => new Date(entry.created_at).toDateString() === today).length;
    }, [logs]);

    const categoryCount = useMemo(() => new Set(logs.map((entry) => entry.category)).size, [logs]);
    const selectedEntry = useMemo(() => logs.find((entry) => String(entry.id) === String(selectedId)) ?? null, [logs, selectedId]);

    function exportExcel() {
        const rows = filtered.map((entry) => [
            formatDateTime(entry.created_at),
            entry.user_name ?? 'System',
            roleLabel(entry.user_role),
            humanize(entry.category ?? 'other'),
            humanAction(entry.action),
            plainDescription(entry.description),
            detailRows(entry).map(([label, value]) => `${label}: ${value}`).join('; '),
        ]);
        downloadXlsx(`neap-activity-${new Date().toISOString().slice(0, 10)}.xlsx`, {
            sheetName: 'Activity Logs',
            freezeRows: 1,
            rows: [
                { cells: ['Timestamp', 'User', 'Role', 'Category', 'Activity', 'Description', 'Details'], style: 'header' },
                ...rows,
            ],
        });
    }

    if (loading) {
        return (
            <AdminLayout title="Activity Logs" subtitle="Append-only audit trail of every action.">
                <PageSkeleton rows={5} />
            </AdminLayout>
        );
    }

    return (
        <AdminLayout
            title="Activity Logs"
            subtitle="Append-only audit trail — every meaningful action across the portal is recorded and cannot be edited."
        >
            <div className="panel-table-page w-full space-y-4">
                <FormError>{error}</FormError>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap gap-2">
                        <span className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 shadow-sm">{logs.length} entries loaded</span>
                        <span className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 shadow-sm">{todayCount} today</span>
                        <span className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 shadow-sm">{categoryCount} categories</span>
                    </div>
                    <button
                        type="button"
                        onClick={exportExcel}
                        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-50"
                    >
                        <Icon path={ICONS.download} className="h-4 w-4" /> Export Excel
                    </button>
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                    <div className="flex items-center gap-2">
                        <div className="relative min-w-0 flex-1">
                            <Icon path={ICONS.search} className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Search description, user, action…"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-700 focus:border-[#0E254B] focus:outline-none focus:ring-2 focus:ring-[#0E254B]/20"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={() => setFiltersOpen((open) => !open)}
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                                category || filtersOpen
                                    ? 'border-[#0E254B] bg-[#0E254B] text-white'
                                    : 'border-slate-200 text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                            }`}
                        >
                            <Icon path={ICONS.filter} className="h-4 w-4" /> Categories
                        </button>
                    </div>

                    {filtersOpen && (
                        <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                            <button
                                type="button"
                                onClick={() => setCategory('')}
                                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                                    !category ? 'bg-[#0E254B] text-white' : 'border border-slate-200 bg-white text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                                }`}
                            >
                                All
                            </button>
                            {CATEGORIES.map((item) => (
                                <button
                                    key={item}
                                    type="button"
                                    onClick={() => setCategory(item)}
                                    className={`rounded-full px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                                        category === item ? 'bg-[#0E254B] text-white' : 'border border-slate-200 bg-white text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                                    }`}
                                >
                                    {item}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {filtered.length === 0 ? (
                    <EmptyState title="No log entries match" message="Try a different search or category filter." icon={<Icon path={ICONS.chart} className="h-5 w-5" />} />
                ) : (
                    <>
                        <div className="space-y-3 md:hidden">
                            {paged.map((entry) => (
                                <RecordCard
                                    key={entry.id}
                                    code={humanize(entry.category)}
                                    codeIcon="document"
                                    status={roleLabel(entry.user_role)}
                                    statusClass="bg-slate-100 text-slate-600"
                                    title={plainDescription(entry.description) || humanAction(entry.action)}
                                    subtitle={formatDateTime(entry.created_at)}
                                    meta={[
                                        { icon: 'user', text: entry.user_name ?? 'System' },
                                        { icon: 'tag', text: humanAction(entry.action) },
                                    ]}
                                    actions={(
                                        <button
                                            type="button"
                                            onClick={() => setSelectedId(entry.id)}
                                            className="inline-flex flex-1 items-center justify-center rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                        >
                                            View details
                                        </button>
                                    )}
                                />
                            ))}
                        </div>

                        <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
                            <div className="overflow-x-auto">
                                <table className="data-table w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 bg-slate-50">
                                            {['Timestamp', 'User', 'Category', 'Action', 'Description', ''].map((heading, index) => (
                                                <th key={index} className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">{heading}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {paged.map((entry) => (
                                            <tr key={entry.id} className="align-top transition-colors hover:bg-slate-50">
                                                <td data-label="Timestamp" className="whitespace-nowrap px-5 py-3 text-xs text-slate-500">{formatDateTime(entry.created_at)}</td>
                                                <td data-label="User" className="px-5 py-3">
                                                    <p className="font-semibold text-slate-700">{entry.user_name ?? 'System'}</p>
                                                    <p className="text-[11px] text-slate-400">{roleLabel(entry.user_role)}</p>
                                                </td>
                                                <td data-label="Category" className="px-5 py-3">
                                                    <span className={`inline-flex rounded-full px-2.5 py-1 text-[10.5px] font-bold capitalize ${CATEGORY_STYLE[entry.category] ?? 'bg-slate-100 text-slate-600'}`}>
                                                        {humanize(entry.category ?? 'other')}
                                                    </span>
                                                </td>
                                                <td data-label="Action" className="px-5 py-3 text-xs font-semibold text-slate-600">{humanAction(entry.action)}</td>
                                                <td data-label="Description" className="max-w-md px-5 py-3 text-xs leading-relaxed text-slate-600">{plainDescription(entry.description) || humanAction(entry.action)}</td>
                                                <td data-label="Details" className="px-5 py-3 text-right">
                                                    {(entry.properties || entry.action || entry.category) && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setSelectedId(entry.id)}
                                                            className="text-xs font-semibold text-slate-400 hover:text-[#0E254B]"
                                                        >
                                                            Details
                                                        </button>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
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
                                noun="log entry"
                                nounPlural="log entries"
                                extra={`${logs.length} loaded · ${todayCount} today`}
                            />
                        </div>
                    </>
                )}

                <Modal
                    open={Boolean(selectedEntry)}
                    onClose={() => setSelectedId(null)}
                    title="Activity details"
                    subtitle={selectedEntry ? plainDescription(selectedEntry.description) || humanAction(selectedEntry.action) : ''}
                    maxWidth="max-w-3xl"
                >
                    {selectedEntry && (
                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                            <div>
                                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Event details</p>
                                <EntryDetails entry={selectedEntry} />
                            </div>
                            <div>
                                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">Context</p>
                                <dl className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
                                    <div className="flex items-start justify-between gap-4 px-3 py-2">
                                        <dt className="pt-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">Recorded by</dt>
                                        <dd className="text-right text-xs text-slate-700">{selectedEntry.user_name ?? 'System'} · {roleLabel(selectedEntry.user_role)}</dd>
                                    </div>
                                    <div className="flex items-start justify-between gap-4 px-3 py-2">
                                        <dt className="pt-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">Recorded</dt>
                                        <dd className="text-right text-xs text-slate-700">{formatDateTime(selectedEntry.created_at)}</dd>
                                    </div>
                                    <div className="flex items-start justify-between gap-4 px-3 py-2">
                                        <dt className="pt-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">Network address</dt>
                                        <dd className="text-right text-xs text-slate-700">{selectedEntry.ip_address ?? '—'}</dd>
                                    </div>
                                    <div className="px-3 py-2">
                                        <dt className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Device / browser</dt>
                                        <dd className="break-words text-xs leading-relaxed text-slate-600">{selectedEntry.user_agent ?? '—'}</dd>
                                    </div>
                                </dl>
                            </div>
                        </div>
                    )}
                </Modal>

                <p className="text-center text-[11px] text-slate-400">
                    Showing the latest {logs.length} entries. Activity logs are append-only — they cannot be archived, edited or deleted.
                </p>
            </div>
        </AdminLayout>
    );
}
