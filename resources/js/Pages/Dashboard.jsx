import { Link } from '@inertiajs/react';
import StudentLayout from '@/Layouts/StudentLayout';

const STATUS_CONFIG = {
    draft:        { label: 'Draft',        color: 'bg-slate-100 text-slate-600',   dot: 'bg-slate-400' },
    submitted:    { label: 'Submitted',    color: 'bg-blue-100 text-blue-700',     dot: 'bg-blue-500' },
    under_review: { label: 'Under Review', color: 'bg-amber-100 text-amber-700',   dot: 'bg-amber-500' },
    approved:     { label: 'Approved',     color: 'bg-green-100 text-green-700',   dot: 'bg-green-500' },
    rejected:     { label: 'Rejected',     color: 'bg-red-100 text-red-700',       dot: 'bg-red-500' },
    incomplete:   { label: 'Incomplete',   color: 'bg-orange-100 text-orange-700', dot: 'bg-orange-500' },
    none:         { label: 'No Application', color: 'bg-slate-100 text-slate-500', dot: 'bg-slate-300' },
};

const QUICK_ACTIONS = [
    { label: 'Scholarship Application', desc: 'Fill or edit your NEAP application form.', route: 'apply.index', color: 'bg-[#0E254B]', emoji: '📝' },
    { label: 'My Requirements', desc: 'View documents to submit in person.', route: 'student.requirements', color: 'bg-blue-600', emoji: '📂' },
    { label: 'Application Tracking', desc: 'Track where your application stands.', route: 'student.tracking', color: 'bg-violet-600', emoji: '🔍' },
    { label: 'Scholarship Benefits', desc: 'See your benefit amount per semester.', route: 'student.benefits', color: 'bg-emerald-600', emoji: '🎁' },
    { label: 'Digital Affidavit', desc: 'View and print your affidavit of undertaking.', route: 'student.affidavit', color: 'bg-amber-600', emoji: '📄' },
    { label: 'Service Obligations', desc: 'Check your selected service obligation.', route: 'student.obligations', color: 'bg-rose-600', emoji: '❤️' },
];

export default function Dashboard({ application, profile, auth, stats }) {
    const statusKey   = stats?.status ?? application?.status ?? 'none';
    const statusCfg   = STATUS_CONFIG[statusKey] ?? STATUS_CONFIG.none;
    const name        = profile
        ? `${profile.given_name} ${profile.last_name}`
        : auth?.user?.name ?? 'Student';
    const refNo       = stats?.reference_no ?? application?.reference_no;
    const docsCount   = stats?.documents_count ?? 0;
    const benefitAmt  = stats?.benefit_amount ?? '₱2,500.00';

    // Deadline countdown
    const deadline    = new Date('2026-12-31');
    const today       = new Date();
    const daysLeft    = Math.max(0, Math.ceil((deadline - today) / (1000 * 60 * 60 * 24)));

    return (
        <StudentLayout title="Dashboard" auth={auth}>
            <div className="space-y-6 max-w-5xl">

                {/* Welcome banner */}
                <div className="bg-[#0E254B] rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div>
                        <p className="text-white/60 text-sm mb-1">Welcome back,</p>
                        <h2 className="text-white font-extrabold text-2xl">{name}!</h2>
                        <span className="inline-block mt-2 px-3 py-1 rounded-full bg-white/10 text-white/80 text-xs font-semibold">AY 2026–2027 • Deadline: Dec 31, 2026</span>
                    </div>
                    {refNo && (
                        <div className="bg-white/10 rounded-xl px-5 py-3 text-center shrink-0">
                            <p className="text-white/60 text-xs mb-1">Reference No.</p>
                            <p className="text-white font-extrabold text-lg tracking-wider">{refNo}</p>
                        </div>
                    )}
                </div>

                {/* Stat cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100">
                        <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider mb-2">Application Status</p>
                        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${statusCfg.color}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${statusCfg.dot}`} />
                            {statusCfg.label}
                        </div>
                    </div>
                    <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100">
                        <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider mb-2">Requirements</p>
                        <p className="text-2xl font-extrabold text-[#0E254B]">{docsCount}<span className="text-sm text-slate-400 font-normal">/8</span></p>
                        <p className="text-xs text-slate-400 mt-1">docs submitted</p>
                    </div>
                    <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100">
                        <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider mb-2">Deadline</p>
                        <p className="text-2xl font-extrabold text-[#C92A2A]">{daysLeft}</p>
                        <p className="text-xs text-slate-400 mt-1">days remaining</p>
                    </div>
                    <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100">
                        <p className="text-xs text-slate-400 font-semibold uppercase tracking-wider mb-2">Benefits</p>
                        <p className="text-xl font-extrabold text-emerald-600">{benefitAmt}</p>
                        <p className="text-xs text-slate-400 mt-1">per semester</p>
                    </div>
                </div>

                {/* Quick actions */}
                <div>
                    <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-3">Quick Actions</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {QUICK_ACTIONS.map((qa) => (
                            <Link
                                key={qa.route}
                                href={(() => { try { return route(qa.route); } catch { return '#'; } })()}
                                className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 hover:shadow-md hover:border-[#0E254B]/20 transition-all flex items-start gap-4"
                            >
                                <div className={`w-10 h-10 rounded-xl ${qa.color} flex items-center justify-center shrink-0 text-lg`}>
                                    {qa.emoji}
                                </div>
                                <div>
                                    <p className="font-bold text-[#0E254B] text-sm mb-0.5">{qa.label}</p>
                                    <p className="text-xs text-slate-500 leading-relaxed">{qa.desc}</p>
                                </div>
                            </Link>
                        ))}
                    </div>
                </div>

                {/* Deadline countdown banner */}
                <div className="bg-[#C92A2A] rounded-2xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <span className="text-2xl">📅</span>
                        <div>
                            <p className="text-white/70 text-xs font-semibold">Application Deadline</p>
                            <p className="text-white font-extrabold text-lg">December 31, 2026 — {daysLeft} days left</p>
                        </div>
                    </div>
                    {!application && (
                        <Link
                            href={route('apply.index')}
                            className="shrink-0 px-5 py-2.5 rounded-xl bg-white text-[#C92A2A] font-bold text-sm hover:bg-red-50 transition-colors"
                        >
                            Apply Now →
                        </Link>
                    )}
                </div>

            </div>
        </StudentLayout>
    );
}
