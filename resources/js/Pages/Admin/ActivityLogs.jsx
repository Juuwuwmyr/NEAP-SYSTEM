import { useState } from 'react';
import { Head, Link, router } from '@inertiajs/react';
import AdminLayout from '@/Layouts/AdminLayout';
import Modal from '@/Components/Modal';
import { RecordCard } from '@/Components/RecordCard';
import FilterPanel from '@/Components/FilterPanel';
import StatCard from '@/Components/StatCard';
import { STAT_ICONS } from '@/Components/statIcons';

const CATEGORY_STYLES = {
    auth:          'bg-slate-100 text-slate-600',
    application:   'bg-blue-100 text-blue-700',
    documents:     'bg-amber-100 text-amber-700',
    service:       'bg-emerald-100 text-emerald-700',
    releases:      'bg-cyan-100 text-cyan-700',
    accounts:      'bg-violet-100 text-violet-700',
    announcements: 'bg-orange-100 text-orange-700',
    settings:      'bg-indigo-100 text-indigo-700',
    messaging:     'bg-cyan-100 text-cyan-700',
};

const ROLE_STYLES = {
    student: 'bg-indigo-100 text-indigo-700',
    staff:   'bg-teal-100 text-teal-700',
    admin:   'bg-violet-100 text-violet-700',
};

const inputClass = 'w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0E254B]/20 focus:border-[#0E254B] transition-colors';
const labelClass = 'block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1';

function formatDate(value) {
    if (!value) return '—';
    return new Date(value).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatTime(value) {
    if (!value) return '';
    return new Date(value).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
}

const ROLE_LABELS = {
    student: 'Student',
    staff: 'Staff',
    admin: 'Administrator',
};

function roleLabel(role) {
    return ROLE_LABELS[role] ?? (role ? sentenceCase(String(role).replace(/_/g, ' ')) : 'Automated');
}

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

function actionLabel(action) {
    const text = String(action ?? '').trim();
    if (!text) return 'Activity recorded';
    const part = text.includes('.') ? text.split('.').pop() : text;
    if (ACTION_LABELS[part]) return ACTION_LABELS[part];
    return sentenceCase(part.replace(/_/g, ' '));
}

function humanLabel(key) {
    return PROPERTY_LABELS[key] ?? sentenceCase(String(key ?? '').replace(/_/g, ' '));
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

function plainDescription(value) {
    const tokens = {
        document_versions: 'document version history',
        verification_metadata: 'verification records',
        capture_sessions: 'capture session records',
        screening_assessments: 'automated screening results',
        application_records: 'application records',
        activity_logs: 'activity logs',
        notifications: 'notifications',
        documents: 'scholarship documents',
        settings: 'settings',
    };
    let out = String(value ?? '');
    Object.keys(tokens).forEach((token) => {
        out = out.split(token).join(tokens[token]);
    });
    return out;
}

function detailRows(log) {
    const rows = [
        ['Activity', actionLabel(log.action)],
        ['Category', sentenceCase(String(log.category ?? 'other').replace(/_/g, ' '))],
    ];
    const props = log.properties && typeof log.properties === 'object' ? log.properties : null;
    if (props) {
        Object.entries(props).forEach(([key, value]) => {
            const label = humanLabel(key);
            if (rows.some(([existing]) => existing === label)) return;
            rows.push([label, humanValue(key, value)]);
        });
    }
    return rows;
}

function Pagination({ links }) {
    if (!links || links.length <= 3) return null;

    return (
        <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
            {links.map((link, i) => {
                const label = link.label.replace('&laquo;', '«').replace('&raquo;', '»');
                if (!link.url) {
                    return (
                        <span key={i} className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 bg-white border border-slate-200">
                            {label}
                        </span>
                    );
                }
                return (
                    <Link
                        key={i}
                        href={link.url}
                        preserveScroll
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            link.active ? 'bg-[#0E254B] border-[#0E254B] text-white' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                    >
                        {label}
                    </Link>
                );
            })}
        </div>
    );
}

function PropertyList({ entries }) {
    return (
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-3">
            {entries.map(([label, value]) => (
                <div key={label} className="min-w-0">
                    <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</dt>
                    <dd className="mt-0.5 text-xs font-semibold text-slate-700 break-words">{value}</dd>
                </div>
            ))}
        </dl>
    );
}

function LogDetails({ log }) {
    return (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 w-full text-left">
            <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">Event details</p>
                <PropertyList entries={detailRows(log)} />
            </div>
            <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">Context</p>
                <dl className="overflow-hidden rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                    <div className="flex items-start justify-between gap-4 px-3 py-2">
                        <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400 pt-0.5">Recorded by</dt>
                        <dd className="text-xs text-slate-700 text-right">
                            {log.user_name ?? 'System'} · {roleLabel(log.user_role)}
                        </dd>
                    </div>
                    <div className="flex items-start justify-between gap-4 px-3 py-2">
                        <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400 pt-0.5">Recorded</dt>
                        <dd className="text-xs text-slate-700 text-right">
                            {formatDate(log.created_at)} · {formatTime(log.created_at)}
                        </dd>
                    </div>
                    <div className="px-3 py-2">
                        <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Device / browser</dt>
                        <dd className="text-xs text-slate-600 break-words leading-relaxed">{log.user_agent ?? '—'}</dd>
                    </div>
                </dl>
            </div>
        </div>
    );
}

export default function ActivityLogs({ logs, filters = {}, categories = {}, counts = {} }) {
    const [search, setSearch] = useState(filters.search ?? '');
    const [category, setCategory] = useState(filters.category ?? '');
    const [role, setRole] = useState(filters.role ?? '');
    const [from, setFrom] = useState(filters.from ?? '');
    const [to, setTo] = useState(filters.to ?? '');
    const [selectedLogId, setSelectedLogId] = useState(null);

    const items = logs?.data ?? [];
    const meta = logs?.meta ?? logs ?? {};
    const selectedLog = items.find((log) => String(log.id) === String(selectedLogId)) ?? null;
    const hasFilters = search || category || role || from || to;

    function applyFilters(event) {
        event.preventDefault();
        setSelectedLogId(null);
        const params = { search, category, role, from, to };
        Object.keys(params).forEach((key) => {
            if (!params[key]) delete params[key];
        });
        router.get(route('admin.activity-logs'), params, { preserveState: true, replace: true });
    }

    function clearFilters() {
        setSelectedLogId(null);
        setSearch('');
        setCategory('');
        setRole('');
        setFrom('');
        setTo('');
        router.get(route('admin.activity-logs'), {}, { preserveState: true, replace: true });
    }

    return (
        <>
            <Head title="Activity Log – E-NEAP" />
            <AdminLayout
                title="Activity & Audit Logs"
                subtitle="Chronological record of sign-ins, submissions, evaluations, releases and account changes across E-NEAP."
                active="activity"
            >
                <section className="stat-strip grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    <StatCard label="Total Events" icon={STAT_ICONS.clipboard} value={counts.total ?? 0} hint="All recorded activity" />
                    <StatCard label="Today" icon={STAT_ICONS.calendar} value={counts.today ?? 0} hint="Events since midnight" tone="amber" />
                    <StatCard label="Last 7 Days" icon={STAT_ICONS.doc} value={counts.week ?? 0} hint="Rolling week" tone="red" />
                    <StatCard label="Active Users" icon={STAT_ICONS.users} value={counts.actors ?? 0} hint="Acted in the last 30 days" tone="emerald" />
                </section>

                <FilterPanel
                    search={
                        <div className="relative">
                            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                            </svg>
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        applyFilters(e);
                                    }
                                }}
                                placeholder="User, description, action or IP…"
                                className={`${inputClass} pl-9`}
                            />
                        </div>
                    }
                    activeCount={[filters.search, filters.category, filters.role, filters.from, filters.to].filter(Boolean).length}
                    onClear={hasFilters ? clearFilters : null}
                    label="Toggle activity filters"
                >
                    <form onSubmit={applyFilters} className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                            <div>
                                <label className={labelClass}>Category</label>
                                <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
                                    <option value="">All categories</option>
                                    {Object.entries(categories).map(([value, label]) => (
                                        <option key={value} value={value}>{label}</option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className={labelClass}>Role</label>
                                <select value={role} onChange={(e) => setRole(e.target.value)} className={inputClass}>
                                    <option value="">All roles</option>
                                    <option value="student">Student</option>
                                    <option value="staff">Staff</option>
                                    <option value="admin">Admin</option>
                                </select>
                            </div>

                            <div className="grid grid-cols-2 gap-2 sm:col-span-2">
                                <div>
                                    <label className={labelClass}>From</label>
                                    <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputClass} />
                                </div>
                                <div>
                                    <label className={labelClass}>To</label>
                                    <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputClass} />
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <button type="submit" className="px-5 py-2 rounded-xl bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#1a3a6b] transition-colors">
                                Apply Filters
                            </button>
                            <span className="text-xs text-slate-400 ml-auto hidden sm:block">Newest activity first · {meta.total ?? 0} record{meta.total === 1 ? '' : 's'}</span>
                        </div>
                    </form>
                </FilterPanel>

                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="space-y-3 p-3 md:hidden">
                        {items.length === 0 ? (
                            <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-400">
                                No activity matches these filters.
                            </p>
                        ) : items.map((log) => {
                            return (
                                <RecordCard
                                    key={log.id}
                                    code={`LOG-${String(log.id).padStart(4, '0')}`}
                                    codeIcon="shield"
                                    status={categories[log.category] ?? sentenceCase(String(log.category ?? 'other').replace(/_/g, ' '))}
                                    statusClass={CATEGORY_STYLES[log.category] ?? 'bg-slate-100 text-slate-600'}
                                    title={plainDescription(log.description) || actionLabel(log.action)}
                                    subtitle={`${log.user_name ?? 'System'} · ${roleLabel(log.user_role)}`}
                                    meta={[
                                        { icon: 'calendar', text: `${formatDate(log.created_at)} · ${formatTime(log.created_at)}` },
                                        { icon: 'pin', text: log.ip_address ?? 'IP unavailable' },
                                    ]}
                                    actions={(
                                        <button
                                            type="button"
                                            onClick={() => setSelectedLogId(log.id)}
                                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#0E254B] bg-[#0E254B]/[0.06] hover:bg-[#0E254B]/10 transition-colors"
                                        >
                                            View details
                                        </button>
                                    )}
                                />
                            );
                        })}
                    </div>

                    <div className="hidden overflow-x-auto md:block">
                        <table className="data-table w-full text-sm">
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200">
                                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">Time</th>
                                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">User</th>
                                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Category</th>
                                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Activity</th>
                                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Source</th>
                                    <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Details</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {items.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="px-5 py-12 text-center text-slate-400 text-sm">
                                            No activity matches these filters.
                                        </td>
                                    </tr>
                                ) : items.map((log) => {
                                    return (
                                        <tr key={log.id} className="hover:bg-slate-50 transition-colors align-top">
                                                <td className="px-4 py-3 whitespace-nowrap" data-label="Time">
                                                    <p className="font-semibold text-slate-700">{formatDate(log.created_at)}</p>
                                                    <p className="text-xs text-slate-400">{formatTime(log.created_at)}</p>
                                                </td>
                                                <td className="px-4 py-3" data-label="User">
                                                    <p className="font-semibold text-slate-800">{log.user_name ?? 'System'}</p>
                                                    {log.user_role ? (
                                                        <span className={`inline-flex mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${ROLE_STYLES[log.user_role] ?? 'bg-slate-100 text-slate-600'}`}>
                                                            {roleLabel(log.user_role)}
                                                        </span>
                                                    ) : (
                                                        <p className="text-xs text-slate-400">Automated</p>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3" data-label="Category">
                                                    <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${CATEGORY_STYLES[log.category] ?? 'bg-slate-100 text-slate-600'}`}>
                                                        {categories[log.category] ?? sentenceCase(String(log.category ?? 'other').replace(/_/g, ' '))}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3" data-label="Activity">
                                                    <p className="text-slate-700 leading-snug">{plainDescription(log.description) || actionLabel(log.action)}</p>
                                                    <p className="text-[11px] text-slate-400 mt-0.5">{actionLabel(log.action)}</p>
                                                </td>
                                                <td className="px-4 py-3 text-xs text-slate-500" data-label="Source">
                                                    {log.ip_address ?? '—'}
                                                </td>
                                                <td className="px-4 py-3 text-right" data-label="Details">
                                                    <button
                                                        type="button"
                                                        onClick={() => setSelectedLogId(log.id)}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-500 hover:text-[#0E254B] hover:bg-slate-100 transition-colors"
                                                    >
                                                        Details
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })}
                            </tbody>
                        </table>
                    </div>

                    {meta.total > 0 && (
                        <div className="px-4 py-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
                            <p className="text-xs text-slate-400">
                                Showing {meta.from ?? '—'}–{meta.to ?? '—'} of {meta.total} event{meta.total === 1 ? '' : 's'}
                            </p>
                            <Pagination links={logs?.links} />
                        </div>
                    )}
                </div>

                <Modal
                    open={Boolean(selectedLog)}
                    onClose={() => setSelectedLogId(null)}
                    title="Activity details"
                    subtitle={selectedLog ? plainDescription(selectedLog.description) || actionLabel(selectedLog.action) : ''}
                    maxWidth="max-w-3xl"
                >
                    {selectedLog && <LogDetails log={selectedLog} />}
                </Modal>

                <p className="text-[11px] text-slate-400 leading-relaxed">
                    Audit entries are append-only records of actions performed inside E-NEAP, including the actor, role, affected record, IP address and browser. Deleted accounts keep their history through the stored name snapshot. Activity logs cannot be archived, edited or deleted.
                </p>
            </AdminLayout>
        </>
    );
}
