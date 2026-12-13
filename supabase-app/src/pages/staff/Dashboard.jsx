import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import StaffLayout from '@/layouts/StaffLayout';
import {
    fetchApplicantsByUser,
    fetchAllReleasesWithStudent,
    fetchDocumentRows,
    fetchOpenDocumentRequests,
    fetchStaffApplications,
    fetchUpcomingActivities,
} from '@/lib/data';
import { formatDate } from '@/lib/format';
import { RecordCard } from '@/components/RecordCard';
import PageSkeleton from '@/components/PageSkeleton';
import { FormError } from '@/components/Form';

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
        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${cfg[status] ?? 'bg-slate-100 text-slate-600'}`}>
            {labels[status] ?? status}
        </span>
    );
}

function studentName(app, applicants) {
    const applicant = app.user_id ? applicants[app.user_id] : null;
    if (applicant) return `${applicant.last_name}, ${applicant.given_name}`;
    return app.student?.full_name ?? '—';
}

function StatCard({ label, value, tone = 'navy', hint }) {
    const tones = {
        navy:    'bg-white border-slate-200 text-[#0E254B]',
        blue:    'bg-blue-50 border-blue-200 text-blue-800',
        amber:   'bg-amber-50 border-amber-200 text-amber-800',
        green:   'bg-green-50 border-green-200 text-green-800',
        red:     'bg-red-50 border-red-200 text-red-800',
        orange:  'bg-orange-50 border-orange-200 text-orange-800',
        slate:   'bg-white border-slate-200 text-slate-700',
        emerald: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    };
    return (
        <div className={`rounded-xl border p-4 shadow-sm ${tones[tone]}`}>
            <div className="text-2xl font-extrabold leading-none sm:text-3xl">{value}</div>
            <div className="mt-1.5 text-xs font-medium opacity-75">{label}</div>
            {hint && <div className="mt-1 text-[11px] opacity-60">{hint}</div>}
        </div>
    );
}

export default function StaffDashboard() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [applications, setApplications] = useState([]);
    const [applicants, setApplicants] = useState({});
    const [documents, setDocuments] = useState([]);
    const [requests, setRequests] = useState([]);
    const [activities, setActivities] = useState([]);
    const [releases, setReleases] = useState([]);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const [apps, docs, openRequests, serviceActivities, recentReleases] = await Promise.all([
                    fetchStaffApplications(),
                    fetchDocumentRows(),
                    fetchOpenDocumentRequests(),
                    fetchUpcomingActivities(4),
                    fetchAllReleasesWithStudent(4),
                ]);
                if (!active) return;
                // Archived applications and their documents stay out of the stats.
                const activeApps = apps.filter((app) => !app.is_archived);
                const activeAppIds = new Set(activeApps.map((app) => app.id));
                const userIds = [...new Set(activeApps.map((app) => app.user_id))];
                const people = await fetchApplicantsByUser(userIds);
                if (!active) return;
                setApplications(activeApps);
                setApplicants(people);
                setDocuments(docs.filter((doc) => activeAppIds.has(doc.application_id)));
                setRequests(openRequests.filter((row) => activeAppIds.has(row.application_id)));
                setActivities(serviceActivities);
                setReleases(recentReleases);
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

    const counts = useMemo(() => {
        const byStatus = {};
        applications.forEach((app) => {
            byStatus[app.status] = (byStatus[app.status] ?? 0) + 1;
        });
        return byStatus;
    }, [applications]);

    const pendingDocuments = documents.filter((doc) => ['submitted', 'under_verification'].includes(doc.document_status)).length;

    if (loading) {
        return (
            <StaffLayout title="Staff Dashboard" subtitle="Application processing, requirements, beneficiaries and releases at a glance.">
                <PageSkeleton rows={4} />
            </StaffLayout>
        );
    }

    const total = applications.length;
    const c = counts;
    const recentApplications = applications.slice(0, 6);
    const releasedTotal = releases
        .filter((row) => ['released', 'claimed'].includes(row.status))
        .reduce((sum, row) => sum + Number(row.amount ?? 0), 0);
    const beneficiaries = c.approved ?? 0;
    const renewalsPending = applications.filter((app) => app.application_type === 'renewal' && ['submitted', 'under_review'].includes(app.status)).length;

    return (
        <StaffLayout
            title="Staff Dashboard"
            subtitle="Application processing, requirements, beneficiaries and releases at a glance."
        >
            <FormError>{error}</FormError>

            {/* Application stats */}
            <section>
                <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Applications</h2>
                    <Link to="/staff/applications" className="text-xs font-semibold text-[#0E254B] hover:underline">
                        View all →
                    </Link>
                </div>
                <div className="stat-strip grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-7">
                    <StatCard label="Total" value={total} tone="navy" />
                    <StatCard label="Submitted" value={c.submitted ?? 0} tone="blue" />
                    <StatCard label="Under Review" value={c.under_review ?? 0} tone="amber" />
                    <StatCard label="Approved" value={c.approved ?? 0} tone="green" />
                    <StatCard label="Rejected" value={c.rejected ?? 0} tone="red" />
                    <StatCard label="Incomplete" value={c.incomplete ?? 0} tone="orange" />
                    <StatCard label="Draft" value={c.draft ?? 0} tone="slate" />
                </div>
            </section>

            {/* Operational summary */}
            <section className="stat-strip grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
                <Link to="/staff/documents" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-colors hover:border-[#0E254B]/30">
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Documents to verify</p>
                    <p className="mt-1 text-2xl font-extrabold text-[#0E254B]">{pendingDocuments}</p>
                    <p className="mt-1 text-xs text-slate-500">{requests.length} open document request(s)</p>
                </Link>
                <Link to="/staff/applications" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-colors hover:border-[#0E254B]/30">
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Active beneficiaries</p>
                    <p className="mt-1 text-2xl font-extrabold text-emerald-700">{beneficiaries}</p>
                    <p className="mt-1 text-xs text-slate-500">{renewalsPending} renewal(s) awaiting action</p>
                </Link>
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Assistance released</p>
                    <p className="mt-1 text-2xl font-extrabold text-[#0E254B]">
                        ₱{releasedTotal.toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">{releases.length} recent release record(s)</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Upcoming service activities</p>
                    <p className="mt-1 text-2xl font-extrabold text-[#0E254B]">{activities.length}</p>
                    <p className="mt-1 text-xs text-slate-500">Assign and verify student participation</p>
                </div>
            </section>

            {/* Recent applications */}
            <section>
                <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Recent Applications</h2>
                </div>
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    <div className="space-y-3 p-3 md:hidden">
                        {recentApplications.length === 0 ? (
                            <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-400">No applications yet.</p>
                        ) : recentApplications.map((app) => {
                            const status = STATUS_CARD[app.status];
                            const applicant = applicants[app.user_id];
                            return (
                                <RecordCard
                                    key={app.id}
                                    code={app.reference_no ?? '—'}
                                    codeIcon="document"
                                    status={status?.label ?? app.status}
                                    statusClass={status?.cls ?? 'bg-slate-100 text-slate-600'}
                                    title={studentName(app, applicants)}
                                    subtitle={[app.application_type === 'renewal' ? 'Renewal' : 'New application', applicant?.barangay].filter(Boolean).join(' · ')}
                                    meta={[
                                        { icon: 'calendar', text: app.submitted_at ? formatDate(app.submitted_at, { month: 'short', day: 'numeric', year: 'numeric' }) : 'Not yet submitted' },
                                    ]}
                                    actions={(
                                        <Link
                                            to={`/staff/applications/${app.id}`}
                                            className="inline-flex flex-1 items-center justify-center rounded-lg bg-[#0E254B] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1a3a6b]"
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
                                <tr className="border-b border-slate-200 bg-slate-50">
                                    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Reference No.</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Student Name</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Type</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Barangay</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Status</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Submitted</th>
                                    <th className="px-5 py-3" />
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {recentApplications.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-400">No applications yet.</td>
                                    </tr>
                                ) : recentApplications.map((app) => (
                                    <tr key={app.id} className="transition-colors hover:bg-slate-50">
                                        <td data-label="Reference" className="px-5 py-3 font-mono text-xs text-slate-700">{app.reference_no}</td>
                                        <td data-label="Student" className="px-5 py-3 font-medium text-slate-800">{studentName(app, applicants)}</td>
                                        <td data-label="Type" className="px-5 py-3 capitalize text-slate-600">{app.application_type}</td>
                                        <td data-label="Barangay" className="px-5 py-3 text-slate-600">{applicants[app.user_id]?.barangay ?? '—'}</td>
                                        <td data-label="Status" className="px-5 py-3"><StatusBadge status={app.status} /></td>
                                        <td data-label="Submitted" className="px-5 py-3 text-slate-500">
                                            {app.submitted_at ? new Date(app.submitted_at).toLocaleDateString('en-PH') : '—'}
                                        </td>
                                        <td data-label="Actions" className="px-5 py-3">
                                            <Link
                                                to={`/staff/applications/${app.id}`}
                                                className="inline-flex items-center rounded-lg bg-[#0E254B] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1a3a6b]"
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
            <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                <div>
                    <div className="mb-3 flex items-center justify-between">
                        <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Upcoming Service Activities</h2>
                    </div>
                    {activities.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-10 text-center text-sm text-slate-400">No planned activities.</div>
                    ) : (
                        <div className="space-y-3">
                            {activities.map((activity) => (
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
                                    ]}
                                />
                            ))}
                        </div>
                    )}
                </div>

                <div>
                    <div className="mb-3 flex items-center justify-between">
                        <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Recent Releases</h2>
                    </div>
                    {releases.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-10 text-center text-sm text-slate-400">No releases recorded.</div>
                    ) : (
                        <div className="space-y-3">
                            {releases.map((release) => {
                                const status = RELEASE_CARD[release.status];
                                return (
                                    <RecordCard
                                        key={release.id}
                                        code={`REL-${String(release.id).padStart(4, '0')}`}
                                        codeIcon="money"
                                        status={status?.label ?? release.status}
                                        statusClass={status?.cls ?? 'bg-slate-100 text-slate-600'}
                                        accent={release.status === 'scheduled'}
                                        title={release.student?.full_name ?? '—'}
                                        subtitle={`${release.school_year ?? '—'} · ${release.semester ?? '—'}`}
                                        meta={[
                                            { icon: 'money', text: `₱${Number(release.amount ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` },
                                        ]}
                                    />
                                );
                            })}
                        </div>
                    )}
                </div>
            </section>
        </StaffLayout>
    );
}
