import { useState } from 'react';
import { Head, Link, router } from '@inertiajs/react';
import StaffLayout from '@/Layouts/StaffLayout';
import { RecordCard } from '@/Components/RecordCard';
import FilterPanel from '@/Components/FilterPanel';

function StatusBadge({ status }) {
    const cfg = {
        draft:        'bg-slate-100 text-slate-600',
        submitted:    'bg-blue-100 text-blue-700',
        under_review: 'bg-amber-100 text-amber-700',
        approved:     'bg-green-100 text-green-700',
        rejected:     'bg-red-100 text-red-700',
        incomplete:   'bg-orange-100 text-orange-700',
    };
    const labels = {
        draft: 'Draft', submitted: 'Submitted', under_review: 'Under Review',
        approved: 'Approved', rejected: 'Rejected', incomplete: 'Incomplete',
    };
    return (
        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${cfg[status] ?? 'bg-slate-100 text-slate-600'}`}>
            {labels[status] ?? status}
        </span>
    );
}

const STATUS_FILTERS = [
    { value: '', label: 'All' },
    { value: 'submitted',    label: 'Submitted' },
    { value: 'under_review', label: 'Under Review' },
    { value: 'approved',     label: 'Approved' },
    { value: 'rejected',     label: 'Rejected' },
    { value: 'incomplete',   label: 'Incomplete' },
    { value: 'draft',        label: 'Draft' },
];

const STATUS_CARD = {
    draft:        { label: 'Draft',        cls: 'bg-slate-100 text-slate-600' },
    submitted:    { label: 'Submitted',    cls: 'bg-blue-50 text-blue-700' },
    under_review: { label: 'Under Review', cls: 'bg-amber-50 text-amber-700' },
    approved:     { label: 'Approved',     cls: 'bg-emerald-50 text-emerald-700' },
    rejected:     { label: 'Rejected',     cls: 'bg-red-50 text-red-700' },
    incomplete:   { label: 'Incomplete',   cls: 'bg-orange-50 text-orange-700' },
};

export default function StaffApplications({ applications, filters = {} }) {
    const [search, setSearch] = useState(filters.search ?? '');
    const [status] = useState(filters.status ?? '');
    const [type, setType] = useState(filters.type ?? '');
    const [accepting, setAccepting] = useState(null);

    function applyFilters(overrides = {}) {
        const params = {
            search: overrides.search ?? search,
            status: overrides.status ?? status,
            type: overrides.type ?? type,
        };
        Object.keys(params).forEach((key) => {
            if (!params[key]) delete params[key];
        });
        router.get(route('staff.applications'), params, { preserveState: true, replace: true });
    }

    function handleSearch(e) {
        const val = e.target.value;
        setSearch(val);
        applyFilters({ search: val });
    }

    function handleStatus(val) {
        applyFilters({ status: val });
    }

    function handleType(e) {
        const val = e.target.value;
        setType(val);
        applyFilters({ type: val });
    }

    function clearFilters() {
        setSearch('');
        setType('');
        router.get(route('staff.applications'), {}, { preserveState: true, replace: true });
    }

    function accept(app) {
        setAccepting(app.id);
        router.patch(route('staff.application.accept', app.id), {}, {
            preserveScroll: true,
            onFinish: () => setAccepting(null),
        });
    }

    const items = applications?.data ?? [];
    const links = applications?.links ?? [];
    const meta  = applications?.meta ?? applications ?? {};

    return (
        <>
            <Head title="Applications – E-NEAP Staff" />
            <StaffLayout
                title="Application Management"
                subtitle="Whole-application workspace: review student information, accept for evaluation and approve or reject. Verify individual documents in Document Verification."
                active="applications"
            >
                {/* Filters */}
                <FilterPanel
                    search={
                        <div className="relative">
                            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                            </svg>
                            <input
                                type="text"
                                placeholder="Search name, email, reference no…"
                                value={search}
                                onChange={handleSearch}
                                className="w-full pl-9 pr-4 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                            />
                        </div>
                    }
                    activeCount={[filters.search, filters.type, filters.status].filter(Boolean).length}
                    onClear={clearFilters}
                    label="Toggle application filters"
                >
                    <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
                        <select
                            value={type}
                            onChange={handleType}
                            className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                        >
                            <option value="">All application types</option>
                            <option value="new">New applications</option>
                            <option value="renewal">Renewals</option>
                        </select>

                        <div className="flex flex-wrap gap-2">
                            {STATUS_FILTERS.map(({ value, label }) => (
                                <button
                                    key={value}
                                    type="button"
                                    onClick={() => handleStatus(value)}
                                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                                        status === value
                                            ? 'bg-[#0E254B] text-white'
                                            : 'bg-white border border-slate-200 text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                                    }`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>
                </FilterPanel>

                {/* Table */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="space-y-3 p-3 md:hidden">
                        {items.length === 0 ? (
                            <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-400">No applications found.</p>
                        ) : items.map((app) => {
                            const profile = app.user?.applicant_profile;
                            const name = profile
                                ? `${profile.last_name}, ${profile.given_name}`
                                : (app.user?.name ?? '—');
                            const submittedLong = app.submitted_at
                                ? new Date(app.submitted_at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
                                : 'Not yet submitted';
                            const verified = app.verified_documents_count ?? 0;
                            const docs = app.documents_count ?? 0;
                            const cardStatus = STATUS_CARD[app.status] ?? STATUS_CARD.draft;

                            return (
                                <RecordCard
                                    key={app.id}
                                    code={app.reference_no}
                                    status={cardStatus.label}
                                    statusClass={cardStatus.cls}
                                    title={name}
                                    subtitle={`${app.application_type === 'renewal' ? 'Semester Renewal' : 'New Application'}${profile?.barangay ? ` · Brgy. ${profile.barangay}` : ''}`}
                                    meta={[
                                        { icon: 'calendar', text: app.submitted_at ? `Submitted ${submittedLong}` : 'Not yet submitted' },
                                        { icon: 'document', text: `${verified}/${docs} documents verified` },
                                        app.user?.student_id_no ? { icon: 'id', text: `LRN ${app.user.student_id_no}` } : null,
                                    ]}
                                    actions={
                                        <>
                                            <Link
                                                href={route('staff.application.show', app.id)}
                                                className="inline-flex flex-1 items-center justify-center rounded-lg bg-[#0E254B] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#1a3a6b]"
                                            >
                                                View application
                                            </Link>
                                            {app.status === 'submitted' && (
                                                <button
                                                    type="button"
                                                    onClick={() => accept(app)}
                                                    disabled={accepting === app.id}
                                                    className="inline-flex flex-1 items-center justify-center rounded-lg border border-[#0E254B]/25 px-3 py-2 text-xs font-bold text-[#0E254B] transition-colors hover:bg-[#0E254B]/5 disabled:opacity-50"
                                                >
                                                    {accepting === app.id ? 'Accepting…' : 'Accept'}
                                                </button>
                                            )}
                                        </>
                                    }
                                />
                            );
                        })}
                    </div>

                    <div className="hidden overflow-x-auto md:block">
                        <table className="data-table w-full text-sm">
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200">
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Reference No.</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Student Name</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Type</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Barangay</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Documents</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Submitted</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {items.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="px-5 py-12 text-center text-slate-400 text-sm">No applications found.</td>
                                    </tr>
                                ) : items.map((app) => {
                                    const profile = app.user?.applicant_profile;
                                    const name = profile
                                        ? `${profile.last_name}, ${profile.given_name}`
                                        : (app.user?.name ?? '—');
                                    const submitted = app.submitted_at
                                        ? new Date(app.submitted_at).toLocaleDateString('en-PH')
                                        : '—';
                                    const verified = app.verified_documents_count ?? 0;
                                    const docs = app.documents_count ?? 0;

                                    return (
                                        <tr key={app.id} className="hover:bg-slate-50 transition-colors">
                                            <td data-label="Reference" className="px-5 py-3 font-mono text-xs text-slate-700">{app.reference_no}</td>
                                            <td data-label="Student" className="px-5 py-3 font-medium text-slate-800">{name}</td>
                                            <td data-label="Type" className="px-5 py-3">
                                                <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                                    app.application_type === 'renewal'
                                                        ? 'bg-emerald-100 text-emerald-700'
                                                        : 'bg-slate-100 text-slate-600'
                                                }`}>
                                                    {app.application_type === 'renewal' ? 'Renewal' : 'New'}
                                                </span>
                                            </td>
                                            <td data-label="Barangay" className="px-5 py-3 text-slate-600">{profile?.barangay ?? '—'}</td>
                                            <td data-label="Documents" className="px-5 py-3 text-xs text-slate-600">
                                                <span className={verified === docs && docs > 0 ? 'text-green-700 font-semibold' : ''}>
                                                    {verified}/{docs} verified
                                                </span>
                                            </td>
                                            <td data-label="Status" className="px-5 py-3"><StatusBadge status={app.status} /></td>
                                            <td data-label="Submitted" className="px-5 py-3 text-slate-500">{submitted}</td>
                                            <td data-label="Actions" className="px-5 py-3">
                                                <div className="flex items-center gap-2">
                                                    <Link
                                                        href={route('staff.application.show', app.id)}
                                                        className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0E254B] text-white hover:bg-[#1a3a6b] transition-colors"
                                                    >
                                                        View
                                                    </Link>
                                                    {app.status === 'submitted' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => accept(app)}
                                                            disabled={accepting === app.id}
                                                            className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#0E254B]/25 text-[#0E254B] hover:bg-[#0E254B]/5 disabled:opacity-50 transition-colors"
                                                        >
                                                            {accepting === app.id ? 'Accepting…' : 'Accept'}
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    {links.length > 3 && (
                        <div className="px-5 py-4 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-xs text-slate-500">
                                Showing {meta.from ?? '—'} – {meta.to ?? '—'} of {meta.total ?? '—'}
                            </span>
                            <div className="flex items-center gap-1">
                                {links.map((link, i) => {
                                    if (!link.url) {
                                        return (
                                            <span
                                                key={i}
                                                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 cursor-not-allowed"
                                                dangerouslySetInnerHTML={{ __html: link.label }}
                                            />
                                        );
                                    }
                                    return (
                                        <Link
                                            key={i}
                                            href={link.url}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                                link.active
                                                    ? 'bg-[#0E254B] text-white'
                                                    : 'bg-white border border-slate-200 text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                                            }`}
                                            dangerouslySetInnerHTML={{ __html: link.label }}
                                        />
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            </StaffLayout>
        </>
    );
}
