import { Link } from '@inertiajs/react';
import StudentLayout from '@/Layouts/StudentLayout';

const STATUS_CONFIG = {
    draft:        { label: 'Draft',           color: 'bg-slate-100 text-slate-600',   dot: 'bg-slate-400' },
    submitted:    { label: 'Under Review',    color: 'bg-amber-100 text-amber-700',   dot: 'bg-amber-500' },
    under_review: { label: 'Under Review',    color: 'bg-amber-100 text-amber-700',   dot: 'bg-amber-500' },
    approved:     { label: 'Approved',        color: 'bg-green-100 text-green-700',   dot: 'bg-green-500' },
    rejected:     { label: 'Rejected',        color: 'bg-red-100 text-red-700',       dot: 'bg-red-500' },
    incomplete:   { label: 'Incomplete',      color: 'bg-orange-100 text-orange-700', dot: 'bg-orange-500' },
    none:         { label: 'No Application',  color: 'bg-slate-100 text-slate-500',   dot: 'bg-slate-300' },
};

const icon = (path) => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d={path} />
    </svg>
);

const QUICK_LINKS = [
    {
        label: 'My Requirements',
        desc: 'Documents to submit in person',
        route: 'student.requirements',
        icon: icon('M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z'),
    },
    {
        label: 'Application Tracking',
        desc: 'Track where your application stands',
        route: 'student.tracking',
        icon: icon('M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0ZM3.75 12h.007v.008H3.75V12Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm-.375 5.25h.007v.008H3.75v-.008Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z'),
    },
    {
        label: 'Scholarship Benefits',
        desc: 'Benefit amount per semester',
        route: 'student.benefits',
        icon: icon('M21 11.25v8.25a1.5 1.5 0 0 1-1.5 1.5H5.25a1.5 1.5 0 0 1-1.5-1.5v-8.25M12 4.875A2.625 2.625 0 1 0 9.375 7.5H12m0-2.625V7.5m0-2.625A2.625 2.625 0 1 1 14.625 7.5H12m0 0V21m-8.625-9.75h18c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125h-18c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125Z'),
    },
    {
        label: 'Digital Affidavit',
        desc: 'View and print your affidavit',
        route: 'student.affidavit',
        icon: icon('M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z'),
    },
    {
        label: 'Service Obligations',
        desc: 'Check your selected obligation',
        route: 'student.obligations',
        icon: icon('M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12Z'),
    },
];

const quickStatIcon = (path) => (
    <span className="w-8 h-8 rounded-lg bg-[#0E254B]/[0.06] text-[#0E254B] flex items-center justify-center shrink-0">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d={path} />
        </svg>
    </span>
);

function QuickStat({ iconEl, label, children, hint, progress }) {
    const pct = typeof progress === 'number' ? Math.max(0, Math.min(100, progress)) : null;
    return (
        <div className="flex h-full flex-col bg-white rounded-2xl p-4 border border-slate-200/70 shadow-sm hover:border-slate-300/70 transition-colors">
            <div className="flex items-start justify-between gap-2">
                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-[0.12em] leading-snug pt-0.5">{label}</p>
                {iconEl}
            </div>
            <div className="mt-2">{children}</div>
            {hint && <p className="text-[11px] text-slate-400 mt-1 leading-snug">{hint}</p>}
            {pct !== null && (
                <div className="mt-auto pt-2.5">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-[#0E254B]" style={{ width: `${pct}%` }} />
                    </div>
                </div>
            )}
        </div>
    );
}

export default function Dashboard({ application, newApplication, profile, isBeneficiary, steps = [], auth, stats, flash }) {
    const status       = stats?.status ?? application?.status ?? 'none';
    const statusCfg    = STATUS_CONFIG[status] ?? STATUS_CONFIG.none;
    const name         = profile
        ? `${profile.given_name} ${profile.last_name}`
        : auth?.user?.name ?? 'Student';
    const refNo        = stats?.reference_no ?? application?.reference_no;
    const docsCount    = stats?.documents_count ?? 0;
    const benefitAmt   = stats?.benefit_amount ?? '₱2,500.00';
    const academicYear = stats?.academic_year ?? '2026–2027';
    const currentStep  = stats?.current_step ?? 1;
    const appType      = stats?.application_type ?? 'new';

    const isPending    = ['submitted', 'under_review'].includes(status);
    const isDraft      = status === 'draft' && !!newApplication;
    const isApproved   = isBeneficiary || status === 'approved';
    const needsAction  = ['rejected', 'incomplete'].includes(status);

    // Deadline countdown (configured by the admin)
    const deadline     = stats?.deadline ? new Date(stats.deadline) : new Date('2026-12-31');
    const today        = new Date();
    const daysLeft     = Math.max(0, Math.ceil((deadline - today) / (1000 * 60 * 60 * 24)));
    const deadlineText = deadline.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });

    // Which big call-to-action to show on the dashboard.
    let cta;
    if (isPending) {
        cta = {
            label: 'Track Application',
            href: route('student.tracking'),
            note: 'Wait for NEAP personnel to evaluate the application.',
            tone: 'amber',
        };
    } else if (isApproved) {
        cta = {
            label: 'Apply for Semester Renewal',
            href: route('student.renewal'),
            note: 'As an existing NEAP beneficiary, submit your updated requirements for the next semester.',
            tone: 'green',
        };
    } else if (isDraft) {
        cta = {
            label: 'Continue Your Application',
            href: route('apply.index', { step: currentStep }),
            note: `You are on step ${currentStep} of ${steps.length || 7}. Complete the form to submit.`,
            tone: 'navy',
        };
    } else {
        cta = {
            label: 'Apply for NEAP Scholarship',
            href: route('apply.index'),
            note: 'Complete the full NEAP Application Form to apply for the first time.',
            tone: 'navy',
        };
    }

    const heroTone = {
        navy:  'from-[#0B1F3F] via-[#0E254B] to-[#143D73]',
        amber: 'from-[#6B4600] via-[#8a5a00] to-[#A36A00]',
        green: 'from-[#0F3D21] via-[#14532d] to-[#1B6B3A]',
    }[cta.tone];

    const btnTone = {
        navy:  'bg-[#C92A2A] hover:bg-[#AD2121] text-white',
        amber: 'bg-white hover:bg-amber-50 text-[#8a5a00]',
        green: 'bg-white hover:bg-green-50 text-[#14532d]',
    }[cta.tone];

    return (
        <StudentLayout
            title="Dashboard"
            subtitle="Your scholarship application, requirements and benefits at a glance."
            auth={auth}
        >
            <div className="w-full space-y-6">

                {/* Flash messages */}
                {flash?.success && (
                    <div className="bg-green-50 border border-green-200 text-green-800 rounded-xl px-5 py-3 text-sm font-medium">
                        {flash.success}
                    </div>
                )}
                {flash?.error && (
                    <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl px-5 py-3 text-sm font-medium">
                        {flash.error}
                    </div>
                )}

                {/* Welcome + primary call to action */}
                <div className={`page-hero relative overflow-hidden rounded-2xl p-6 sm:p-8 bg-gradient-to-br ${heroTone} ring-1 ring-black/5`}>
                    {/* decorative accents */}
                    <div className="pointer-events-none absolute -right-20 -top-24 w-64 h-64 rounded-full bg-white/[0.06]" />
                    <div className="pointer-events-none absolute -right-6 bottom-[-70px] w-48 h-48 rounded-full bg-white/[0.04]" />

                    <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-7">
                        <div className="min-w-0">
                            <p className="text-white/60 text-sm mb-1.5">Welcome back, {name}</p>
                            <h2 className="text-white font-extrabold text-2xl sm:text-3xl leading-tight tracking-tight">
                                Naujan Educational Assistance Program
                            </h2>
                            <p className="text-white/70 text-sm mt-2.5 max-w-xl leading-relaxed">{cta.note}</p>
                            <div className="flex flex-wrap items-center gap-2 mt-4">
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 ring-1 ring-white/15 text-white/85 text-xs font-semibold">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
                                    AY {academicYear}
                                </span>
                                <span className="inline-block px-3 py-1 rounded-full bg-white/10 ring-1 ring-white/15 text-white/85 text-xs font-semibold">
                                    {isApproved ? 'Existing Beneficiary' : 'New Applicant'}
                                </span>
                                <span className="inline-block px-3 py-1 rounded-full bg-white/10 ring-1 ring-white/15 text-white/85 text-xs font-semibold">
                                    Deadline: {deadlineText}
                                </span>
                            </div>
                        </div>
                        <div className="shrink-0 lg:text-right">
                            <Link
                                href={cta.href}
                                className={`inline-flex items-center justify-center gap-2 w-full lg:w-auto px-7 py-3.5 rounded-xl text-base font-extrabold shadow-lg shadow-black/10 transition-all hover:-translate-y-0.5 ${btnTone}`}
                            >
                                {cta.label}
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                                </svg>
                            </Link>
                            {refNo && (
                                <p className="text-white/50 text-xs mt-2.5 tracking-wide">Ref. No. {refNo}</p>
                            )}
                        </div>
                    </div>
                </div>

                {/* Status strip */}
                <div className="stat-strip grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    <QuickStat
                        label="Application Status"
                        iconEl={quickStatIcon('M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z')}
                        hint={isDraft ? `Step ${currentStep} of 6` : appType === 'renewal' ? 'Semester renewal' : 'New application'}
                        progress={isDraft ? ((currentStep - 1) / 6) * 100 : status === 'submitted' || status === 'under_review' ? 85 : undefined}
                    >
                        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${statusCfg.color}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${statusCfg.dot}`} />
                            {statusCfg.label}
                        </div>
                    </QuickStat>

                    <QuickStat
                        label="Requirements"
                        iconEl={quickStatIcon('M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12A2.25 2.25 0 0 0 4.5 20.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z')}
                        hint="Uploaded files"
                        progress={(docsCount / (appType === 'renewal' ? 4 : 8)) * 100}
                    >
                        <p className="text-2xl font-extrabold text-[#0E254B] leading-none">
                            {docsCount}
                            <span className="text-sm text-slate-400 font-medium">/{appType === 'renewal' ? 4 : 8}</span>
                        </p>
                    </QuickStat>

                    <QuickStat
                        label="Days Remaining"
                        iconEl={quickStatIcon('M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z')}
                        hint={`Until ${deadlineText}`}
                    >
                        <p className={`text-2xl font-extrabold leading-none ${daysLeft <= 7 ? 'text-[#C92A2A]' : 'text-[#0E254B]'}`}>
                            {daysLeft} Day{daysLeft === 1 ? '' : 's'}
                        </p>
                    </QuickStat>

                    <QuickStat
                        label="Benefits"
                        iconEl={quickStatIcon('M21 11.25v8.25a1.5 1.5 0 0 1-1.5 1.5H5.25a1.5 1.5 0 0 1-1.5-1.5v-8.25M12 4.875A2.625 2.625 0 1 0 9.375 7.5H12m0-2.625V7.5m0-2.625A2.625 2.625 0 1 1 14.625 7.5H12m0 0V21m-8.625-9.75h18c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125h-18c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125Z')}
                        hint="Per semester"
                    >
                        <p className="text-2xl font-extrabold text-emerald-600 leading-none">{benefitAmt}</p>
                    </QuickStat>
                </div>

                {/* Two application processes */}
                <div>
                    <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-[0.14em] mb-3">Important: Two Application Processes</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
                        {/* New application */}
                        <div className={`bg-white rounded-2xl p-5 shadow-sm border transition-all ${!isApproved && !isPending ? 'border-[#0E254B]/25 ring-1 ring-[#0E254B]/10' : 'border-slate-200/70 opacity-80'}`}>
                            <div className="flex items-center gap-3 mb-2.5">
                                <span className="w-9 h-9 rounded-xl bg-[#0E254B] text-white flex items-center justify-center text-sm font-extrabold">1</span>
                                <p className="font-bold text-[#0E254B]">New Application</p>
                            </div>
                            <p className="text-sm text-slate-500 leading-relaxed">
                                For first-time applicants. Answer the complete NEAP Application Form — personal, educational, family, requirements, and declaration.
                            </p>
                            {!isApproved && !isPending ? (
                                <Link
                                    href={route('apply.index')}
                                    className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 rounded-lg bg-[#0E254B] text-white text-xs font-bold hover:bg-[#143D73] transition-colors"
                                >
                                    {isDraft ? 'Continue Application' : 'Start New Application'}
                                    <span aria-hidden>→</span>
                                </Link>
                            ) : (
                                <p className="mt-4 text-xs font-semibold text-slate-400">
                                    {isApproved ? 'Completed — you are already an NEAP beneficiary.' : 'Application already submitted.'}
                                </p>
                            )}
                        </div>

                        {/* Semester renewal */}
                        <div className={`bg-white rounded-2xl p-5 shadow-sm border transition-all ${isApproved && !isPending ? 'border-emerald-300 ring-1 ring-emerald-200/60' : 'border-slate-200/70 opacity-80'}`}>
                            <div className="flex items-center gap-3 mb-2.5">
                                <span className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center text-sm font-extrabold">2</span>
                                <p className="font-bold text-[#0E254B]">Semester Renewal</p>
                            </div>
                            <p className="text-sm text-slate-500 leading-relaxed">
                                For existing beneficiaries re-applying for the next semester. Only updated requirements are needed, depending on NEAP policy.
                            </p>
                            {isApproved && !isPending ? (
                                <Link
                                    href={route('student.renewal')}
                                    className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors"
                                >
                                    Apply for Semester Renewal
                                    <span aria-hidden>→</span>
                                </Link>
                            ) : (
                                <p className="mt-4 text-xs font-semibold text-slate-400">
                                    {isPending ? 'Available after your current application is approved.' : 'Available to approved NEAP beneficiaries only.'}
                                </p>
                            )}
                        </div>
                    </div>
                </div>

                {/* Application form progress */}
                <div className={`grid grid-cols-1 gap-3 sm:gap-4 ${isApproved ? '' : 'lg:grid-cols-5'}`}>
                    {!isApproved && (
                        <div className="lg:col-span-3 bg-white rounded-2xl shadow-sm border border-slate-200/70 overflow-hidden">
                            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                                <div>
                                    <p className="font-bold text-[#0E254B]">Scholarship Application</p>
                                    <p className="text-xs text-slate-400 mt-0.5">NEAP Application Form — 7 stages</p>
                                </div>
                                {!isApproved && !isPending && (
                                    <Link
                                        href={route('apply.index', { step: currentStep })}
                                        className="text-xs font-bold text-[#0E254B] hover:text-[#C92A2A] transition-colors"
                                    >
                                        {isDraft ? 'Continue' : 'Start'} →
                                    </Link>
                                )}
                            </div>
                            <ol className="divide-y divide-slate-50">
                                {steps.map((s) => {
                                    const isCurrent = !s.done && s.number === currentStep;
                                    return (
                                        <li key={s.number} className="flex items-center gap-3 px-6 py-3">
                                            <span className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[11px] font-bold ${
                                                s.done
                                                    ? 'bg-green-500 text-white'
                                                    : isCurrent
                                                    ? 'bg-[#0E254B] text-white ring-4 ring-[#0E254B]/15'
                                                    : 'bg-slate-100 text-slate-400'
                                            }`}>
                                                {s.done ? (
                                                    <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                                    </svg>
                                                ) : s.number}
                                            </span>
                                            <span className={`text-sm ${s.done ? 'text-slate-500' : isCurrent ? 'text-[#0E254B] font-semibold' : 'text-slate-400'}`}>
                                                {s.label}
                                            </span>
                                            {isCurrent && (
                                                <span className="ml-auto text-[10px] font-bold uppercase tracking-wider text-[#0E254B]">Current</span>
                                            )}
                                            {s.done && (
                                                <span className="ml-auto text-[10px] font-bold uppercase tracking-wider text-green-600">Done</span>
                                            )}
                                        </li>
                                    );
                                })}
                            </ol>
                        </div>
                    )}

                    {/* Application tracking */}
                    <div className={`${isApproved ? '' : 'lg:col-span-2'} bg-white rounded-2xl shadow-sm border border-slate-200/70 overflow-hidden`}>
                        <div className="px-6 py-4 border-b border-slate-100">
                            <p className="font-bold text-[#0E254B]">Application Tracking</p>
                            <p className="text-xs text-slate-400 mt-0.5">Where your application stands</p>
                        </div>
                        <div className="p-6">
                            <div className={`rounded-xl px-4 py-3 mb-4 ${
                                isPending ? 'bg-amber-50 border border-amber-200' :
                                isApproved ? 'bg-green-50 border border-green-200' :
                                needsAction ? 'bg-red-50 border border-red-200' :
                                'bg-slate-50 border border-slate-200'
                            }`}>
                                <div className="flex items-center gap-2">
                                    <span className={`w-2 h-2 rounded-full ${statusCfg.dot}`} />
                                    <p className={`text-sm font-bold ${
                                        isPending ? 'text-amber-800' :
                                        isApproved ? 'text-green-800' :
                                        needsAction ? 'text-red-800' :
                                        'text-slate-600'
                                    }`}>{statusCfg.label}</p>
                                </div>
                                <p className={`text-xs mt-1 leading-relaxed ${
                                    isPending ? 'text-amber-700' :
                                    isApproved ? 'text-green-700' :
                                    needsAction ? 'text-red-700' :
                                    'text-slate-500'
                                }`}>
                                    {isPending
                                        ? 'Wait for NEAP personnel to evaluate the application.'
                                        : isApproved
                                        ? 'Congratulations! Your scholarship is approved. Apply for renewal next semester.'
                                        : needsAction
                                        ? (application?.remarks || 'Please check the remarks and complete your requirements.')
                                        : 'Your application has not been submitted yet.'}
                                </p>
                            </div>

                            {application?.remarks && !needsAction && (
                                <p className="text-xs text-slate-500 leading-relaxed mb-4">Remarks: {application.remarks}</p>
                            )}

                            <Link
                                href={route('student.tracking')}
                                className="block w-full text-center px-4 py-2.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-600 hover:bg-slate-50 hover:border-slate-400 transition-colors"
                            >
                                View Full Tracking
                            </Link>
                        </div>
                    </div>
                </div>

                {/* Quick links */}
                <div>
                    <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-[0.14em] mb-3">Quick Links</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                        {QUICK_LINKS.map((qa) => (
                            <Link
                                key={qa.route}
                                href={route(qa.route)}
                                className="group bg-white rounded-2xl p-4 shadow-sm border border-slate-200/70 hover:shadow-md hover:border-[#0E254B]/25 hover:-translate-y-0.5 transition-all"
                            >
                                <span className="inline-flex w-9 h-9 rounded-xl bg-[#0E254B]/[0.06] text-[#0E254B] items-center justify-center group-hover:bg-[#0E254B] group-hover:text-white transition-colors">
                                    {qa.icon}
                                </span>
                                <p className="font-bold text-[#0E254B] text-sm mt-2.5 leading-tight">{qa.label}</p>
                                <p className="text-xs text-slate-500 mt-0.5 leading-snug">{qa.desc}</p>
                            </Link>
                        ))}
                    </div>
                </div>

            </div>
        </StudentLayout>
    );
}
