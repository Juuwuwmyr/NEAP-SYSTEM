import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import AdminLayout from '@/layouts/AdminLayout';
import { useAuth } from '@/context/AuthContext';
import {
    fetchAllAnnouncements,
    fetchAllProfiles,
    fetchAllReleases,
    fetchDocumentRows,
    fetchOpenDocumentRequests,
    fetchSettings,
    fetchStaffApplications,
} from '@/lib/data';
import { RecordCard } from '@/components/RecordCard';
import PageSkeleton from '@/components/PageSkeleton';

const STATUS_CARD = {
    draft:        { label: 'Draft',        cls: 'bg-slate-100 text-slate-600' },
    submitted:    { label: 'Submitted',    cls: 'bg-blue-50 text-blue-700' },
    under_review: { label: 'Under Review', cls: 'bg-amber-50 text-amber-700' },
    approved:     { label: 'Approved',     cls: 'bg-emerald-50 text-emerald-700' },
    rejected:     { label: 'Rejected',     cls: 'bg-red-50 text-red-700' },
    incomplete:   { label: 'Incomplete',   cls: 'bg-orange-50 text-orange-700' },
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

const CATEGORY_STYLES = {
    important: 'bg-red-100 text-red-700',
    reminder: 'bg-blue-100 text-blue-700',
    info: 'bg-slate-100 text-slate-600',
};

function StatCard({ label, value, hint, accent = 'text-[#0E254B]', to }) {
    const inner = (
        <div className="h-full rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-slate-300 sm:p-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">{label}</p>
            <p className={`mt-2 text-2xl font-extrabold leading-none sm:text-3xl ${accent}`}>{value}</p>
            {hint && <p className="mt-1.5 text-xs text-slate-400">{hint}</p>}
        </div>
    );

    return to ? <Link to={to} className="block">{inner}</Link> : inner;
}

const OPERATIONS = [
    {
        label: 'Applications',
        desc: 'Review, evaluate and release decisions.',
        to: '/staff/applications',
        icon: 'M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z',
    },
    {
        label: 'Documents',
        desc: 'Verify camera-captured requirements.',
        to: '/staff/documents',
        icon: 'M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z',
    },
    {
        label: 'User Accounts',
        desc: 'Students, staff and administrators.',
        to: '/admin/users',
        icon: 'M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z',
    },
    {
        label: 'Announcements',
        desc: 'Publish updates to the portal.',
        to: '/admin/announcements',
        icon: 'M10.34 15.84c-.688-.06-1.386-.09-2.09-.09H7.5a4.5 4.5 0 1 1 0-9h.75c.704 0 1.402-.03 2.09-.09m0 9.18c.253.962.584 1.892.985 2.783.247.55.06 1.21-.463 1.511l-.657.38c-.551.318-1.26.117-1.527-.461a20.845 20.845 0 0 1-1.44-4.282m3.102.069a18.03 18.03 0 0 1-.59-4.59c0-1.586.205-3.124.59-4.59m0 9.18a23.848 23.848 0 0 1 8.835 2.535M10.34 6.66a23.847 23.847 0 0 0 8.835-2.535m0 0A23.74 23.74 0 0 0 18.795 3m.38 1.125a23.91 23.91 0 0 1 1.014 5.395m-1.014 8.855c-.118.38-.245.754-.38 1.125m.38-1.125a23.91 23.91 0 0 0 1.014-5.395m0-3.46c.495.413.811 1.035.811 1.73 0 .695-.316 1.317-.811 1.73m0-3.46a24.347 24.347 0 0 1 0 3.46',
    },
    {
        label: 'Settings',
        desc: 'Academic period, benefits and deadline.',
        to: '/admin/settings',
        icon: 'M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z',
    },
];

function studentName(app) {
    return app.student?.full_name ?? '—';
}

export default function AdminDashboard() {
    const { fullName } = useAuth();
    const [loading, setLoading] = useState(true);
    const [applications, setApplications] = useState([]);
    const [profiles, setProfiles] = useState([]);
    const [announcements, setAnnouncements] = useState([]);
    const [documents, setDocuments] = useState([]);
    const [requests, setRequests] = useState([]);
    const [releases, setReleases] = useState([]);
    const [settings, setSettings] = useState({});

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const [apps, people, news, docs, openRequests, money, config] = await Promise.all([
                    fetchStaffApplications(),
                    fetchAllProfiles(),
                    fetchAllAnnouncements(),
                    fetchDocumentRows(),
                    fetchOpenDocumentRequests(),
                    fetchAllReleases(),
                    fetchSettings(),
                ]);
                if (!active) return;
                // Archived records are soft-hidden; keep them out of the stats.
                const activeApps = apps.filter((app) => !app.is_archived);
                const activeAppIds = new Set(activeApps.map((app) => app.id));
                setApplications(activeApps);
                setProfiles(people.filter((person) => !person.is_archived));
                setAnnouncements(news.filter((item) => !item.is_archived));
                setDocuments(docs.filter((doc) => activeAppIds.has(doc.application_id)));
                setRequests(openRequests.filter((row) => activeAppIds.has(row.application_id)));
                setReleases(money);
                setSettings(config);
            } catch {
                // Individual sections fail silently; the dashboard still renders.
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, []);

    const c = useMemo(() => {
        const byStatus = {};
        applications.forEach((app) => {
            byStatus[app.status] = (byStatus[app.status] ?? 0) + 1;
        });
        return byStatus;
    }, [applications]);

    const u = useMemo(() => {
        const byRole = {};
        profiles.forEach((person) => {
            byRole[person.role] = (byRole[person.role] ?? 0) + 1;
        });
        return byRole;
    }, [profiles]);

    if (loading) {
        return (
            <AdminLayout title="Admin Console" subtitle="System-wide view of applications, accounts, announcements and scholarship settings.">
                <PageSkeleton rows={4} />
            </AdminLayout>
        );
    }

    const totalApplications = applications.length;
    const totalUsers = profiles.length;
    const studentCount = u.student ?? 0;
    const staffCount = u.staff ?? 0;
    const adminCount = u.admin ?? 0;

    const released = releases
        .filter((row) => ['released', 'claimed'].includes(row.status))
        .reduce((sum, row) => sum + Number(row.amount ?? 0), 0);
    const money = `₱${released.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const deadline = settings.application_deadline ? new Date(`${settings.application_deadline}T00:00:00`) : null;
    const deadlineText = deadline
        ? deadline.toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' })
        : '—';

    const documentsToVerify = documents.filter((doc) => ['submitted', 'under_verification'].includes(doc.document_status)).length;
    const inactiveUsers = profiles.filter((person) => person.is_active === false).length;
    const recentApplications = applications.slice(0, 5);
    const latestAnnouncements = announcements.slice(0, 4);

    return (
        <AdminLayout
            title="Admin Console"
            subtitle="System-wide view of applications, accounts, announcements and scholarship settings."
        >
            {/* Academic period banner */}
            <div className="page-hero relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0E254B] via-[#12305e] to-[#1b4079] p-5 text-white sm:p-6">
                <div className="pointer-events-none absolute -right-14 -top-16 h-52 w-52 rounded-full bg-white/[0.05]" />
                <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-blue-200/80">Active Academic Period</p>
                        <p className="mt-1 text-2xl font-extrabold">AY {settings.academic_year ?? '—'} · {settings.semester ?? '—'}</p>
                        <p className="mt-1 text-sm text-blue-100/70">
                            Application deadline: <span className="font-semibold text-white">{deadlineText}</span>
                            <span className="mx-2 text-blue-200/40">•</span>
                            Signed in as <span className="font-semibold text-white">{fullName || 'Admin'}</span>
                        </p>
                    </div>
                    <Link
                        to="/admin/announcements"
                        className="inline-flex items-center gap-2 self-start rounded-xl border border-white/15 bg-white/10 px-4 py-2 text-sm font-semibold transition-colors hover:bg-white/20 sm:self-auto"
                    >
                        <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M10.34 15.84c-.688-.06-1.386-.09-2.09-.09H7.5a4.5 4.5 0 1 1 0-9h.75c.704 0 1.402-.03 2.09-.09m0 9.18c.253.962.584 1.892.985 2.783.247.55.06 1.21-.463 1.511l-.657.38c-.551.318-1.26.117-1.527-.461a20.845 20.845 0 0 1-1.44-4.282m3.102.069a18.03 18.03 0 0 1-.59-4.59c0-1.586.205-3.124.59-4.59m0 9.18a23.848 23.848 0 0 1 8.835 2.535M10.34 6.66a23.847 23.847 0 0 0 8.835-2.535m0 0A23.74 23.74 0 0 0 18.795 3m.38 1.125a23.91 23.91 0 0 1 1.014 5.395m-1.014 8.855c-.118.38-.245.754-.38 1.125m.38-1.125a23.91 23.91 0 0 0 1.014-5.395m0-3.46c.495.413.811 1.035.811 1.73 0 .695-.316 1.317-.811 1.73m0-3.46a24.347 24.347 0 0 1 0 3.46" />
                        </svg>
                        Manage Announcements
                    </Link>
                </div>
            </div>

            {/* Application overview */}
            <section>
                <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500">Application Overview</h2>
                <div className="stat-strip grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                    <StatCard label="Total" value={totalApplications} hint="all applications" />
                    <StatCard label="Under Review" value={c.under_review ?? 0} hint="awaiting evaluation" accent="text-amber-600" />
                    <StatCard label="Approved" value={c.approved ?? 0} hint="active scholars" accent="text-green-700" />
                    <StatCard label="Rejected" value={c.rejected ?? 0} hint="not qualified" accent="text-red-600" />
                </div>
            </section>

            {/* Operations snapshot */}
            <section>
                <div className="stat-strip grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
                    <StatCard label="User Accounts" value={totalUsers} hint={`${studentCount} students · ${staffCount} staff · ${adminCount} admin`} to="/admin/users" />
                    <StatCard label="Documents to Verify" value={documentsToVerify} hint="received, pending verification" accent="text-amber-600" to="/staff/documents" />
                    <StatCard label="Assistance Released" value={money} hint="released and claimed" accent="text-[#14532d]" />
                    <StatCard label="Open Requests" value={requests.length} hint={`${inactiveUsers} deactivated account(s)`} accent="text-[#C92A2A]" to="/staff/documents" />
                </div>
            </section>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 sm:gap-6">
                {/* Recent applications */}
                <section className="lg:col-span-2">
                    <div className="mb-3 flex items-center justify-between">
                        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">Recent Applications</h2>
                        <Link to="/staff/applications" className="text-sm font-semibold text-[#0E254B] hover:underline">
                            View all →
                        </Link>
                    </div>
                    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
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
                                        subtitle={[app.application_type === 'renewal' ? 'Renewal' : 'New application'].filter(Boolean).join(' · ')}
                                        meta={[
                                            { icon: 'calendar', text: app.submitted_at ? new Date(app.submitted_at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Not yet submitted' },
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
                                        <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Reference</th>
                                        <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Student</th>
                                        <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Status</th>
                                        <th className="px-4 py-3" />
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {recentApplications.length === 0 ? (
                                        <tr>
                                            <td colSpan={4} className="px-4 py-10 text-center text-sm text-slate-400">No applications yet.</td>
                                        </tr>
                                    ) : recentApplications.map((app) => (
                                        <tr key={app.id} className="transition-colors hover:bg-slate-50">
                                            <td data-label="Reference" className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-700">{app.reference_no ?? '—'}</td>
                                            <td data-label="Student" className="px-4 py-3 font-medium text-slate-800">{studentName(app)}</td>
                                            <td data-label="Status" className="px-4 py-3"><StatusBadge status={app.status} /></td>
                                            <td data-label="Actions" className="px-4 py-3 text-right">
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

                {/* Announcements feed */}
                <section>
                    <div className="mb-3 flex items-center justify-between">
                        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">Latest Announcements</h2>
                        <Link to="/admin/announcements" className="text-sm font-semibold text-[#0E254B] hover:underline">
                            Manage →
                        </Link>
                    </div>
                    <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                        {latestAnnouncements.length === 0 ? (
                            <p className="px-5 py-10 text-center text-sm text-slate-400">No announcements yet.</p>
                        ) : latestAnnouncements.map((a) => (
                            <div key={a.id} className="px-5 py-4">
                                <div className="mb-1 flex items-center gap-2">
                                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${CATEGORY_STYLES[a.category] ?? CATEGORY_STYLES.info}`}>
                                        {a.category}
                                    </span>
                                    {!a.is_published && (
                                        <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                                            Hidden
                                        </span>
                                    )}
                                </div>
                                <p className="text-sm font-semibold leading-snug text-[#0E254B]">{a.title}</p>
                                <p className="mt-1 line-clamp-2 text-xs text-slate-500">{a.body}</p>
                                <p className="mt-1.5 text-[11px] text-slate-400">
                                    {new Date(a.published_at ?? a.created_at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })}
                                </p>
                            </div>
                        ))}
                    </div>
                </section>
            </div>

            {/* Operations launcher */}
            <section>
                <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500">NEAP Operations</h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-5">
                    {OPERATIONS.map((op) => (
                        <Link
                            key={op.label}
                            to={op.to}
                            className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:border-[#0E254B]/30 hover:shadow-md"
                        >
                            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#0E254B]/[0.07] text-[#0E254B] transition-colors group-hover:bg-[#0E254B] group-hover:text-white">
                                <svg className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d={op.icon} />
                                </svg>
                            </span>
                            <p className="mt-2.5 text-sm font-bold text-slate-800">{op.label}</p>
                            <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{op.desc}</p>
                        </Link>
                    ))}
                </div>
            </section>
        </AdminLayout>
    );
}
