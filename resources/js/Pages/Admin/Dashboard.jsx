import { Head, Link } from '@inertiajs/react';
import AdminLayout from '@/Layouts/AdminLayout';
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

const CATEGORY_STYLES = {
    important: 'bg-red-100 text-red-700',
    reminder: 'bg-blue-100 text-blue-700',
    info: 'bg-slate-100 text-slate-600',
};

const OPERATIONS = [
    {
        label: 'Applications',
        desc: 'Review, evaluate and release decisions.',
        href: () => route('staff.applications'),
        icon: 'M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z',
    },
    {
        label: 'Beneficiaries',
        desc: 'Approved scholars and renewals.',
        href: () => route('staff.beneficiaries'),
        icon: 'M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z',
    },
    {
        label: 'Service Obligations',
        desc: 'Activities and student participation.',
        href: () => route('staff.service.index'),
        icon: 'M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    },
    {
        label: 'Scholarship Releases',
        desc: 'Record and track fund releases.',
        href: () => route('staff.releases.index'),
        icon: 'M2.25 18.75a60.07 60.07 0 0 1 15.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 0 1 3 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 0 0-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 0 1-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 0 0 3 15h-.75M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm3 0h.008v.008H18V10.5Zm-12 0h.008v.008H6V10.5Z',
    },
    {
        label: 'Reports',
        desc: 'Generate and export summary reports.',
        href: () => route('staff.reports.index'),
        icon: 'M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z',
    },
];

export default function AdminDashboard({ applicationCounts = {}, userCounts = {}, recentApplications = [], announcements = [], summary = {}, auth }) {
    const c = applicationCounts;
    const u = userCounts;

    const totalApplications = Object.values(c).reduce((a, b) => a + Number(b), 0);
    const totalUsers = Object.values(u).reduce((a, b) => a + Number(b), 0);
    const studentCount = u.student ?? 0;
    const staffCount = u.staff ?? 0;
    const adminCount = u.admin ?? 0;

    const released = Number(summary.released_total ?? 0);
    const money = `₱${released.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const deadline = summary.deadline ? new Date(summary.deadline) : null;
    const deadlineText = deadline
        ? deadline.toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' })
        : '—';

    // Hero figures (pictured layout).
    const adminName = auth?.user?.name ?? 'Admin';
    const evaluated = (c.approved ?? 0) + (c.rejected ?? 0) + (c.incomplete ?? 0);
    const progressPct = totalApplications ? Math.round((evaluated / totalApplications) * 100) : 0;
    const daysLeft = deadline ? Math.max(0, Math.ceil((deadline - new Date()) / 86400000)) : null;
    const periodLabel = `AY ${summary.academic_year ?? '—'}${summary.semester ? ` · ${summary.semester}` : ''}`;
    const documentsToVerify = summary.documents_to_verify ?? 0;

    return (
        <>
            <Head title="Admin Console – E-NEAP" />
            <AdminLayout
                title="Admin Console"
                subtitle="System-wide view of applications, accounts, announcements and scholarship settings."
                active="dashboard"
            >
                {/* Admin hero */}
                <div className="page-hero relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1F3F] via-[#0E254B] to-[#143D73] p-6 text-white ring-1 ring-black/5 sm:p-8">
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
                                <p className="text-white/60 text-sm mb-1.5">Welcome back, {adminName}</p>
                                <h2 className="text-white font-extrabold text-2xl sm:text-3xl leading-tight tracking-tight">
                                    Naujan Educational Assistance Program
                                </h2>
                            </div>
                            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#F4B400]/40 bg-[#F4B400]/[0.13] text-[#F8D77E] text-xs font-bold tracking-wide shadow-sm">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#F4B400]" />
                                {periodLabel}
                            </div>
                        </div>

                        <p className="text-white/70 text-sm mt-2.5 max-w-xl leading-relaxed">
                            {c.under_review ?? 0} application{(c.under_review ?? 0) === 1 ? '' : 's'} awaiting evaluation and {documentsToVerify} document{documentsToVerify === 1 ? '' : 's'} to verify.
                        </p>

                        <div className="mt-5 max-w-xl">
                            <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                                <span className="text-[#F8D77E]">{progressPct}%</span>
                                <span className="text-white/60">{evaluated} of {totalApplications} evaluated</span>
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
                                Documents to verify: {documentsToVerify}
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
                                    User accounts
                                    <span className="font-bold text-white">{totalUsers}</span>
                                    <span className="text-white/45">({studentCount} students · {staffCount} staff · {adminCount} admin)</span>
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                    <svg className="w-4 h-4 text-white/45" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18.75a60.07 60.07 0 0 1 15.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 0 1 3 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 0 0-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 0 1-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 0 0 3 15h-.75M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm3 0h.008v.008H18V10.5Zm-12 0h.008v.008H6V10.5Z" />
                                    </svg>
                                    Assistance released
                                    <span className="font-bold text-white">{money}</span>
                                </span>
                            </div>
                            <Link
                                href={route('staff.applications')}
                                className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-7 py-3.5 rounded-xl bg-[#C92A2A] hover:bg-[#AD2121] text-white text-base font-extrabold shadow-lg shadow-black/10 transition-all hover:-translate-y-0.5"
                            >
                                Open Applications
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                                </svg>
                            </Link>
                        </div>
                    </div>
                </div>

                {/* Application overview */}
                <section>
                    <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-3">Application Overview</h2>
                    <div className="stat-strip grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                        <StatCard label="Total" value={totalApplications} hint="all applications" icon={STAT_ICONS.clipboard} />
                        <StatCard label="Under Review" value={c.under_review ?? 0} hint="awaiting evaluation" tone="amber" icon={STAT_ICONS.eye} />
                        <StatCard label="Approved" value={c.approved ?? 0} hint="active scholars" tone="green" icon={STAT_ICONS.check} />
                        <StatCard label="Rejected" value={c.rejected ?? 0} hint="not qualified" tone="red" icon={STAT_ICONS.x} />
                    </div>
                </section>

                {/* Operations snapshot */}
                <section>
                    <div className="stat-strip grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                        <StatCard label="User Accounts" value={totalUsers} hint={`${studentCount} students · ${staffCount} staff · ${adminCount} admin`} icon={STAT_ICONS.users} href={route('admin.users')} />
                        <StatCard label="Documents to Verify" value={summary.documents_to_verify ?? 0} hint="received, pending verification" tone="amber" icon={STAT_ICONS.folder} href={route('staff.applications')} />
                        <StatCard label="Assistance Released" value={money} hint="released and claimed" tone="green" icon={STAT_ICONS.money} href={route('staff.releases.index')} />
                        <StatCard label="Open Requests" value={summary.open_requests ?? 0} hint={`${summary.inactive_users ?? 0} deactivated account(s)`} tone="red" icon={STAT_ICONS.alert} href={route('staff.applications')} />
                    </div>
                </section>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
                    {/* Recent applications */}
                    <section className="lg:col-span-2">
                        <div className="flex items-center justify-between mb-3">
                            <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wider">Recent Applications</h2>
                            <Link href={route('staff.applications')} className="text-sm font-semibold text-[#0E254B] hover:underline">
                                View all →
                            </Link>
                        </div>
                        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                            <div className="space-y-3 p-3 md:hidden">
                                {recentApplications.length === 0 ? (
                                    <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-400">No applications yet.</p>
                                ) : recentApplications.map((app) => {
                                    const profile = app.user?.applicant_profile;
                                    const name = profile
                                        ? `${profile.last_name}, ${profile.given_name}`
                                        : (app.user?.name ?? '—');
                                    const status = STATUS_CARD[app.status];
                                    return (
                                        <RecordCard
                                            key={app.id}
                                            code={app.reference_no ?? '—'}
                                            codeIcon="document"
                                            status={status?.label ?? app.status}
                                            statusClass={status?.cls ?? 'bg-slate-100 text-slate-600'}
                                            title={name}
                                            subtitle={[app.application_type === 'renewal' ? 'Renewal' : 'New application', profile?.barangay].filter(Boolean).join(' · ')}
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
                                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Reference</th>
                                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Student</th>
                                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                                            <th className="px-4 py-3"></th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {recentApplications.length === 0 ? (
                                            <tr>
                                                <td colSpan={4} className="px-4 py-10 text-center text-slate-400 text-sm">No applications yet.</td>
                                            </tr>
                                        ) : recentApplications.map((app) => {
                                            const profile = app.user?.applicant_profile;
                                            const name = profile
                                                ? `${profile.last_name}, ${profile.given_name}`
                                                : (app.user?.name ?? '—');
                                            return (
                                                <tr key={app.id} className="hover:bg-slate-50 transition-colors">
                                                    <td data-label="Reference" className="px-4 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">{app.reference_no ?? '—'}</td>
                                                    <td data-label="Student" className="px-4 py-3 font-medium text-slate-800">{name}</td>
                                                    <td data-label="Status" className="px-4 py-3"><StatusBadge status={app.status} /></td>
                                                    <td data-label="Actions" className="px-4 py-3 text-right">
                                                        <Link
                                                            href={route('staff.application.show', app.id)}
                                                            className="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0E254B] text-white hover:bg-[#1a3a6b] transition-colors"
                                                        >
                                                            View
                                                        </Link>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </section>

                    {/* Announcements feed */}
                    <section>
                        <div className="flex items-center justify-between mb-3">
                            <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wider">Latest Announcements</h2>
                            <Link href={route('admin.announcements')} className="text-sm font-semibold text-[#0E254B] hover:underline">
                                Manage →
                            </Link>
                        </div>
                        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm divide-y divide-slate-100 overflow-hidden">
                            {announcements.length === 0 ? (
                                <p className="px-5 py-10 text-center text-sm text-slate-400">No announcements yet.</p>
                            ) : announcements.map((a) => (
                                <div key={a.id} className="px-5 py-4">
                                    <div className="flex items-center gap-2 mb-1">
                                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${CATEGORY_STYLES[a.category] ?? CATEGORY_STYLES.info}`}>
                                            {a.category}
                                        </span>
                                        {!a.is_published && (
                                            <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-slate-100 text-slate-500">
                                                Hidden
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-sm font-semibold text-[#0E254B] leading-snug">{a.title}</p>
                                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">{a.body}</p>
                                    <p className="text-[11px] text-slate-400 mt-1.5">
                                        {new Date(a.published_at ?? a.created_at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })}
                                    </p>
                                </div>
                            ))}
                        </div>
                    </section>
                </div>

                {/* Operations launcher */}
                <section>
                    <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-3">NEAP Operations</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3 sm:gap-4">
                        {OPERATIONS.map((op) => (
                            <Link
                                key={op.label}
                                href={op.href()}
                                className="group bg-white rounded-2xl border border-slate-200 shadow-sm p-4 hover:border-[#0E254B]/30 hover:shadow-md transition-all"
                            >
                                <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#0E254B]/[0.07] text-[#0E254B] group-hover:bg-[#0E254B] group-hover:text-white transition-colors">
                                    <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d={op.icon} />
                                    </svg>
                                </span>
                                <p className="text-sm font-bold text-slate-800 mt-2.5">{op.label}</p>
                                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{op.desc}</p>
                            </Link>
                        ))}
                    </div>
                </section>
            </AdminLayout>
        </>
    );
}
