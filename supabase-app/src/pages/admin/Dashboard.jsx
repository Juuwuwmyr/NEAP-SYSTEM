import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import AdminLayout from '@/layouts/AdminLayout';
import {
    fetchAllAnnouncements,
    fetchAllProfiles,
    fetchAllReleases,
    fetchDocumentRows,
    fetchRecentActivity,
    fetchSettings,
    fetchStaffApplications,
} from '@/lib/data';
import { APPLICATION_STATUS, formatDate, formatDateTime, formatMoney, humanize } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { EmptyState, StatusChip } from '@/components/ui';
import PageSkeleton from '@/components/PageSkeleton';
import { FormError } from '@/components/Form';

const ROLE_STYLE = {
    student: 'bg-slate-100 text-slate-600',
    staff: 'bg-blue-50 text-blue-700',
    admin: 'bg-red-50 text-red-700',
};

const OPERATIONS = [
    { to: '/staff/applications', label: 'Applications', desc: 'Review, evaluate and decide on submissions.', icon: ICONS.clipboard },
    { to: '/staff/documents', label: 'Document verification', desc: 'Verify captured requirements and request corrections.', icon: ICONS.shield },
    { to: '/admin/users', label: 'User accounts', desc: 'Manage roles, access and Student IDs / LRN.', icon: ICONS.users },
    { to: '/admin/announcements', label: 'Announcements', desc: 'Publish updates to the student portal.', icon: ICONS.megaphone },
    { to: '/admin/settings', label: 'Scholarship settings', desc: 'Academic period, deadline and benefit details.', icon: ICONS.cog },
    { to: '/admin/activity-logs', label: 'Activity logs', desc: 'Append-only audit trail of every action.', icon: ICONS.chart },
];

function StatCard({ label, value, hint, href, accent = 'text-[#0E254B]' }) {
    const inner = (
        <div className="h-full rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-slate-300">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">{label}</p>
            <p className={`mt-2 text-2xl font-extrabold leading-none sm:text-3xl ${accent}`}>{value}</p>
            {hint && <p className="mt-1.5 text-xs text-slate-400">{hint}</p>}
        </div>
    );
    return href ? <Link to={href} className="block">{inner}</Link> : inner;
}

export default function AdminDashboard() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [profiles, setProfiles] = useState([]);
    const [applications, setApplications] = useState([]);
    const [documents, setDocuments] = useState([]);
    const [releases, setReleases] = useState([]);
    const [announcements, setAnnouncements] = useState([]);
    const [activity, setActivity] = useState([]);
    const [settings, setSettings] = useState({});

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const [people, apps, docs, rels, news, logs, config] = await Promise.all([
                    fetchAllProfiles(),
                    fetchStaffApplications(),
                    fetchDocumentRows(),
                    fetchAllReleases(),
                    fetchAllAnnouncements(),
                    fetchRecentActivity(8),
                    fetchSettings(),
                ]);
                if (!active) return;
                setProfiles(people);
                setApplications(apps);
                setDocuments(docs);
                setReleases(rels);
                setAnnouncements(news);
                setActivity(logs);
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

    const stats = useMemo(() => {
        const users = { student: 0, staff: 0, admin: 0, inactive: 0 };
        profiles.forEach((person) => {
            users[person.role] = (users[person.role] ?? 0) + 1;
            if (!person.is_active) users.inactive += 1;
        });

        const apps = { total: applications.length, under_review: 0, approved: 0, submitted: 0 };
        applications.forEach((app) => {
            if (app.status === 'under_review') apps.under_review += 1;
            if (app.status === 'approved') apps.approved += 1;
            if (app.status === 'submitted') apps.submitted += 1;
        });

        const pendingDocs = documents.filter(
            (doc) => doc.document_status === 'submitted' || doc.document_status === 'under_verification'
        ).length;

        const released = releases
            .filter((release) => release.status === 'released' || release.status === 'claimed')
            .reduce((sum, release) => sum + Number(release.amount ?? 0), 0);

        return { users, apps, pendingDocs, released };
    }, [profiles, applications, documents, releases]);

    const recentApplications = applications.slice(0, 5);
    const recentPeople = profiles.slice(0, 5);
    const latestNews = announcements.slice(0, 3);

    if (loading) {
        return (
            <AdminLayout title="Admin Console" subtitle="System-wide overview of the NEAP portal.">
                <PageSkeleton rows={5} />
            </AdminLayout>
        );
    }

    return (
        <AdminLayout
            title="Admin Console"
            subtitle="System-wide view of applications, accounts, announcements and scholarship settings."
        >
            <div className="w-full space-y-5">
                <FormError>{error}</FormError>

                <div className="page-hero relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0E254B] via-[#12305e] to-[#1b4079] p-5 text-white sm:p-6">
                    <div className="pointer-events-none absolute -right-14 -top-16 h-52 w-52 rounded-full bg-white/[0.05]" />
                    <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-blue-200/80">Active academic period</p>
                            <p className="mt-1 text-2xl font-extrabold">AY {settings.academic_year ?? '—'} · {settings.semester ?? '—'}</p>
                            <p className="mt-1 text-sm text-blue-100/70">
                                Application deadline:{' '}
                                <span className="font-semibold text-white">
                                    {settings.application_deadline ? formatDate(settings.application_deadline) : 'Not set'}
                                </span>
                                <span className="mx-2 text-blue-200/40">•</span>
                                {stats.apps.under_review} application(s) under review
                            </p>
                        </div>
                        <Link
                            to="/admin/settings"
                            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-xl bg-white/10 px-4 py-2.5 text-xs font-bold text-white ring-1 ring-white/20 transition-colors hover:bg-white/20 sm:self-auto"
                        >
                            <Icon path={ICONS.cog} className="h-4 w-4" /> Manage settings
                        </Link>
                    </div>
                </div>

                <section className="stat-strip grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
                    <StatCard label="Students" value={stats.users.student ?? 0} hint={`${stats.users.inactive} inactive account(s)`} href="/admin/users" />
                    <StatCard label="Staff" value={stats.users.staff ?? 0} hint="Application processors" href="/admin/users" />
                    <StatCard label="Admins" value={stats.users.admin ?? 0} hint="Full system access" href="/admin/users" />
                    <StatCard label="Applications" value={stats.apps.total} hint={`${stats.apps.submitted} awaiting acceptance`} href="/staff/applications" />
                    <StatCard label="Documents to verify" value={stats.pendingDocs} hint="Captured by students" href="/staff/documents" accent="text-amber-700" />
                    <StatCard label="Assistance released" value={formatMoney(stats.released)} hint={`${releases.length} release record(s)`} accent="text-emerald-700" />
                </section>

                <section>
                    <h2 className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Operations</h2>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {OPERATIONS.map((operation) => (
                            <Link
                                key={operation.to}
                                to={operation.to}
                                className="group flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-[#0E254B]/30"
                            >
                                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0E254B]/5 text-[#0E254B] ring-1 ring-[#0E254B]/10">
                                    <Icon path={operation.icon} className="h-5 w-5" />
                                </span>
                                <span className="min-w-0">
                                    <span className="block text-sm font-extrabold text-[#0E254B] group-hover:underline">{operation.label}</span>
                                    <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">{operation.desc}</span>
                                </span>
                            </Link>
                        ))}
                    </div>
                </section>

                <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                    <section>
                        <div className="mb-3 flex items-center justify-between">
                            <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Recent applications</h2>
                            <Link to="/staff/applications" className="text-xs font-semibold text-[#0E254B] hover:underline">View all →</Link>
                        </div>
                        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                            {recentApplications.length === 0 ? (
                                <div className="px-4 py-10"><EmptyState title="No applications yet" /></div>
                            ) : (
                                <ul className="divide-y divide-slate-100">
                                    {recentApplications.map((app) => {
                                        const status = APPLICATION_STATUS[app.status] ?? APPLICATION_STATUS.draft;
                                        return (
                                            <li key={app.id}>
                                                <Link to={`/staff/applications/${app.id}`} className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-slate-50">
                                                    <div className="min-w-0">
                                                        <p className="truncate text-sm font-semibold text-slate-800">{app.student?.full_name ?? '—'}</p>
                                                        <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                                                            {app.reference_no} · {app.application_type === 'renewal' ? 'Renewal' : 'New'}
                                                        </p>
                                                    </div>
                                                    <StatusChip label={status.label} cls={status.cls} />
                                                </Link>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </div>
                    </section>

                    <section>
                        <div className="mb-3 flex items-center justify-between">
                            <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Recent activity</h2>
                            <Link to="/admin/activity-logs" className="text-xs font-semibold text-[#0E254B] hover:underline">Open audit log →</Link>
                        </div>
                        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                            {activity.length === 0 ? (
                                <div className="px-4 py-10"><EmptyState title="No activity recorded" /></div>
                            ) : (
                                <ul className="divide-y divide-slate-100">
                                    {activity.map((entry) => (
                                        <li key={entry.id} className="px-4 py-3">
                                            <p className="text-[13px] font-medium leading-snug text-slate-700">{entry.description}</p>
                                            <p className="mt-1 text-[11px] text-slate-400">
                                                {entry.user_name ?? 'System'} · {humanize(entry.category)} · {formatDateTime(entry.created_at)}
                                            </p>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </section>
                </div>

                <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
                    <section>
                        <div className="mb-3 flex items-center justify-between">
                            <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Newest accounts</h2>
                            <Link to="/admin/users" className="text-xs font-semibold text-[#0E254B] hover:underline">Manage users →</Link>
                        </div>
                        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                            {recentPeople.length === 0 ? (
                                <div className="px-4 py-10"><EmptyState title="No accounts yet" /></div>
                            ) : (
                                <ul className="divide-y divide-slate-100">
                                    {recentPeople.map((person) => (
                                        <li key={person.id} className="flex items-center justify-between gap-3 px-4 py-3">
                                            <div className="min-w-0">
                                                <p className="truncate text-sm font-semibold text-slate-800">{person.full_name}</p>
                                                <p className="truncate text-[11px] text-slate-400">{person.email}</p>
                                            </div>
                                            <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10.5px] font-bold capitalize ${ROLE_STYLE[person.role] ?? ROLE_STYLE.student}`}>
                                                {person.role}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </section>

                    <section>
                        <div className="mb-3 flex items-center justify-between">
                            <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Latest announcements</h2>
                            <Link to="/admin/announcements" className="text-xs font-semibold text-[#0E254B] hover:underline">Manage →</Link>
                        </div>
                        <div className="space-y-3">
                            {latestNews.length === 0 ? (
                                <EmptyState title="No announcements" message="Publish an update so students see it in their notifications." />
                            ) : latestNews.map((news) => (
                                <div key={news.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                                    <div className="flex items-start justify-between gap-3">
                                        <p className="text-sm font-bold text-[#0E254B]">{news.title}</p>
                                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                                            news.is_published ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                                        }`}>
                                            {news.is_published ? 'Published' : 'Draft'}
                                        </span>
                                    </div>
                                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">{news.body}</p>
                                    <p className="mt-2 text-[11px] text-slate-400">
                                        {news.published_at ? formatDate(news.published_at) : 'Not published'} · {humanize(news.category)}
                                    </p>
                                </div>
                            ))}
                        </div>
                    </section>
                </div>
            </div>
        </AdminLayout>
    );
}
