import { useState } from 'react';
import { Head, router } from '@inertiajs/react';
import StaffLayout from '@/Layouts/StaffLayout';
import { RecordCard } from '@/Components/RecordCard';
import FilterPanel from '@/Components/FilterPanel';
import { SEMESTERS, SCHOOL_YEARS } from '@/constants/scholarship';

const STATUS_STYLES = {
    draft:        'bg-slate-100 text-slate-600',
    submitted:    'bg-blue-100 text-blue-700',
    under_review: 'bg-amber-100 text-amber-700',
    approved:     'bg-green-100 text-green-700',
    rejected:     'bg-red-100 text-red-700',
    incomplete:   'bg-orange-100 text-orange-700',
    scheduled:    'bg-slate-100 text-slate-600',
    released:     'bg-blue-100 text-blue-700',
    claimed:      'bg-emerald-100 text-emerald-700',
    cancelled:    'bg-red-100 text-red-700',
};

const STATUS_LABELS = {
    draft: 'Draft', submitted: 'Submitted', under_review: 'Under Review',
    approved: 'Approved', rejected: 'Rejected', incomplete: 'Incomplete',
    scheduled: 'Scheduled', released: 'Released', claimed: 'Claimed', cancelled: 'Cancelled',
};

function StatusBadge({ status }) {
    if (!status) return '—';
    return (
        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${STATUS_STYLES[status] ?? 'bg-slate-100 text-slate-600'}`}>
            {STATUS_LABELS[status] ?? status}
        </span>
    );
}

const STATUS_KEYS = new Set(['status', 'latest_status']);
const AMOUNT_KEYS = new Set(['amount', 'released_total']);

function Cell({ column, value }) {
    if (STATUS_KEYS.has(column)) return <StatusBadge status={value} />;
    if (AMOUNT_KEYS.has(column)) {
        if (value === null || value === undefined || value === '') return '—';
        return <span className="font-semibold text-slate-700">₱{value}</span>;
    }
    return value || '—';
}

function metaIcon(column) {
    if (/amount|total|released_total|peso/i.test(column)) return 'money';
    if (/school_year|semester|date|submitted|released|approved|created/i.test(column)) return 'calendar';
    if (/barangay|municipality|address|location/i.test(column)) return 'pin';
    if (/school|course|year_level/i.test(column)) return 'book';
    if (/contact|phone|email/i.test(column)) return 'user';
    return 'document';
}

function metaText(column, value) {
    if (value === null || value === undefined || value === '') return '—';
    if (STATUS_KEYS.has(column)) return STATUS_LABELS[value] ?? value;
    if (AMOUNT_KEYS.has(column)) return `₱${value}`;
    return String(value);
}

export default function ReportsIndex({ type = 'applicants', reports = {}, columns = {}, rows = [], summary = {}, filters = {} }) {
    const [search, setSearch] = useState(filters.search ?? '');

    const isBeneficiaries = type === 'beneficiaries';

    function navigate(overrides = {}) {
        const params = {
            type: overrides.type ?? type,
            school_year: overrides.school_year ?? filters.school_year ?? '',
            semester: overrides.semester ?? filters.semester ?? '',
            status: overrides.status ?? filters.status ?? '',
            search: overrides.search ?? search,
        };
        Object.keys(params).forEach((key) => {
            if (!params[key]) delete params[key];
        });
        router.get(route('staff.reports.index'), params, { preserveState: true, replace: true });
    }

    function clearFilters() {
        setSearch('');
        router.get(route('staff.reports.index'), { type }, { preserveState: true, replace: true });
    }

    const exportParams = {
        type,
        ...(filters.school_year ? { school_year: filters.school_year } : {}),
        ...(filters.semester ? { semester: filters.semester } : {}),
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.search ? { search: filters.search } : {}),
    };

    const columnEntries = Object.entries(columns);

    return (
        <>
            <Head title="Reports – E-NEAP Staff" />
            <StaffLayout
                title="Reports Generation"
                subtitle="Generate applicant, beneficiary, renewal and release reports, and export them to CSV."
                active="reports"
                headerExtra={
                    <a
                        href={route('staff.reports.export', exportParams)}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C92A2A] text-white text-sm font-semibold hover:bg-[#a82323] transition-colors"
                    >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                        </svg>
                        Export CSV
                    </a>
                }
            >
                {/* Report type tabs */}
                <div className="flex flex-wrap gap-2">
                    {Object.entries(reports).map(([key, label]) => (
                        <button
                            key={key}
                            onClick={() => navigate({ type: key, status: '', search: '', school_year: '', semester: '' })}
                            className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
                                type === key
                                    ? 'bg-[#0E254B] text-white shadow-sm'
                                    : 'bg-white border border-slate-200 text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                            }`}
                        >
                            {label}
                        </button>
                    ))}
                </div>

                <div className="stat-strip grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm px-5 py-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Records</p>
                        <p className="text-2xl font-extrabold mt-1 text-[#0E254B]">{summary.count ?? rows.length}</p>
                    </div>
                    {summary.amount !== undefined && (
                        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm px-5 py-4">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Released Amount</p>
                            <p className="text-2xl font-extrabold mt-1 text-emerald-600">₱{summary.amount}</p>
                        </div>
                    )}
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm px-5 py-4 col-span-2 sm:col-span-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Report</p>
                        <p className="text-sm font-bold mt-2 text-slate-700 truncate">{reports[type]}</p>
                        <p className="text-xs text-slate-400 mt-0.5">Generated {new Date().toLocaleDateString('en-PH')}</p>
                    </div>
                </div>

                {/* Filters: search always visible, extra filters behind the toggle */}
                {!isBeneficiaries && (
                    <FilterPanel
                        activeCount={[filters.school_year, filters.semester, filters.status, filters.search].filter(Boolean).length}
                        onClear={clearFilters}
                        label="Toggle report filters"
                        search={
                            <div className="relative">
                                <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                                </svg>
                                <input
                                    type="text"
                                    placeholder="Search name, email, reference no…"
                                    value={search}
                                    onChange={(e) => {
                                        setSearch(e.target.value);
                                        navigate({ search: e.target.value });
                                    }}
                                    className="w-full pl-9 pr-4 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                                />
                            </div>
                        }
                    >
                        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                            <select
                                value={filters.school_year ?? ''}
                                onChange={(e) => navigate({ school_year: e.target.value })}
                                className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                            >
                                <option value="">All school years</option>
                                {SCHOOL_YEARS.map((sy) => <option key={sy} value={sy}>{sy}</option>)}
                            </select>
                            <select
                                value={filters.semester ?? ''}
                                onChange={(e) => navigate({ semester: e.target.value })}
                                className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                            >
                                <option value="">All semesters</option>
                                {SEMESTERS.map((s) => <option key={s} value={s}>{s}</option>)}
                            </select>

                            {type === 'applicants' && (
                                <div className="flex flex-wrap gap-2">
                                    {[{ value: '', label: 'All' }, ...['submitted', 'under_review', 'approved', 'rejected', 'incomplete', 'draft'].map((s) => ({ value: s, label: STATUS_LABELS[s] }))].map(({ value, label }) => (
                                        <button
                                            key={value || 'all'}
                                            type="button"
                                            onClick={() => navigate({ status: value })}
                                            className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                                                (filters.status ?? '') === value
                                                    ? 'bg-[#0E254B] text-white'
                                                    : 'bg-white border border-slate-200 text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                                            }`}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            )}

                            {(type === 'releases' || type === 'renewals') && (
                                <div className="flex flex-wrap gap-2">
                                    {(type === 'releases'
                                        ? [{ value: '', label: 'All' }, ...['scheduled', 'released', 'claimed', 'cancelled'].map((s) => ({ value: s, label: STATUS_LABELS[s] }))]
                                        : [{ value: '', label: 'All' }, ...['submitted', 'under_review', 'approved', 'rejected'].map((s) => ({ value: s, label: STATUS_LABELS[s] }))]
                                    ).map(({ value, label }) => (
                                        <button
                                            key={value || 'all'}
                                            type="button"
                                            onClick={() => navigate({ status: value })}
                                            className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                                                (filters.status ?? '') === value
                                                    ? 'bg-[#0E254B] text-white'
                                                    : 'bg-white border border-slate-200 text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                                            }`}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </FilterPanel>
                )}

                {/* Report table */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="space-y-3 p-3 md:hidden">
                        {rows.length === 0 ? (
                            <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-400">
                                No records match this report.
                            </p>
                        ) : rows.map((row, index) => {
                            const keys = columnEntries.map(([key]) => key);
                            const codeKey = keys.find((key) => /reference|code/i.test(key));
                            const statusKey = keys.find((key) => STATUS_KEYS.has(key));
                            const titleKey = keys.find((key) => /^(name|scholar|student)/i.test(key))
                                ?? keys.find((key) => key !== codeKey && key !== statusKey);
                            const subtitleParts = [row.email, row.barangay].filter(Boolean);
                            const metaKeys = keys.filter((key) => key !== codeKey && key !== titleKey && key !== statusKey && key !== 'email' && key !== 'barangay');

                            return (
                                <RecordCard
                                    key={index}
                                    code={codeKey ? (row[codeKey] ?? '—') : `RPT-${String(index + 1).padStart(4, '0')}`}
                                    codeIcon="document"
                                    status={statusKey ? (STATUS_LABELS[row[statusKey]] ?? row[statusKey]) : undefined}
                                    statusClass={statusKey ? (STATUS_STYLES[row[statusKey]] ?? 'bg-slate-100 text-slate-600') : undefined}
                                    title={row[titleKey] || `Record ${index + 1}`}
                                    subtitle={subtitleParts.length ? subtitleParts.join(' · ') : undefined}
                                    meta={metaKeys.map((key) => ({
                                        icon: metaIcon(key),
                                        text: `${columns[key]}: ${metaText(key, row[key])}`,
                                    }))}
                                />
                            );
                        })}
                    </div>
                    <div className="hidden overflow-x-auto md:block">
                        <table className="data-table w-full text-sm">
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200">
                                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">#</th>
                                    {columnEntries.map(([key, label]) => (
                                        <th key={key} className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">
                                            {label}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {rows.length === 0 ? (
                                    <tr>
                                        <td colSpan={columnEntries.length + 1} className="px-5 py-12 text-center text-sm text-slate-400">
                                            No records match this report.
                                        </td>
                                    </tr>
                                ) : rows.map((row, index) => (
                                    <tr key={index} className="hover:bg-slate-50 transition-colors">
                                        <td className="px-4 py-3 text-xs text-slate-400" data-label="#">{index + 1}</td>
                                        {columnEntries.map(([key, label]) => (
                                            <td key={key} className="px-4 py-3 text-slate-600 whitespace-nowrap" data-label={label}>
                                                <Cell column={key} value={row[key]} />
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <div className="px-5 py-3 border-t border-slate-100 text-xs text-slate-400">
                        {rows.length} record{rows.length === 1 ? '' : 's'} · Export includes the same rows and columns.
                    </div>
                </div>
            </StaffLayout>
        </>
    );
}
