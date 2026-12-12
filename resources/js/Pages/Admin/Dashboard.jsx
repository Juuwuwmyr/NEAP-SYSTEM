import { Head, Link } from '@inertiajs/react';

// ── Sidebar ───────────────────────────────────────────────────────────────────
function Sidebar({ active = 'dashboard' }) {
    const links = [
        { key: 'dashboard',    label: 'Dashboard',    href: route('admin.dashboard') },
        { key: 'applications', label: 'Applications', href: route('staff.applications') },
    ];
    return (
        <aside className="w-64 shrink-0 min-h-screen bg-[#0E254B] flex flex-col py-6 px-4 shadow-xl">
            <div className="flex items-center gap-3 mb-10 px-2">
                <img src="/images/logo.png" alt="E-NEAP" className="w-10 h-10 object-contain" />
                <div>
                    <div className="font-extrabold text-white text-[15px] leading-tight">E-NEAP</div>
                    <div className="text-[11px] text-blue-200/70">Admin Console</div>
                </div>
            </div>
            <nav className="flex-1 space-y-1">
                {links.map(({ key, label, href }) => (
                    <Link
                        key={key}
                        href={href}
                        className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                            active === key
                                ? 'bg-white/15 text-white'
                                : 'text-blue-200/80 hover:bg-white/10 hover:text-white'
                        }`}
                    >
                        {key === 'dashboard' ? (
                            <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z" />
                            </svg>
                        ) : (
                            <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25ZM6.75 12h.008v.008H6.75V12Zm0 3h.008v.008H6.75V15Zm0 3h.008v.008H6.75V18Z" />
                            </svg>
                        )}
                        {label}
                    </Link>
                ))}
            </nav>
            <Link
                href={route('logout')}
                method="post"
                as="button"
                className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-blue-200/80 hover:bg-white/10 hover:text-white transition-colors w-full text-left mt-4"
            >
                <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9" />
                </svg>
                Logout
            </Link>
        </aside>
    );
}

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
        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${cfg[status] ?? 'bg-slate-100 text-slate-600'}`}>
            {labels[status] ?? status}
        </span>
    );
}

export default function AdminDashboard({ applicationCounts = {}, userCounts = {}, recentApplications = [], auth }) {
    const c = applicationCounts;

    const statCards = [
        { label: 'Total',        value: Object.values(c).reduce((a, b) => a + Number(b), 0), color: 'bg-white border-slate-200 text-slate-800' },
        { label: 'Submitted',    value: c.submitted    ?? 0, color: 'bg-blue-50 border-blue-200 text-blue-800' },
        { label: 'Under Review', value: c.under_review ?? 0, color: 'bg-amber-50 border-amber-200 text-amber-800' },
        { label: 'Approved',     value: c.approved     ?? 0, color: 'bg-green-50 border-green-200 text-green-800' },
        { label: 'Rejected',     value: c.rejected     ?? 0, color: 'bg-red-50 border-red-200 text-red-800' },
        { label: 'Incomplete',   value: c.incomplete   ?? 0, color: 'bg-orange-50 border-orange-200 text-orange-800' },
        { label: 'Draft',        value: c.draft        ?? 0, color: 'bg-slate-50 border-slate-200 text-slate-700' },
    ];

    const u = userCounts;
    const totalUsers    = Object.values(u).reduce((a, b) => a + Number(b), 0);
    const studentCount  = u.student ?? 0;
    const staffCount    = u.staff   ?? 0;
    const adminCount    = u.admin   ?? 0;

    const userCards = [
        { label: 'Total Users', value: totalUsers,   color: 'bg-white border-slate-200 text-slate-800' },
        { label: 'Students',    value: studentCount, color: 'bg-indigo-50 border-indigo-200 text-indigo-800' },
        { label: 'Staff',       value: staffCount,   color: 'bg-teal-50 border-teal-200 text-teal-800' },
        { label: 'Admins',      value: adminCount,   color: 'bg-violet-50 border-violet-200 text-violet-800' },
    ];

    const adminName = auth?.user?.name ?? 'Admin';

    return (
        <>
            <Head title="Admin Dashboard – E-NEAP" />
            <div className="flex min-h-screen bg-[#F4F6F9]" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>
                <Sidebar active="dashboard" />

                <main className="flex-1 flex flex-col overflow-hidden">
                    {/* Header */}
                    <header className="bg-white border-b border-slate-200 px-8 py-5 flex items-center justify-between">
                        <div>
                            <h1 className="text-[22px] font-extrabold text-[#0E254B]">Admin Console</h1>
                            <p className="text-sm text-slate-500 mt-0.5">Welcome back, <span className="font-semibold text-slate-700">{adminName}</span></p>
                        </div>
                        <div className="text-right text-xs text-slate-400">
                            {new Date().toLocaleDateString('en-PH', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                        </div>
                    </header>

                    <div className="flex-1 overflow-y-auto p-8 space-y-8">
                        {/* Application stats */}
                        <section>
                            <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-4">Application Overview</h2>
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-4">
                                {statCards.map(({ label, value, color }) => (
                                    <div key={label} className={`rounded-xl border p-4 flex flex-col gap-1 shadow-sm ${color}`}>
                                        <span className="text-3xl font-extrabold">{value}</span>
                                        <span className="text-xs font-medium opacity-75">{label}</span>
                                    </div>
                                ))}
                            </div>
                        </section>

                        {/* User counts */}
                        <section>
                            <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-4">User Accounts</h2>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                                {userCards.map(({ label, value, color }) => (
                                    <div key={label} className={`rounded-xl border p-4 flex flex-col gap-1 shadow-sm ${color}`}>
                                        <span className="text-3xl font-extrabold">{value}</span>
                                        <span className="text-xs font-medium opacity-75">{label}</span>
                                    </div>
                                ))}
                            </div>
                        </section>

                        {/* Recent Applications */}
                        <section>
                            <div className="flex items-center justify-between mb-4">
                                <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wider">Recent Applications</h2>
                                <Link href={route('staff.applications')} className="text-sm font-medium text-[#0E254B] hover:underline">
                                    View all →
                                </Link>
                            </div>
                            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                                <div className="overflow-x-auto">
                                    <table className="w-full text-sm">
                                        <thead>
                                            <tr className="bg-slate-50 border-b border-slate-200">
                                                <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Reference No.</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Student Name</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Barangay</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Submitted</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider"></th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {recentApplications.length === 0 ? (
                                                <tr>
                                                    <td colSpan={6} className="px-5 py-10 text-center text-slate-400 text-sm">No applications yet.</td>
                                                </tr>
                                            ) : recentApplications.map((app) => {
                                                const profile = app.user?.applicant_profile;
                                                const name = profile
                                                    ? `${profile.last_name}, ${profile.given_name}`
                                                    : (app.user?.name ?? '—');
                                                const barangay = profile?.barangay ?? '—';
                                                const submitted = app.submitted_at
                                                    ? new Date(app.submitted_at).toLocaleDateString('en-PH')
                                                    : '—';
                                                return (
                                                    <tr key={app.id} className="hover:bg-slate-50 transition-colors">
                                                        <td className="px-5 py-3 font-mono text-xs text-slate-700">{app.reference_no}</td>
                                                        <td className="px-5 py-3 font-medium text-slate-800">{name}</td>
                                                        <td className="px-5 py-3 text-slate-600">{barangay}</td>
                                                        <td className="px-5 py-3"><StatusBadge status={app.status} /></td>
                                                        <td className="px-5 py-3 text-slate-500">{submitted}</td>
                                                        <td className="px-5 py-3">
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
                    </div>
                </main>
            </div>
        </>
    );
}
