import { Head, Link, usePage } from '@inertiajs/react';
import StaffLayout from '@/Layouts/StaffLayout';
import { RecordCard } from '@/Components/RecordCard';
import StatCard from '@/Components/StatCard';
import { STAT_ICONS } from '@/Components/statIcons';

const STATUS_CARD = {
    draft:        { label: 'Draft',        cls: 'bg-slate-100 text-slate-600' },
    submitted:    { label: 'Submitted',    cls: 'bg-blue-50 text-blue-700' },
    under_review: { label: 'Under Review', cls: 'bg-amber-50 text-amber-700' },
    approved:     { label: 'Approved',     cls: 'bg-emerald-50 text-emerald-700' },
    rejected:     { label: 'Rejected',     cls: 'bg-red-50 text-red-700' },
    incomplete:   { label: 'Incomplete',   cls: 'bg-orange-50 text-orange-700' },
};

const RELEASE_CARD = {
    scheduled: { label: 'Scheduled', cls: 'bg-slate-100 text-slate-600' },
    released:  { label: 'Released',  cls: 'bg-blue-50 text-blue-700' },
    claimed:   { label: 'Claimed',   cls: 'bg-emerald-50 text-emerald-700' },
    cancelled: { label: 'Cancelled', cls: 'bg-red-50 text-red-700' },
};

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

function studentName(app) {
    const profile = app.user?.applicant_profile ?? app.user?.applicantProfile;
    if (profile) return `${profile.last_name}, ${profile.given_name}`;
    return app.user?.name ?? '—';
}

export default function StaffDashboard({ counts = {}, recentApplications = [], summary = {}, upcomingActivities = [], recentReleases = [] }) {
    const { auth } = usePage().props;
    const c = counts;
    const total = Object.values(c).reduce((a, b) => a + Number(b), 0);

    // Hero figures (pictured layout).
    const staffName = auth?.user?.name ?? 'NEAP Staff';
    const academicYear = summary.academic_year ?? '2026–2027';
    const deadlineDate = summary.deadline ? new Date(summary.deadline) : null;
    const deadlineText = deadlineDate
        ? deadlineDate.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
        : '—';
    const daysLeft = deadlineDate ? Math.max(0, Math.ceil((deadlineDate - new Date()) / 86400000)) : null;
    const pendingDocuments = summary.pendingDocuments ?? 0;
    const evaluated = (c.approved ?? 0) + (c.rejected ?? 0) + (c.incomplete ?? 0);
    const progressPct = total ? Math.round((evaluated / total) * 100) : 0;
    const releasedText = `₱${Number(summary.released_total ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;

    return (
        <>
            <Head title="Staff Dashboard – E-NEAP" />
            <StaffLayout
                title="Staff Dashboard"
                subtitle="Application processing, requirements, beneficiaries and releases at a glance."
                active="dashboard"
            >
                {/* Workspace hero */}
                <div className="page-hero relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1F3F] via-[#0E254B] to-[#143D73] p-6 ring-1 ring-black/5 sm:p-8">
                    <svg
                        className="pointer-events-none absolute -right-16 -top-28 w-80 h-80 text-[#F4B400]/25"
                        viewBox="0 0 200 200"
                        fill="none"
                        aria-hidden="true"
                    >
                        <circle cx="140" cy="60" r="120" stroke="currentColor" strokeWidth="1.5" />
                        <circle cx="140" cy="60" r="84" stroke="currentColor" strokeWidth="1.2" opacity=".65" />
                    </svg>
                    <div className="pointer-events-none absolute -right-6 bottom-[-70px] w-48 h-48 rounded-full bg-white/[0.04]" />

                    <div className="relative">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="min-w-0">
                                <p className="text-white/60 text-sm mb-1.5">Welcome back, {staffName}</p>
                                <h2 className="text-white font-extrabold text-2xl sm:text-3xl leading-tight tracking-tight">
                                    Naujan Educational Assistance Program
                                </h2>
                            </div>
                            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#F4B400]/40 bg-[#F4B400]/[0.13] text-[#F8D77E] text-xs font-bold tracking-wide shadow-sm">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#F4B400]" />
                                AY {academicYear}
                            </div>
                        </div>

                        <p className="text-white/70 text-sm mt-2.5 max-w-xl leading-relaxed">
                            {c.under_review ?? 0} application{(c.under_review ?? 0) === 1 ? '' : 's'} under review and {pendingDocuments} document{pendingDocuments === 1 ? '' : 's'} waiting for verification.
                        </p>

                        <div className="mt-5 max-w-xl">
                            <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                                <span className="text-[#F8D77E]">{progressPct}%</span>
                                <span className="text-white/60">{evaluated} of {total} evaluated</span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10 ring-1 ring-inset ring-white/10">
                                <div
                                    className="h-full rounded-full bg-gradient-to-r from-[#F4B400] to-[#E9A200] transition-all"
                                    style={{ width: `${progressPct}%` }}
                                />
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 mt-4">
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 ring-1 ring-white/15 text-white/85 text-xs font-semibold">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-300" />
                                Under Review: {c.under_review ?? 0}
                            </span>
                            <span className="inline-block px-3 py-1 rounded-full bg-white/10 ring-1 ring-white/15 text-white/85 text-xs font-semibold">
                                Documents to verify: {pendingDocuments}
                            </span>
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 ring-1 ring-white/15 text-white/85 text-xs font-semibold">
                                <svg className="w-3.5 h-3.5 text-white/55" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
                                </svg>
                                Deadline: {deadlineText}
                                {daysLeft !== null && (
                                    <span className="text-white/45">· {daysLeft} day{daysLeft === 1 ? '' : 's'} left</span>
                                )}
                            </span>
                        </div>

                        <div className="mt-5 pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-white/60">
                                <span className="inline-flex items-center gap-1.5">
                                    <svg className="w-4 h-4 text-white/45" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" />
                                    </svg>
                                    Active beneficiaries
                                    <span className="font-bold text-white">{summary.beneficiaries ?? 0}</span>
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                    <svg className="w-4 h-4 text-white/45" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18.75a60.07 60.07 0 0 1 15.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 0 1 3 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 0 0-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 0 1-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 0 0 3 15h-.75M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm3 0h.008v.008H18V10.5Zm-12 0h.008v.008H6V10.5Z" />
                                    </svg>
                                    Assistance released
                                    <span className="font-bold text-white">{releasedText}</span>
                                </span>
                            </div>
                            <Link
                                href={route('staff.applications')}
                                className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-7 py-3.5 rounded-xl bg-[#C92A2A] hover:bg-[#AD2121] text-white text-base font-extrabold shadow-lg shadow-black/10 transition-all hover:-translate-y-0.5"
                            >
                                Review Applications
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                                </svg>
                            </Link>
                        </div>
                    </div>
                </div>

                {/* Application stats */}
                <section>
                    <div className="flex items-center justify-between mb-3">
                        <h2 className="text-[11px] font-bold text-slate-400 uppercase tracking-[0.14em]">Applications</h2>
                        <Link href={route('staff.applications')} className="text-xs font-semibold text-[#0E254B] hover:underline">
                            View all →
                        </Link>
                    </div>
                    <div className="stat-strip grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3 sm:gap-4">
                        <StatCard label="Total" value={total} tone="navy" icon={STAT_ICONS.clipboard} />
                        <StatCard label="Submitted" value={c.submitted ?? 0} tone="blue" icon={STAT_ICONS.doc} />
                        <StatCard label="Under Review" value={c.under_review ?? 0} tone="amber" icon={STAT_ICONS.eye} />
                        <StatCard label="Approved" value={c.approved ?? 0} tone="green" icon={STAT_ICONS.check} />
                        <StatCard label="Rejected" value={c.rejected ?? 0} tone="red" icon={STAT_ICONS.x} />
                        <StatCard label="Incomplete" value={c.incomplete ?? 0} tone="orange" icon={STAT_ICONS.alert} />
                        <StatCard label="Draft" value={c.draft ?? 0} tone="slate" icon={STAT_ICONS.edit} />
                    </div>
                </section>

                {/* Operational summary */}
                <section className="stat-strip grid grid-cols-2 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
                    <StatCard
                        label="Documents to verify"
                        icon={STAT_ICONS.folder}
                        tone={summary.pendingDocuments ? 'amber' : 'navy'}
                        value={summary.pendingDocuments ?? 0}
                        hint={`${summary.openRequests ?? 0} open document request(s)`}
                        href={route('staff.applications', { status: 'under_review' })}
                    />
                    <StatCard
                        label="Active beneficiaries"
                        icon={STAT_ICONS.users}
                        tone="green"
                        value={summary.beneficiaries ?? 0}
                        hint={`${summary.renewal_pending ?? 0} renewal(s) awaiting action`}
                        href={route('staff.beneficiaries')}
                    />
                    <StatCard
                        label="Assistance released"
                        icon={STAT_ICONS.money}
                        tone="navy"
                        value={`₱${Number(summary.released_total ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`}
                        hint={`${(summary.releases ?? []).reduce((a, r) => a + Number(r.total), 0)} release record(s)`}
                        href={route('staff.releases.index')}
                    />
                    <StatCard
                        label="Upcoming service activities"
                        icon={STAT_ICONS.calendar}
                        tone="navy"
                        value={upcomingActivities.length}
                        hint="Assign and verify student participation"
                        href={route('staff.service.index')}
                    />
                </section>

                {/* Recent applications */}
                <section>
                    <div className="flex items-center justify-between mb-3">
                        <h2 className="text-[11px] font-bold text-slate-400 uppercase tracking-[0.14em]">Recent Applications</h2>
                    </div>
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                        <div className="space-y-3 p-3 md:hidden">
                            {recentApplications.length === 0 ? (
                                <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-400">No applications yet.</p>
                            ) : recentApplications.map((app) => {
                                const status = STATUS_CARD[app.status];
                                return (
                                    <RecordCard
                                        key={app.id}
                                        code={app.reference_no ?? '—'}
                                        codeIcon="document"
                                        status={status?.label ?? app.status}
                                        statusClass={status?.cls ?? 'bg-slate-100 text-slate-600'}
                                        title={studentName(app)}
                                        subtitle={[app.application_type === 'renewal' ? 'Renewal' : 'New application', app.user?.applicant_profile?.barangay].filter(Boolean).join(' · ')}
                                        meta={[
                                            { icon: 'calendar', text: app.submitted_at ? new Date(app.submitted_at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Not yet submitted' },
                                        ]}
                                        actions={(
                                            <Link
                                                href={route('staff.application.show', app.id)}
                                                className="inline-flex flex-1 items-center justify-center px-3 py-2 rounded-lg text-xs font-semibold bg-[#0E254B] text-white hover:bg-[#1a3a6b] transition-colors"
                                            >
                                                View application
                                            </Link>
                                        )}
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
                                        <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                                        <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Submitted</th>
                                        <th className="px-5 py-3" />
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {recentApplications.length === 0 ? (
                                        <tr>
                                            <td colSpan={7} className="px-5 py-10 text-center text-slate-400 text-sm">No applications yet.</td>
                                        </tr>
                                    ) : recentApplications.map((app) => (
                                        <tr key={app.id} className="hover:bg-slate-50 transition-colors">
                                            <td data-label="Reference" className="px-5 py-3 font-mono text-xs text-slate-700">{app.reference_no}</td>
                                            <td data-label="Student" className="px-5 py-3 font-medium text-slate-800">{studentName(app)}</td>
                                            <td data-label="Type" className="px-5 py-3 text-slate-600 capitalize">{app.application_type}</td>
                                            <td data-label="Barangay" className="px-5 py-3 text-slate-600">{app.user?.applicant_profile?.barangay ?? '—'}</td>
                                            <td data-label="Status" className="px-5 py-3"><StatusBadge status={app.status} /></td>
                                            <td data-label="Submitted" className="px-5 py-3 text-slate-500">
                                                {app.submitted_at ? new Date(app.submitted_at).toLocaleDateString('en-PH') : '—'}
                                            </td>
                                            <td data-label="Actions" className="px-5 py-3">
                                                <Link
                                                    href={route('staff.application.show', app.id)}
                                                    className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0E254B] text-white hover:bg-[#1a3a6b] transition-colors"
                                                >
                                                    View
                                                </Link>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </section>

                {/* Activities + releases */}
                <section className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                    <div>
                        <div className="flex items-center justify-between mb-3">
                            <h2 className="text-[11px] font-bold text-slate-400 uppercase tracking-[0.14em]">Upcoming Service Activities</h2>
                            <Link href={route('staff.service.index')} className="text-xs font-semibold text-[#0E254B] hover:underline">Manage →</Link>
                        </div>
                        {upcomingActivities.length === 0 ? (
                            <div className="bg-white rounded-2xl border border-dashed border-slate-300 px-5 py-10 text-center text-sm text-slate-400">No planned activities.</div>
                        ) : (
                            <div className="space-y-3">
                                {upcomingActivities.map((activity) => (
                                    <RecordCard
                                        key={activity.id}
                                        code={`ACT-${String(activity.id).padStart(4, '0')}`}
                                        codeIcon="calendar"
                                        status={activity.status ? activity.status.charAt(0).toUpperCase() + activity.status.slice(1) : 'Planned'}
                                        statusClass={activity.status === 'ongoing' ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-600'}
                                        title={activity.title}
                                        subtitle={activity.obligation_type ? activity.obligation_type.replace(/_/g, ' ') : undefined}
                                        meta={[
                                            { icon: 'calendar', text: activity.activity_date ? new Date(activity.activity_date).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : 'No date set' },
                                            activity.location ? { icon: 'pin', text: activity.location } : null,
                                            { icon: 'users', text: `${activity.participations_count ?? 0} scholar(s) assigned` },
                                        ]}
                                        actions={(
                                            <Link
                                                href={route('staff.service.show', activity.id)}
                                                className="inline-flex flex-1 items-center justify-center px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B] transition-colors"
                                            >
                                                Open activity
                                            </Link>
                                        )}
                                    />
                                ))}
                            </div>
                        )}
                    </div>

                    <div>
                        <div className="flex items-center justify-between mb-3">
                            <h2 className="text-[11px] font-bold text-slate-400 uppercase tracking-[0.14em]">Recent Releases</h2>
                            <Link href={route('staff.releases.index')} className="text-xs font-semibold text-[#0E254B] hover:underline">View all →</Link>
                        </div>
                        {recentReleases.length === 0 ? (
                            <div className="bg-white rounded-2xl border border-dashed border-slate-300 px-5 py-10 text-center text-sm text-slate-400">No releases recorded.</div>
                        ) : (
                            <div className="space-y-3">
                                {recentReleases.map((release) => {
                                    const status = RELEASE_CARD[release.status];
                                    return (
                                        <RecordCard
                                            key={release.id}
                                            code={`REL-${String(release.id).padStart(4, '0')}`}
                                            codeIcon="money"
                                            status={status?.label ?? release.status}
                                            statusClass={status?.cls ?? 'bg-slate-100 text-slate-600'}
                                            accent={release.status === 'scheduled'}
                                            title={studentName(release)}
                                            subtitle={`${release.school_year ?? '—'} · ${release.semester ?? '—'}`}
                                            meta={[
                                                { icon: 'money', text: `₱${Number(release.amount ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` },
                                            ]}
                                            actions={(
                                                <Link
                                                    href={route('staff.releases.index')}
                                                    className="inline-flex flex-1 items-center justify-center px-3 py-2 rounded-lg text-xs font-semibold border border-slate-200 text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B] transition-colors"
                                                >
                                                    Open releases
                                                </Link>
                                            )}
                                        />
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </section>
            </StaffLayout>
        </>
    );
}
