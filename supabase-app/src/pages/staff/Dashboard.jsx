import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import StaffLayout from '@/layouts/StaffLayout';
import { useAuth } from '@/context/AuthContext';
import {
    fetchApplicantsByUser,
    fetchAllReleasesWithStudent,
    fetchDocumentRows,
    fetchOpenDocumentRequests,
    fetchSettings,
    fetchStaffApplications,
    fetchUpcomingActivities,
} from '@/lib/data';
import { formatDate } from '@/lib/format';
import { RecordCard } from '@/components/RecordCard';
import PageSkeleton from '@/components/PageSkeleton';
import StatCard from '@/components/StatCard';
import { ICONS } from '@/components/icons';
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

export default function StaffDashboard() {
    const { fullName } = useAuth();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [applications, setApplications] = useState([]);
    const [applicants, setApplicants] = useState({});
    const [documents, setDocuments] = useState([]);
    const [requests, setRequests] = useState([]);
    const [activities, setActivities] = useState([]);
    const [releases, setReleases] = useState([]);
    const [settings, setSettings] = useState({});

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const [apps, docs, openRequests, serviceActivities, recentReleases, config] = await Promise.all([
                    fetchStaffApplications(),
                    fetchDocumentRows(),
                    fetchOpenDocumentRequests(),
                    fetchUpcomingActivities(4),
                    fetchAllReleasesWithStudent(4),
                    fetchSettings(),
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
                setSettings(config ?? {});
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

    // Hero figures (pictured layout).
    const academicYear = settings.academic_year ?? '2026–2027';
    const deadlineDate = settings.application_deadline ? new Date(`${settings.application_deadline}T00:00:00`) : null;
    const deadlineText = deadlineDate
        ? deadlineDate.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
        : '—';
    const daysLeft = deadlineDate ? Math.max(0, Math.ceil((deadlineDate - new Date()) / 86400000)) : null;
    const evaluated = (c.approved ?? 0) + (c.rejected ?? 0) + (c.incomplete ?? 0);
    const progressPct = total ? Math.round((evaluated / total) * 100) : 0;
    const staffName = fullName || 'NEAP Staff';
    const releasedText = `₱${releasedTotal.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;

    return (
        <StaffLayout
            title="Staff Dashboard"
            subtitle="Application processing, requirements, beneficiaries and releases at a glance."
        >
            <FormError>{error}</FormError>

            {/* Workspace hero */}
            <div className="page-hero relative mb-6 overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1F3F] via-[#0E254B] to-[#143D73] p-6 ring-1 ring-black/5 sm:p-8">
                <svg
                    className="pointer-events-none absolute -right-16 -top-28 h-80 w-80 text-[#F4B400]/25"
                    viewBox="0 0 200 200"
                    fill="none"
                    aria-hidden="true"
                >
                    <circle cx="140" cy="60" r="120" stroke="currentColor" strokeWidth="1.5" />
                    <circle cx="140" cy="60" r="84" stroke="currentColor" strokeWidth="1.2" opacity=".65" />
                </svg>
                <div className="pointer-events-none absolute -right-6 bottom-[-70px] h-48 w-48 rounded-full bg-white/[0.04]" />

                <div className="relative">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0">
                            <p className="mb-1.5 text-sm text-white/60">Welcome back, {staffName}</p>
                            <h2 className="text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-3xl">
                                Naujan Educational Assistance Program
                            </h2>
                        </div>
                        <div className="inline-flex items-center gap-2 rounded-xl border border-[#F4B400]/40 bg-[#F4B400]/[0.13] px-3 py-1.5 text-xs font-bold tracking-wide text-[#F8D77E] shadow-sm">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#F4B400]" />
                            AY {academicYear}
                        </div>
                    </div>

                    <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-white/70">
                        {c.under_review ?? 0} application{(c.under_review ?? 0) === 1 ? '' : 's'} under review and {pendingDocuments} document{pendingDocuments === 1 ? '' : 's'} waiting for verification.
                    </p>

                    <div className="mt-5 max-w-xl">
                        <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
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

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85 ring-1 ring-white/15">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
                            Under Review: {c.under_review ?? 0}
                        </span>
                        <span className="inline-block rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85 ring-1 ring-white/15">
                            Documents to verify: {pendingDocuments}
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85 ring-1 ring-white/15">
                            <svg className="h-3.5 w-3.5 text-white/55" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
                            </svg>
                            Deadline: {deadlineText}
                            {daysLeft !== null && (
                                <span className="text-white/45">· {daysLeft} day{daysLeft === 1 ? '' : 's'} left</span>
                            )}
                        </span>
                    </div>

                    <div className="mt-5 flex flex-col gap-4 border-t border-white/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-white/60">
                            <span className="inline-flex items-center gap-1.5">
                                <svg className="h-4 w-4 text-white/45" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" />
                                </svg>
                                Active beneficiaries
                                <span className="font-bold text-white">{beneficiaries}</span>
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <svg className="h-4 w-4 text-white/45" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18.75a60.07 60.07 0 0 1 15.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 0 1 3 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 0 0-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 0 1-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 0 0 3 15h-.75M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm3 0h.008v.008H18V10.5Zm-12 0h.008v.008H6V10.5Z" />
                                </svg>
                                Assistance released
                                <span className="font-bold text-white">{releasedText}</span>
                            </span>
                        </div>
                        <Link
                            to="/staff/applications"
                            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#C92A2A] px-7 py-3.5 text-base font-extrabold text-white shadow-lg shadow-black/10 transition-all hover:-translate-y-0.5 hover:bg-[#AD2121] sm:w-auto"
                        >
                            Review Applications
                            <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                            </svg>
                        </Link>
                    </div>
                </div>
            </div>

            {/* Application stats */}
            <section>
                <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Applications</h2>
                    <Link to="/staff/applications" className="text-xs font-semibold text-[#0E254B] hover:underline">
                        View all →
                    </Link>
                </div>
                <div className="stat-strip grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-7">
                    <StatCard label="Total" value={total} tone="navy" icon={ICONS.clipboard} />
                    <StatCard label="Submitted" value={c.submitted ?? 0} tone="blue" icon={ICONS.doc} />
                    <StatCard label="Under Review" value={c.under_review ?? 0} tone="amber" icon={ICONS.eye} />
                    <StatCard label="Approved" value={c.approved ?? 0} tone="green" icon={ICONS.check} />
                    <StatCard label="Rejected" value={c.rejected ?? 0} tone="red" icon={ICONS.x} />
                    <StatCard label="Incomplete" value={c.incomplete ?? 0} tone="orange" icon={ICONS.alert} />
                    <StatCard label="Draft" value={c.draft ?? 0} tone="slate" icon={ICONS.edit} />
                </div>
            </section>

            {/* Operational summary */}
            <section className="stat-strip grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                <StatCard
                    label="Documents to verify"
                    icon={ICONS.folder}
                    tone={pendingDocuments ? 'amber' : 'navy'}
                    value={pendingDocuments}
                    hint={`${requests.length} open document request(s)`}
                    to="/staff/documents"
                />
                <StatCard
                    label="Active beneficiaries"
                    icon={ICONS.users}
                    tone="green"
                    value={beneficiaries}
                    hint={`${renewalsPending} renewal(s) awaiting action`}
                    to="/staff/applications"
                />
                <StatCard
                    label="Assistance released"
                    icon={ICONS.money}
                    tone="navy"
                    value={`₱${releasedTotal.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`}
                    hint={`${releases.length} recent release record(s)`}
                />
                <StatCard
                    label="Upcoming service activities"
                    icon={ICONS.calendar}
                    tone="navy"
                    value={activities.length}
                    hint="Assign and verify student participation"
                />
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
