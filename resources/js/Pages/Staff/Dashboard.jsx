import { Head, Link } from '@inertiajs/react';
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
    const c = counts;
    const total = Object.values(c).reduce((a, b) => a + Number(b), 0);

    return (
        <>
            <Head title="Staff Dashboard – E-NEAP" />
            <StaffLayout
                title="Staff Dashboard"
                subtitle="Application processing, requirements, beneficiaries and releases at a glance."
                active="dashboard"
            >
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
