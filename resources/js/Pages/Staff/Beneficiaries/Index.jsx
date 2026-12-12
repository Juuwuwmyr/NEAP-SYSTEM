import { Fragment, useState } from 'react';
import { Head, Link, router } from '@inertiajs/react';
import StaffLayout from '@/Layouts/StaffLayout';
import { RecordCard } from '@/Components/RecordCard';
import FilterPanel from '@/Components/FilterPanel';

const STATUS_STYLES = {
    draft:        'bg-slate-100 text-slate-600',
    submitted:    'bg-blue-100 text-blue-700',
    under_review: 'bg-amber-100 text-amber-700',
    approved:     'bg-green-100 text-green-700',
    rejected:     'bg-red-100 text-red-700',
    incomplete:   'bg-orange-100 text-orange-700',
};

const STATUS_LABELS = {
    draft: 'Draft', submitted: 'Submitted', under_review: 'Under Review',
    approved: 'Approved', rejected: 'Rejected', incomplete: 'Incomplete',
};

function StatusBadge({ status }) {
    return (
        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${STATUS_STYLES[status] ?? 'bg-slate-100 text-slate-600'}`}>
            {STATUS_LABELS[status] ?? status}
        </span>
    );
}

function peso(value) {
    return `₱${Number(value ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(value) {
    return value ? new Date(value).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
}

function SummaryCard({ label, value, hint, tone = 'navy' }) {
    const tones = {
        navy:    'text-[#0E254B]',
        emerald: 'text-emerald-600',
        amber:   'text-amber-600',
        red:     'text-red-600',
    };
    return (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm px-5 py-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
            <p className={`text-2xl font-extrabold mt-1 ${tones[tone]}`}>{value}</p>
            {hint && <p className="text-xs text-slate-400 mt-0.5">{hint}</p>}
        </div>
    );
}

function ServiceProgress({ completed, total }) {
    if (!total) {
        return <span className="text-xs text-slate-400">No obligation on record</span>;
    }

    const pct = Math.round((completed / total) * 100);
    return (
        <div className="min-w-[110px]">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 mb-1">
                <span>{completed}/{total} done</span>
                <span>{total - completed > 0 ? `${total - completed} left` : 'Complete'}</span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                    className={`h-full rounded-full ${pct === 100 ? 'bg-emerald-500' : 'bg-[#0E254B]'}`}
                    style={{ width: `${pct}%` }}
                />
            </div>
        </div>
    );
}

export default function BeneficiariesIndex({ beneficiaries = [], filters = {}, summary = {} }) {
    const [search, setSearch] = useState(filters.search ?? '');
    const [expanded, setExpanded] = useState(null);

    function handleSearch(e) {
        const value = e.target.value;
        setSearch(value);
        router.get(route('staff.beneficiaries'), value ? { search: value } : {}, {
            preserveState: true,
            replace: true,
        });
    }

    function clearSearch() {
        setSearch('');
        router.get(route('staff.beneficiaries'), {}, { preserveState: true, replace: true });
    }

    return (
        <>
            <Head title="Beneficiaries – E-NEAP Staff" />
            <StaffLayout
                title="Beneficiary Management"
                subtitle="Approved scholars, scholarship standing, previous semester records and renewal monitoring."
                active="beneficiaries"
            >
                <div className="stat-strip grid grid-cols-2 xl:grid-cols-4 gap-4">
                    <SummaryCard label="Approved Scholars" value={summary.total ?? 0} hint="Active beneficiaries" />
                    <SummaryCard label="Pending Renewals" value={summary.pendingRenewals ?? 0} hint="Awaiting evaluation" tone="amber" />
                    <SummaryCard label="Assistance Released" value={peso(summary.releasedTotal)} hint="All released & claimed" tone="emerald" />
                    <SummaryCard label="Service Pending" value={summary.servicePending ?? 0} hint="Incomplete obligations" tone={summary.servicePending ? 'red' : 'navy'} />
                </div>

                <FilterPanel
                    activeCount={filters.search ? 1 : 0}
                    onClear={clearSearch}
                    label="Search beneficiaries"
                    search={
                        <div className="relative">
                            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                            </svg>
                            <input
                                type="text"
                                placeholder="Search scholar name or email…"
                                value={search}
                                onChange={handleSearch}
                                className="w-full pl-9 pr-4 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                            />
                        </div>
                    }
                />

                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="space-y-3 p-3 md:hidden">
                        {beneficiaries.length === 0 ? (
                            <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-400">
                                No approved beneficiaries found.
                            </p>
                        ) : beneficiaries.map((b) => {
                            const isOpen = expanded === b.id;
                            const latest = b.latest_application;
                            const statusStyles = latest ? STATUS_STYLES[latest.status] : 'bg-emerald-50 text-emerald-700';
                            const statusLabel = latest ? (STATUS_LABELS[latest.status] ?? latest.status) : 'Approved';

                            return (
                                <RecordCard
                                    key={b.id}
                                    code={`SCH-${String(b.id).padStart(4, '0')}`}
                                    codeIcon="id"
                                    status={statusLabel}
                                    statusClass={statusStyles}
                                    accent={(b.renewals_pending ?? 0) > 0}
                                    title={b.name}
                                    subtitle={b.email}
                                    meta={[
                                        { icon: 'pin', text: [b.barangay, b.municipality].filter(Boolean).join(', ') || 'Barangay not set' },
                                        { icon: 'book', text: [b.school_name, b.year_level].filter(Boolean).join(' · ') || 'School not set' },
                                        { icon: 'calendar', text: `Approved ${formatDate(b.approved_at)}` },
                                        { icon: 'money', text: `${peso(b.releases_total)}${b.last_release ? ` · last ${b.last_release.semester} ${b.last_release.school_year}` : ' · no releases yet'}` },
                                        { icon: 'check', text: b.service_total ? `Service ${b.service_completed}/${b.service_total} completed` : 'No service obligation on record' },
                                        { icon: 'users', text: `${b.renewals_count ?? 0} renewal(s)${b.renewals_pending > 0 ? ` · ${b.renewals_pending} pending` : ''}` },
                                    ]}
                                    actions={(
                                        <>
                                            {latest && (
                                                <Link
                                                    href={route('staff.application.show', latest.id)}
                                                    className="inline-flex flex-1 items-center justify-center px-3 py-2 rounded-lg text-xs font-semibold bg-[#0E254B] text-white hover:bg-[#1a3a6b] transition-colors"
                                                >
                                                    Open application
                                                </Link>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => setExpanded(isOpen ? null : b.id)}
                                                className="inline-flex flex-1 items-center justify-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B] transition-colors"
                                            >
                                                {isOpen ? 'Hide history' : 'Previous records'}
                                                <svg className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                                                </svg>
                                            </button>
                                        </>
                                    )}
                                >
                                    {isOpen && (
                                        <div className="mt-3 border-t border-dashed border-slate-200 pt-3">
                                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                                                Semester / application history
                                            </p>
                                            {b.history?.length ? (
                                                <div className="space-y-2">
                                                    {b.history.map((h) => (
                                                        <div key={h.id} className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2.5">
                                                            <div className="flex items-center justify-between gap-2">
                                                                <span className="font-mono text-[11px] font-bold text-slate-600 truncate">{h.reference_no ?? '—'}</span>
                                                                <StatusBadge status={h.status} />
                                                            </div>
                                                            <p className="text-[11px] text-slate-500 mt-1">
                                                                {h.type === 'renewal' ? 'Renewal' : 'New'} · {h.school_year ?? '—'} {h.semester ?? ''}
                                                            </p>
                                                            <p className="text-[11px] text-slate-400 mt-0.5">Submitted {formatDate(h.submitted_at)}</p>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <p className="text-xs text-slate-400">No application records.</p>
                                            )}
                                        </div>
                                    )}
                                </RecordCard>
                            );
                        })}
                    </div>

                    <div className="hidden overflow-x-auto md:block">
                        <table className="data-table w-full text-sm">
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200">
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Scholar</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">School</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Approved</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Renewals</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Service</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Released</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Latest Application</th>
                                    <th className="px-5 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Records</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {beneficiaries.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="px-5 py-12 text-center text-slate-400 text-sm">
                                            No approved beneficiaries found.
                                        </td>
                                    </tr>
                                ) : beneficiaries.map((b) => {
                                    const isOpen = expanded === b.id;
                                    const latest = b.latest_application;

                                    return (
                                        <Fragment key={b.id}>
                                            <tr className="hover:bg-slate-50 transition-colors align-top">
                                                <td className="px-5 py-3" data-label="Scholar">
                                                    <p className="font-semibold text-slate-800">{b.name}</p>
                                                    <p className="text-xs text-slate-500">{b.email}</p>
                                                    <p className="text-xs text-slate-400">
                                                        {[b.barangay, b.municipality].filter(Boolean).join(', ') || '—'}
                                                        {b.contact_no ? ` · ${b.contact_no}` : ''}
                                                    </p>
                                                </td>
                                                <td className="px-5 py-3 text-slate-600" data-label="School">
                                                    <p>{b.school_name ?? '—'}</p>
                                                    <p className="text-xs text-slate-400">{b.year_level ?? ''}</p>
                                                </td>
                                                <td className="px-5 py-3 text-slate-600" data-label="Approved">{formatDate(b.approved_at)}</td>
                                                <td className="px-5 py-3" data-label="Renewals">
                                                    <p className="text-slate-700 font-semibold">{b.renewals_count} total</p>
                                                    {b.renewals_pending > 0 && (
                                                        <p className="text-xs text-amber-600 font-semibold">{b.renewals_pending} pending</p>
                                                    )}
                                                </td>
                                                <td className="px-5 py-3" data-label="Service">
                                                    <ServiceProgress completed={b.service_completed} total={b.service_total} />
                                                </td>
                                                <td className="px-5 py-3" data-label="Released">
                                                    <p className="font-semibold text-slate-700">{peso(b.releases_total)}</p>
                                                    {b.last_release ? (
                                                        <p className="text-xs text-slate-400">
                                                            {b.last_release.semester} · {b.last_release.school_year}
                                                        </p>
                                                    ) : (
                                                        <p className="text-xs text-slate-400">No releases yet</p>
                                                    )}
                                                </td>
                                                <td className="px-5 py-3" data-label="Latest Application">
                                                    {latest ? (
                                                        <div className="space-y-1">
                                                            <StatusBadge status={latest.status} />
                                                            <p className="text-xs text-slate-500">
                                                                {latest.type === 'renewal' ? 'Renewal' : 'New'} · {latest.school_year} {latest.semester}
                                                            </p>
                                                        </div>
                                                    ) : '—'}
                                                </td>
                                                <td className="px-5 py-3 text-right whitespace-nowrap" data-label="Records">
                                                    <div className="inline-flex flex-col items-end gap-1.5">
                                                        {latest && (
                                                            <Link
                                                                href={route('staff.application.show', latest.id)}
                                                                className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0E254B] text-white hover:bg-[#1a3a6b] transition-colors"
                                                            >
                                                                Open Application
                                                            </Link>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => setExpanded(isOpen ? null : b.id)}
                                                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-slate-500 hover:text-[#0E254B] hover:bg-slate-100 transition-colors"
                                                        >
                                                            {isOpen ? 'Hide history' : 'Previous records'}
                                                            <svg className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                                                                <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                                                            </svg>
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                            {isOpen && (
                                                <tr className="bg-slate-50/70">
                                                    <td colSpan={8} className="px-5 py-4">
                                                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2 text-left">
                                                            Semester / application history
                                                        </p>
                                                        {b.history?.length ? (
                                                            <div className="w-full text-left overflow-hidden rounded-xl border border-slate-200 bg-white">
                                                                <table className="data-table w-full text-xs">
                                                                    <thead>
                                                                        <tr className="bg-slate-50 text-slate-500">
                                                                            <th className="px-4 py-2 text-left font-semibold">Reference</th>
                                                                            <th className="px-4 py-2 text-left font-semibold">Type</th>
                                                                            <th className="px-4 py-2 text-left font-semibold">School Year</th>
                                                                            <th className="px-4 py-2 text-left font-semibold">Semester</th>
                                                                            <th className="px-4 py-2 text-left font-semibold">Status</th>
                                                                            <th className="px-4 py-2 text-left font-semibold">Submitted</th>
                                                                        </tr>
                                                                    </thead>
                                                                    <tbody className="divide-y divide-slate-100">
                                                                        {b.history.map((h) => (
                                                                            <tr key={h.id}>
                                                                                <td className="px-4 py-2 font-mono text-slate-600" data-label="Reference">{h.reference_no ?? '—'}</td>
                                                                                <td className="px-4 py-2 text-slate-600" data-label="Type">{h.type === 'renewal' ? 'Renewal' : 'New'}</td>
                                                                                <td className="px-4 py-2 text-slate-600" data-label="School Year">{h.school_year ?? '—'}</td>
                                                                                <td className="px-4 py-2 text-slate-600" data-label="Semester">{h.semester ?? '—'}</td>
                                                                                <td className="px-4 py-2" data-label="Status"><StatusBadge status={h.status} /></td>
                                                                                <td className="px-4 py-2 text-slate-500" data-label="Submitted">{formatDate(h.submitted_at)}</td>
                                                                            </tr>
                                                                        ))}
                                                                    </tbody>
                                                                </table>
                                                            </div>
                                                        ) : (
                                                            <p className="text-xs text-slate-400">No application records.</p>
                                                        )}
                                                    </td>
                                                </tr>
                                            )}
                                        </Fragment>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            </StaffLayout>
        </>
    );
}
