import { Head, Link, router } from '@inertiajs/react';
import { useState } from 'react';
import StaffLayout from '@/Layouts/StaffLayout';
import { RecordCard } from '@/Components/RecordCard';
import FilterPanel from '@/Components/FilterPanel';
import StatCard from '@/Components/StatCard';
import { STAT_ICONS } from '@/Components/statIcons';

const STATUS_STYLES = {
    submitted:          'bg-amber-50 text-amber-700 ring-amber-100',
    under_verification: 'bg-amber-50 text-amber-700 ring-amber-100',
    verified:           'bg-emerald-50 text-emerald-700 ring-emerald-100',
    for_correction:     'bg-orange-50 text-orange-700 ring-orange-100',
    rejected:           'bg-red-50 text-red-700 ring-red-100',
};

const MOBILE_STATUS_STYLES = {
    submitted:          'bg-amber-100 text-amber-700',
    under_verification: 'bg-amber-100 text-amber-700',
    verified:           'bg-emerald-100 text-emerald-700',
    for_correction:     'bg-orange-100 text-orange-700',
    rejected:           'bg-red-100 text-red-700',
};

const SECURITY_STYLES = {
    secure_capture:                  'bg-emerald-50 text-emerald-700 ring-emerald-100',
    review_required:                 'bg-amber-50 text-amber-700 ring-amber-100',
    suspicious:                      'bg-red-50 text-red-700 ring-red-100',
    camera_verification_unavailable: 'bg-slate-100 text-slate-500 ring-slate-200',
};

const AUTHENTICITY_STYLES = {
    no_significant_indicators: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
    review_required:           'bg-amber-50 text-amber-700 ring-amber-100',
    possible_manipulation:     'bg-red-50 text-red-700 ring-red-100',
    assessment_unavailable:    'bg-slate-100 text-slate-500 ring-slate-200',
};

function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? value
        : date.toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' });
}


function Pill({ label, cls }) {
    return (
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold ring-1 ${cls}`}>
            <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
            {label}
        </span>
    );
}

function Pagination({ paginator }) {
    if (!paginator?.links?.length || paginator.last_page <= 1) return null;

    return (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
            <p className="text-xs text-slate-400">
                Page {paginator.current_page} of {paginator.last_page} · {paginator.total} document{paginator.total === 1 ? '' : 's'}
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
                {paginator.links.map((link, index) => (
                    <button
                        key={index}
                        type="button"
                        disabled={!link.url}
                        onClick={() => link.url && router.get(link.url, {}, { preserveState: true, preserveScroll: true })}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                            link.active
                                ? 'bg-[#0E254B] text-white'
                                : link.url
                                    ? 'border border-slate-200 text-slate-600 hover:border-[#0E254B]/40 hover:text-[#0E254B]'
                                    : 'border border-slate-100 text-slate-300'
                        }`}
                        dangerouslySetInnerHTML={{ __html: link.label }}
                    />
                ))}
            </div>
        </div>
    );
}

export default function DocumentsIndex({ documents = { data: [], links: [] }, filters = {}, stats = {}, document_types = [], labels = {} }) {
    const [search, setSearch] = useState(filters.search ?? '');
    const [verifyingId, setVerifyingId] = useState(null);

    function quickVerify(doc) {
        setVerifyingId(doc.id);
        router.post(route('staff.documents.verify', doc.id), {}, {
            preserveScroll: true,
            preserveState: true,
            onFinish: () => setVerifyingId(null),
        });
    }

    const securityLabels = labels.security ?? {};
    const authenticityLabels = labels.authenticity ?? {};
    const verificationLabels = labels.verification ?? {};

    const activeFilters = ['security', 'authenticity', 'verification', 'type'].filter((key) => filters[key]).length + (filters.search ? 1 : 0);

    function apply(next) {
        const params = { ...filters, ...next };
        Object.keys(params).forEach((key) => {
            if (!params[key]) delete params[key];
        });
        router.get(route('staff.documents.index'), params, { preserveState: true, replace: true, preserveScroll: true });
    }

    function handleSearch(e) {
        const value = e.target.value;
        setSearch(value);
        apply({ search: value });
    }

    function clearFilters() {
        setSearch('');
        router.get(route('staff.documents.index'), {}, { preserveState: true, replace: true });
    }

    const selectClass = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]';

    function StatusChips({ doc }) {
        return (
            <div className="flex flex-wrap gap-1.5">
                <Pill label={securityLabels[doc.camera_security_status] ?? 'CAMERA STATUS UNKNOWN'} cls={SECURITY_STYLES[doc.camera_security_status] ?? 'bg-slate-100 text-slate-500 ring-slate-200'} />
                <Pill label={authenticityLabels[doc.authenticity_assessment] ?? 'ASSESSMENT UNAVAILABLE'} cls={AUTHENTICITY_STYLES[doc.authenticity_assessment] ?? 'bg-slate-100 text-slate-500 ring-slate-200'} />
            </div>
        );
    }

    return (
        <>
            <Head title="Document Verification – E-NEAP Staff" />
            <StaffLayout
                title="Document Verification"
                subtitle="Document-only queue: verify each camera-submitted requirement. Accept, evaluate or approve a whole application in Applications."
                active="documents"
            >
                <div className="stat-strip grid grid-cols-2 xl:grid-cols-5 gap-4">
                    <StatCard label="Documents" icon={STAT_ICONS.doc} value={stats.total ?? 0} hint="Camera submissions" />
                    <StatCard label="Pending" icon={STAT_ICONS.eye} value={stats.pending ?? 0} hint="Awaiting staff action" tone="amber" />
                    <StatCard label="Secure capture" icon={STAT_ICONS.shield} value={stats.secure ?? 0} hint="Passed camera checks" tone="emerald" />
                    <StatCard label="Review required" icon={STAT_ICONS.alert} value={stats.review ?? 0} hint="Needs a closer look" tone="amber" />
                    <StatCard label="Suspicious" icon={STAT_ICONS.x} value={stats.suspicious ?? 0} hint="Escalate or reject" tone="red" />
                </div>

                <FilterPanel
                    activeCount={activeFilters}
                    onClear={clearFilters}
                    label="Filter documents"
                    search={
                        <div className="relative">
                            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                            </svg>
                            <input
                                type="text"
                                placeholder="Search student, email or reference no…"
                                value={search}
                                onChange={handleSearch}
                                className="w-full pl-9 pr-4 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                            />
                        </div>
                    }
                >
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                        <label className="block">
                            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Document type</span>
                            <select value={filters.type ?? ''} onChange={(e) => apply({ type: e.target.value })} className={selectClass}>
                                <option value="">All documents</option>
                                {document_types.map((type) => (
                                    <option key={type.key} value={type.key}>{type.label}</option>
                                ))}
                            </select>
                        </label>
                        <label className="block">
                            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Camera security</span>
                            <select value={filters.security ?? ''} onChange={(e) => apply({ security: e.target.value })} className={selectClass}>
                                <option value="">All security results</option>
                                {Object.entries(securityLabels).map(([key, label]) => (
                                    <option key={key} value={key}>{label}</option>
                                ))}
                            </select>
                        </label>
                        <label className="block">
                            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Authenticity</span>
                            <select value={filters.authenticity ?? ''} onChange={(e) => apply({ authenticity: e.target.value })} className={selectClass}>
                                <option value="">All authenticity results</option>
                                {Object.entries(authenticityLabels).map(([key, label]) => (
                                    <option key={key} value={key}>{label}</option>
                                ))}
                            </select>
                        </label>
                        <label className="block">
                            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Staff verification</span>
                            <select value={filters.verification ?? ''} onChange={(e) => apply({ verification: e.target.value })} className={selectClass}>
                                <option value="">All verification states</option>
                                <option value="pending">Pending verification</option>
                                <option value="verified">Verified</option>
                                <option value="for_correction">For correction</option>
                                <option value="rejected">Rejected</option>
                            </select>
                        </label>
                    </div>
                </FilterPanel>

                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    {/* Mobile cards */}
                    <div className="space-y-3 p-3 md:hidden">
                        {documents.data.length === 0 ? (
                            <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-400">
                                No submitted documents match these filters.
                            </p>
                        ) : documents.data.map((doc) => (
                            <RecordCard
                                key={doc.id}
                                code={`DOC-${String(doc.id).padStart(4, '0')}`}
                                codeIcon="document"
                                status={verificationLabels[doc.status] ?? doc.status}
                                statusClass={MOBILE_STATUS_STYLES[doc.status] ?? 'bg-slate-100 text-slate-600'}
                                accent={doc.status === 'submitted' || doc.status === 'under_verification'}
                                title={doc.document_label}
                                subtitle={doc.student?.name ?? 'Student'}
                                meta={[
                                                    { icon: 'id', text: doc.student?.student_id_no ?? 'No student ID' },
                                                    { icon: 'mail', text: doc.student?.email ?? '—' },
                                                    { icon: 'document', text: `${doc.reference_no ?? 'No reference'} · version ${doc.version}` },
                                                    { icon: 'calendar', text: `Submitted ${formatDate(doc.submitted_at)}` },
                                                ]}
                                actions={(
                                    <>
                                        {(doc.status === 'submitted' || doc.status === 'under_verification') && (
                                            <button
                                                type="button"
                                                disabled={verifyingId === doc.id}
                                                onClick={() => quickVerify(doc)}
                                                className="inline-flex flex-1 items-center justify-center px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors"
                                            >
                                                {verifyingId === doc.id ? 'Verifying…' : 'Verify'}
                                            </button>
                                        )}
                                        <Link
                                            href={route('staff.documents.show', doc.id)}
                                            className="inline-flex flex-1 items-center justify-center px-3 py-2 rounded-lg text-xs font-semibold bg-[#0E254B] text-white hover:bg-[#1a3a6b] transition-colors"
                                        >
                                            Review document
                                        </Link>
                                    </>
                                )}
                            >
                                <div className="mt-3 space-y-1.5">
                                    <StatusChips doc={doc} />
                                </div>
                            </RecordCard>
                        ))}
                    </div>

                    {/* Desktop table */}
                    <div className="hidden md:block overflow-x-auto">
                        <table className="data-table w-full text-sm">
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200">
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Student</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Document</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Camera security</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Authenticity</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Staff verification</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Submitted</th>
                                    <th className="px-5 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Review</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {documents.data.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="px-5 py-12 text-center text-slate-400 text-sm">
                                            No submitted documents match these filters.
                                        </td>
                                    </tr>
                                ) : documents.data.map((doc) => (
                                    <tr key={doc.id} className="hover:bg-slate-50 transition-colors align-top">
                                        <td className="px-5 py-3">
                                            <p className="font-semibold text-slate-800">{doc.student?.name ?? 'Student'}</p>
                                            <p className="text-xs text-slate-500">{doc.student?.email ?? '—'}</p>
                                            <p className="text-xs text-slate-400">{doc.student?.student_id_no ?? ''}</p>
                                        </td>
                                        <td className="px-5 py-3">
                                            <p className="font-medium text-slate-700">{doc.document_label}</p>
                                            <p className="text-xs text-slate-400">{doc.reference_no ?? '—'} · v{doc.version}</p>
                                        </td>
                                        <td className="px-5 py-3">
                                            <Pill label={securityLabels[doc.camera_security_status] ?? 'UNKNOWN'} cls={SECURITY_STYLES[doc.camera_security_status] ?? 'bg-slate-100 text-slate-500 ring-slate-200'} />
                                        </td>
                                        <td className="px-5 py-3">
                                            <Pill label={authenticityLabels[doc.authenticity_assessment] ?? 'UNAVAILABLE'} cls={AUTHENTICITY_STYLES[doc.authenticity_assessment] ?? 'bg-slate-100 text-slate-500 ring-slate-200'} />
                                        </td>
                                        <td className="px-5 py-3">
                                            <Pill label={verificationLabels[doc.status] ?? doc.status} cls={STATUS_STYLES[doc.status] ?? 'bg-slate-100 text-slate-500 ring-slate-200'} />
                                        </td>
                                        <td className="px-5 py-3 text-slate-500 whitespace-nowrap">{formatDate(doc.submitted_at)}</td>
                                        <td className="px-5 py-3 text-right whitespace-nowrap">
                                            <div className="inline-flex items-center justify-end gap-1.5">
                                                {(doc.status === 'submitted' || doc.status === 'under_verification') && (
                                                    <button
                                                        type="button"
                                                        disabled={verifyingId === doc.id}
                                                        onClick={() => quickVerify(doc)}
                                                        className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors"
                                                    >
                                                        {verifyingId === doc.id ? 'Verifying…' : 'Verify'}
                                                    </button>
                                                )}
                                                <Link
                                                    href={route('staff.documents.show', doc.id)}
                                                    className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0E254B] text-white hover:bg-[#1a3a6b] transition-colors"
                                                >
                                                    Review
                                                </Link>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <Pagination paginator={documents} />
                </div>
            </StaffLayout>
        </>
    );
}
