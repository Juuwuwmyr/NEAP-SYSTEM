import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import {
    fetchApprovedApplication,
    fetchDocuments,
    fetchFullApplication,
    fetchLatestApplication,
    fetchLatestNewApplication,
    fetchSettings,
} from '@/lib/data';
import PageSkeleton from '@/components/PageSkeleton';

const STATUS_CONFIG = {
    draft:        { label: 'Draft',          color: 'bg-slate-100 text-slate-600',   dot: 'bg-slate-400' },
    submitted:    { label: 'Under Review',   color: 'bg-amber-100 text-amber-700',   dot: 'bg-amber-500' },
    under_review: { label: 'Under Review',   color: 'bg-amber-100 text-amber-700',   dot: 'bg-amber-500' },
    approved:     { label: 'Approved',       color: 'bg-green-100 text-green-700',   dot: 'bg-green-500' },
    rejected:     { label: 'Rejected',       color: 'bg-red-100 text-red-700',       dot: 'bg-red-500' },
    incomplete:   { label: 'Incomplete',     color: 'bg-orange-100 text-orange-700', dot: 'bg-orange-500' },
    none:         { label: 'No Application', color: 'bg-slate-100 text-slate-500',   dot: 'bg-slate-300' },
};

const icon = (path) => (
    <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d={path} />
    </svg>
);

const QUICK_LINKS = [
    {
        label: 'My Requirements',
        desc: 'Documents to submit in person',
        to: '/student/requirements',
        icon: icon('M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z'),
    },
    {
        label: 'Application Tracking',
        desc: 'Track where your application stands',
        to: '/student/tracking',
        icon: icon('M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0ZM3.75 12h.007v.008H3.75V12Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm-.375 5.25h.007v.008H3.75v-.008Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z'),
    },
    {
        label: 'Scholarship Benefits',
        desc: 'Benefit amount per semester',
        to: '/student/benefits',
        icon: icon('M21 11.25v8.25a1.5 1.5 0 0 1-1.5 1.5H5.25a1.5 1.5 0 0 1-1.5-1.5v-8.25M12 4.875A2.625 2.625 0 1 0 9.375 7.5H12m0-2.625V7.5m0-2.625A2.625 2.625 0 1 1 14.625 7.5H12m0 0V21m-8.625-9.75h18c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125h-18c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125Z'),
    },
    {
        label: 'Digital Affidavit',
        desc: 'View and print your affidavit',
        to: '/student/affidavit',
        icon: icon('M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z'),
    },
    {
        label: 'Service Obligations',
        desc: 'Check your selected obligation',
        to: '/student/obligations',
        icon: icon('M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12Z'),
    },
];

const quickStatIcon = (path) => (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0E254B]/[0.06] text-[#0E254B]">
        <svg className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d={path} />
        </svg>
    </span>
);

function QuickStat({ iconEl, label, children, hint }) {
    return (
        <div className="rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm transition-all hover:border-slate-300/70 hover:shadow-md">
            <div className="flex items-start justify-between gap-3">
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">{label}</p>
                {iconEl}
            </div>
            <div className="mt-2">{children}</div>
            {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
        </div>
    );
}

export default function Dashboard() {
    const { user, fullName } = useAuth();
    const [loading, setLoading] = useState(true);
    const [application, setApplication] = useState(null);
    const [newApplication, setNewApplication] = useState(null);
    const [details, setDetails] = useState({});
    const [documents, setDocuments] = useState([]);
    const [isBeneficiary, setIsBeneficiary] = useState(false);
    const [settings, setSettings] = useState({});

    useEffect(() => {
        let active = true;
        (async () => {
            if (!user) return;
            try {
                const [app, newApp, full, config, approved] = await Promise.all([
                    fetchLatestApplication(user.id),
                    fetchLatestNewApplication(user.id),
                    fetchFullApplication(user.id),
                    fetchSettings(),
                    fetchApprovedApplication(user.id),
                ]);
                if (!active) return;
                setApplication(app);
                setNewApplication(newApp);
                setDetails(full);
                setSettings(config);
                setIsBeneficiary(Boolean(approved));
                if (app) {
                    const docs = await fetchDocuments(app.id);
                    if (active) setDocuments(docs);
                }
            } catch {
                // Individual sections fail silently; the dashboard still renders.
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, [user]);

    const steps = useMemo(() => ([
        { number: 1, label: 'Personal Information',                 done: Boolean(details.applicant) },
        { number: 2, label: 'Educational Background',               done: Boolean(details.education) },
        { number: 3, label: 'Essay / Statement of Purpose',         done: Boolean(newApplication?.essay) },
        { number: 4, label: 'Family Background',                    done: Boolean(details.family) },
        { number: 5, label: 'Documentary Requirements',             done: Boolean(details.family) },
        { number: 6, label: "Applicant's Declaration",              done: Boolean(newApplication?.declaration_accepted) },
        { number: 7, label: 'Review Application / Submit Application', done: ['submitted', 'under_review', 'approved', 'rejected', 'incomplete'].includes(newApplication?.status) },
    ]), [details, newApplication]);

    if (loading) {
        return (
            <StudentLayout title="Dashboard" subtitle="Your scholarship application, requirements and benefits at a glance.">
                <PageSkeleton />
            </StudentLayout>
        );
    }

    const status       = application?.status ?? 'none';
    const statusCfg    = STATUS_CONFIG[status] ?? STATUS_CONFIG.none;
    const name         = fullName || 'Student';
    const refNo        = application?.reference_no;
    const docsCount    = documents.filter((doc) => (doc.received_at || doc.file_path) && doc.verification_status !== 'invalid').length;
    const benefitAmt   = `₱${Number(settings.college_benefit ?? 2500).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;
    const academicYear = settings.academic_year ?? '2026–2027';
    const currentStep  = steps.find((step) => !step.done)?.number ?? 7;
    const appType      = application?.application_type ?? 'new';

    const isPending    = ['submitted', 'under_review'].includes(status);
    const isDraft      = status === 'draft' && Boolean(application);
    const isApproved   = isBeneficiary || status === 'approved';
    const needsAction  = ['rejected', 'incomplete'].includes(status);

    // Deadline countdown (configured by the admin)
    const deadline     = settings.application_deadline ? new Date(`${settings.application_deadline}T00:00:00`) : new Date('2026-12-31T00:00:00');
    const today        = new Date();
    const daysLeft     = Math.max(0, Math.ceil((deadline - today) / (1000 * 60 * 60 * 24)));
    const deadlineText = deadline.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });

    // Which big call-to-action to show on the dashboard.
    let cta;
    if (isPending) {
        cta = {
            label: 'Track Application',
            to: '/student/tracking',
            note: 'Wait for NEAP personnel to evaluate the application.',
            tone: 'amber',
        };
    } else if (isApproved) {
        cta = {
            label: 'Apply for Semester Renewal',
            to: '/student/renewal',
            note: 'As an existing NEAP beneficiary, submit your updated requirements for the next semester.',
            tone: 'green',
        };
    } else if (isDraft) {
        cta = {
            label: 'Continue Your Application',
            to: `/apply?step=${currentStep}`,
            note: `You are on step ${currentStep} of ${steps.length}. Complete the form to submit.`,
            tone: 'navy',
        };
    } else {
        cta = {
            label: 'Apply for NEAP Scholarship',
            to: '/apply',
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
        >
            <div className="w-full space-y-6">

                {/* Welcome + primary call to action */}
                <div className={`page-hero relative overflow-hidden rounded-2xl bg-gradient-to-br p-6 ring-1 ring-black/5 sm:p-8 ${heroTone}`}>
                    {/* decorative accents */}
                    <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-white/[0.06]" />
                    <div className="pointer-events-none absolute -right-6 bottom-[-70px] h-48 w-48 rounded-full bg-white/[0.04]" />

                    <div className="relative flex flex-col justify-between gap-7 lg:flex-row lg:items-center">
                        <div className="min-w-0">
                            <p className="mb-1.5 text-sm text-white/60">Welcome back, {name}</p>
                            <h2 className="text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-3xl">
                                Naujan Educational Assistance Program
                            </h2>
                            <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-white/70">{cta.note}</p>
                            <div className="mt-4 flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85 ring-1 ring-white/15">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
                                    AY {academicYear}
                                </span>
                                <span className="inline-block rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85 ring-1 ring-white/15">
                                    {isApproved ? 'Existing Beneficiary' : 'New Applicant'}
                                </span>
                                <span className="inline-block rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85 ring-1 ring-white/15">
                                    Deadline: {deadlineText}
                                </span>
                            </div>
                        </div>
                        <div className="shrink-0 lg:text-right">
                            <Link
                                to={cta.to}
                                className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-7 py-3.5 text-base font-extrabold shadow-lg shadow-black/10 transition-all hover:-translate-y-0.5 lg:w-auto ${btnTone}`}
                            >
                                {cta.label}
                                <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                                </svg>
                            </Link>
                            {refNo && (
                                <p className="mt-2.5 text-xs tracking-wide text-white/50">Ref. No. {refNo}</p>
                            )}
                        </div>
                    </div>
                </div>

                {/* Status strip */}
                <div className="stat-strip grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                    <QuickStat
                        label="Application Status"
                        iconEl={quickStatIcon('M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z')}
                        hint={appType === 'renewal' ? 'Semester renewal' : 'New application'}
                    >
                        <div className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${statusCfg.color}`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${statusCfg.dot}`} />
                            {statusCfg.label}
                        </div>
                    </QuickStat>

                    <QuickStat
                        label="Requirements"
                        iconEl={quickStatIcon('M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z')}
                        hint="requirements on file"
                    >
                        <p className="text-2xl font-extrabold leading-none text-[#0E254B]">
                            {docsCount}
                            <span className="text-sm font-medium text-slate-400">/{appType === 'renewal' ? 4 : 8}</span>
                        </p>
                    </QuickStat>

                    <QuickStat
                        label="Deadline"
                        iconEl={quickStatIcon('M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z')}
                        hint="days remaining"
                    >
                        <p className="text-2xl font-extrabold leading-none text-[#C92A2A]">{daysLeft}</p>
                    </QuickStat>

                    <QuickStat
                        label="Benefits"
                        iconEl={quickStatIcon('M21 11.25v8.25a1.5 1.5 0 0 1-1.5 1.5H5.25a1.5 1.5 0 0 1-1.5-1.5v-8.25M12 4.875A2.625 2.625 0 1 0 9.375 7.5H12m0-2.625V7.5m0-2.625A2.625 2.625 0 1 1 14.625 7.5H12m0 0V21m-8.625-9.75h18c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125h-18c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125Z')}
                        hint="per semester"
                    >
                        <p className="text-xl font-extrabold leading-none text-emerald-600">{benefitAmt}</p>
                    </QuickStat>
                </div>

                {/* Two application processes */}
                <div>
                    <h3 className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Important: Two Application Processes</h3>
                    <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
                        {/* New application */}
                        <div className={`rounded-2xl border bg-white p-5 shadow-sm transition-all ${!isApproved && !isPending ? 'border-[#0E254B]/25 ring-1 ring-[#0E254B]/10' : 'border-slate-200/70 opacity-80'}`}>
                            <div className="mb-2.5 flex items-center gap-3">
                                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0E254B] text-sm font-extrabold text-white">1</span>
                                <p className="font-bold text-[#0E254B]">New Application</p>
                            </div>
                            <p className="text-sm leading-relaxed text-slate-500">
                                For first-time applicants. Answer the complete NEAP Application Form — personal, educational, essay, family, requirements, and declaration.
                            </p>
                            {!isApproved && !isPending ? (
                                <Link
                                    to="/apply"
                                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0E254B] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#143D73]"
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
                        <div className={`rounded-2xl border bg-white p-5 shadow-sm transition-all ${isApproved && !isPending ? 'border-emerald-300 ring-1 ring-emerald-200/60' : 'border-slate-200/70 opacity-80'}`}>
                            <div className="mb-2.5 flex items-center gap-3">
                                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-sm font-extrabold text-white">2</span>
                                <p className="font-bold text-[#0E254B]">Semester Renewal</p>
                            </div>
                            <p className="text-sm leading-relaxed text-slate-500">
                                For existing beneficiaries re-applying for the next semester. Only updated requirements are needed, depending on NEAP policy.
                            </p>
                            {isApproved && !isPending ? (
                                <Link
                                    to="/student/renewal"
                                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-700"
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
                        <div className="overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-sm lg:col-span-3">
                            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                                <div>
                                    <p className="font-bold text-[#0E254B]">Scholarship Application</p>
                                    <p className="mt-0.5 text-xs text-slate-400">NEAP Application Form — 7 stages</p>
                                </div>
                                {!isApproved && !isPending && (
                                    <Link
                                        to={`/apply?step=${currentStep}`}
                                        className="text-xs font-bold text-[#0E254B] transition-colors hover:text-[#C92A2A]"
                                    >
                                        {isDraft ? 'Continue' : 'Start'} →
                                    </Link>
                                )}
                            </div>
                            <ol className="divide-y divide-slate-50">
                                {steps.map((step) => {
                                    const isCurrent = !step.done && step.number === currentStep;
                                    return (
                                        <li key={step.number} className="flex items-center gap-3 px-6 py-3">
                                            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                                                step.done
                                                    ? 'bg-green-500 text-white'
                                                    : isCurrent
                                                    ? 'bg-[#0E254B] text-white ring-4 ring-[#0E254B]/15'
                                                    : 'bg-slate-100 text-slate-400'
                                            }`}>
                                                {step.done ? (
                                                    <svg className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                                    </svg>
                                                ) : step.number}
                                            </span>
                                            <span className={`text-sm ${step.done ? 'text-slate-500' : isCurrent ? 'font-semibold text-[#0E254B]' : 'text-slate-400'}`}>
                                                {step.label}
                                            </span>
                                            {isCurrent && (
                                                <span className="ml-auto text-[10px] font-bold uppercase tracking-wider text-[#0E254B]">Current</span>
                                            )}
                                            {step.done && (
                                                <span className="ml-auto text-[10px] font-bold uppercase tracking-wider text-green-600">Done</span>
                                            )}
                                        </li>
                                    );
                                })}
                            </ol>
                        </div>
                    )}

                    {/* Application tracking */}
                    <div className={`overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-sm ${isApproved ? '' : 'lg:col-span-2'}`}>
                        <div className="border-b border-slate-100 px-6 py-4">
                            <p className="font-bold text-[#0E254B]">Application Tracking</p>
                            <p className="mt-0.5 text-xs text-slate-400">Where your application stands</p>
                        </div>
                        <div className="p-6">
                            <div className={`mb-4 rounded-xl px-4 py-3 ${
                                isPending ? 'border border-amber-200 bg-amber-50' :
                                isApproved ? 'border border-green-200 bg-green-50' :
                                needsAction ? 'border border-red-200 bg-red-50' :
                                'border border-slate-200 bg-slate-50'
                            }`}>
                                <div className="flex items-center gap-2">
                                    <span className={`h-2 w-2 rounded-full ${statusCfg.dot}`} />
                                    <p className={`text-sm font-bold ${
                                        isPending ? 'text-amber-800' :
                                        isApproved ? 'text-green-800' :
                                        needsAction ? 'text-red-800' :
                                        'text-slate-600'
                                    }`}>{statusCfg.label}</p>
                                </div>
                                <p className={`mt-1 text-xs leading-relaxed ${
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
                                <p className="mb-4 text-xs leading-relaxed text-slate-500">Remarks: {application.remarks}</p>
                            )}

                            <Link
                                to="/student/tracking"
                                className="block w-full rounded-lg border border-slate-300 px-4 py-2.5 text-center text-xs font-bold text-slate-600 transition-colors hover:border-slate-400 hover:bg-slate-50"
                            >
                                View Full Tracking
                            </Link>
                        </div>
                    </div>
                </div>

                {/* Quick links */}
                <div>
                    <h3 className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Quick Links</h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                        {QUICK_LINKS.map((qa) => (
                            <Link
                                key={qa.to}
                                to={qa.to}
                                className="group rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#0E254B]/25 hover:shadow-md"
                            >
                                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#0E254B]/[0.06] text-[#0E254B] transition-colors group-hover:bg-[#0E254B] group-hover:text-white">
                                    {qa.icon}
                                </span>
                                <p className="mt-2.5 text-sm font-bold leading-tight text-[#0E254B]">{qa.label}</p>
                                <p className="mt-0.5 text-xs leading-snug text-slate-500">{qa.desc}</p>
                            </Link>
                        ))}
                    </div>
                </div>

            </div>
        </StudentLayout>
    );
}
