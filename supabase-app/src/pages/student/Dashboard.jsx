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
import { PHYSICAL_REQUIREMENTS, onlineKeysFor } from '@/constants/scholarship';

const STATUS_CONFIG = {
    draft:        { label: 'Draft',          color: 'bg-slate-100 text-slate-600',   dot: 'bg-slate-400' },
    submitted:    { label: 'Under Review',   color: 'bg-amber-100 text-amber-700',   dot: 'bg-amber-500' },
    under_review: { label: 'Under Review',   color: 'bg-amber-100 text-amber-700',   dot: 'bg-amber-500' },
    approved:     { label: 'Approved',       color: 'bg-green-100 text-green-700',   dot: 'bg-green-500' },
    rejected:     { label: 'Rejected',       color: 'bg-red-100 text-red-700',       dot: 'bg-red-500' },
    incomplete:   { label: 'Incomplete',     color: 'bg-orange-100 text-orange-700', dot: 'bg-orange-500' },
    none:         { label: 'No Application', color: 'bg-slate-100 text-slate-500',   dot: 'bg-slate-300' },
};

export default function Dashboard() {
    const { user, fullName } = useAuth();
    const [loading, setLoading] = useState(true);
    const [application, setApplication] = useState(null);
    const [newApplication, setNewApplication] = useState(null);
    const [details, setDetails] = useState({});
    const [documents, setDocuments] = useState([]);
    const [isBeneficiary, setIsBeneficiary] = useState(false);
    const [settings, setSettings] = useState({});
    const [copiedRef, setCopiedRef] = useState(false);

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

    // An approved application is history — the next submission is a brand-new
    // full application, so its declaration/submit steps start over.
    const activeApplication = useMemo(
        () => (newApplication && ['draft', 'incomplete', 'rejected', 'submitted', 'under_review'].includes(newApplication.status)
            ? newApplication
            : null),
        [newApplication],
    );

    const steps = useMemo(() => ([
        { number: 1, label: 'Personal Information',                 done: Boolean(details.applicant) },
        { number: 2, label: 'Educational Background',               done: Boolean(details.education) },
        { number: 3, label: 'Family Background',                    done: Boolean(details.family) },
        { number: 4, label: 'Documentary Requirements',             done: Boolean(details.family) },
        { number: 5, label: "Applicant's Declaration",              done: Boolean(activeApplication?.declaration_accepted) },
        { number: 6, label: 'Review Application / Submit Application', done: ['submitted', 'under_review', 'approved', 'rejected', 'incomplete'].includes(activeApplication?.status) },
    ]), [details, activeApplication]);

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
    const currentStep  = steps.find((step) => !step.done)?.number ?? 6;

    const isPending    = ['submitted', 'under_review'].includes(status);
    const isDraft      = status === 'draft' && Boolean(application);
    const isApproved   = isBeneficiary || status === 'approved';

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
    } else if (isDraft) {
        cta = {
            label: 'Continue Your Application',
            to: `/apply?step=${currentStep}`,
            note: `You are on step ${currentStep} of ${steps.length}. Complete the form to submit.`,
            tone: 'navy',
        };
    } else if (isApproved) {
        cta = {
            label: 'Submit New Application',
            to: '/apply',
            note: 'NEAP has no separate renewal form. Submit a complete application with all requirements for the new semester.',
            tone: 'green',
        };
    } else {
        cta = {
            label: 'Apply for NEAP Scholarship',
            to: '/apply',
            note: 'Complete the full NEAP Application Form to apply.',
            tone: 'navy',
        };
    }

    const heroTone = {
        navy:  'from-[#071A33] via-[#0D284D] to-[#124E70]',
        amber: 'from-[#422900] via-[#744A08] to-[#A66A0C]',
        green: 'from-[#06351F] via-[#0B5335] to-[#14724A]',
    }[cta.tone];

    const btnTone = {
        navy:  'bg-gradient-to-r from-[#E25545] to-[#C92A2A] hover:from-[#D9493A] hover:to-[#B92323] text-white shadow-red-950/20',
        amber: 'bg-white hover:bg-amber-50 text-[#744A08]',
        green: 'bg-white hover:bg-emerald-50 text-[#0B5335]',
    }[cta.tone];

    // Progress bar inside the hero (pictured layout).
    const progressPct = isDraft
        ? Math.round((currentStep / steps.length) * 100)
        : status === 'none' ? 0 : 100;
    const progressLabel = isDraft ? `Step ${currentStep} of ${steps.length}` : statusCfg.label;
    const completedSteps = steps.filter((step) => step.done).length;

    const copyReference = async () => {
        if (!refNo) return;
        try {
            await navigator.clipboard.writeText(refNo);
            setCopiedRef(true);
            window.setTimeout(() => setCopiedRef(false), 1600);
        } catch {
            // Clipboard access can be blocked; the reference stays visible.
        }
    };

    return (
        <StudentLayout
            title="Dashboard"
            subtitle="Your scholarship application, requirements and benefits at a glance."
        >
            <div className="w-full space-y-3 pb-0 [@media(max-height:740px)]:pb-24 sm:space-y-6 sm:pb-0">

                {/* Welcome + primary call to action */}
                <div className={`page-hero relative isolate overflow-hidden rounded-b-[28px] bg-gradient-to-br text-white shadow-[0_18px_45px_-24px_rgba(7,26,51,0.65)] ring-1 ring-white/10 sm:rounded-[28px] ${heroTone}`}>
                    <div className="pointer-events-none absolute inset-0 opacity-[0.16]" aria-hidden="true">
                        <svg className="h-full w-full" viewBox="0 0 420 520" preserveAspectRatio="xMidYMid slice" fill="none">
                            <path d="M-40 430C80 300 130 500 250 360s180-10 260-130" stroke="white" strokeOpacity=".22" strokeWidth="1.2" />
                            <path d="M-60 470C70 330 150 530 280 380s190-20 280-150" stroke="white" strokeOpacity=".12" strokeWidth="1.2" />
                            <circle cx="360" cy="70" r="118" stroke="#F4B400" strokeOpacity=".42" strokeWidth="1.2" />
                            <circle cx="360" cy="70" r="82" stroke="#F4B400" strokeOpacity=".24" strokeWidth="1.2" />
                        </svg>
                    </div>
                    <div className="pointer-events-none absolute -bottom-24 -right-20 h-64 w-64 rounded-full bg-cyan-300/10 blur-2xl" />

                    <div className="relative p-3.5 sm:p-7 lg:p-8">
                        <div className="hidden items-center justify-between gap-3 sm:flex">
                            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-blue-50/80">
                                <span className="h-1.5 w-1.5 rounded-full bg-amber-300 shadow-[0_0_0_3px_rgba(252,211,77,0.14)]" />
                                Scholarship Portal
                            </span>
                            <span className="rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white/75">
                                {statusCfg.label}
                            </span>
                        </div>

                        <div className="sm:mt-5">
                            <div className="flex items-center justify-between gap-2">
                                <p className="text-[11px] text-blue-100/70 sm:text-sm">Welcome back, <span className="font-semibold text-white">{name}</span></p>
                                <span className="rounded-full border border-white/15 bg-white/[0.08] px-2 py-0.5 text-[8px] font-bold uppercase tracking-wider text-white/75 sm:hidden">
                                    {statusCfg.label}
                                </span>
                            </div>
                            <h2 className="mt-1 max-w-2xl text-[19px] font-extrabold leading-[1.05] tracking-[-0.025em] text-white sm:mt-1.5 sm:text-4xl sm:leading-[1.12]">
                                Naujan Educational<br className="hidden sm:block" /> Assistance Program
                            </h2>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 sm:mt-4 sm:gap-2">
                            {refNo && (
                                <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/25 bg-amber-300/[0.12] px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-amber-100 sm:gap-2 sm:rounded-xl sm:px-3 sm:py-1.5 sm:text-[11px]">
                                    <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
                                    Ref: {refNo}
                                    <button
                                        type="button"
                                        onClick={copyReference}
                                        className="ml-0.5 rounded-md p-0.5 text-amber-200 transition-colors hover:bg-white/10 hover:text-white"
                                        title={copiedRef ? 'Copied' : 'Copy reference number'}
                                        aria-label="Copy reference number"
                                    >
                                        {copiedRef ? (
                                            <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                            </svg>
                                        ) : (
                                            <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 8.25V6a2.25 2.25 0 0 0-2.25-2.25H6A2.25 2.25 0 0 0 3.75 6v8.25A2.25 2.25 0 0 0 6 16.5h2.25m8.25-8.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-7.5A2.25 2.25 0 0 1 8.25 18v-7.5a2.25 2.25 0 0 1 2.25-2.25h6Z" />
                                            </svg>
                                        )}
                                    </button>
                                </div>
                            )}
                            <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.07] px-2.5 py-0.5 text-[10px] font-semibold text-blue-50/80 sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-[11px]">
                                <svg className="h-3 w-3 text-amber-200 sm:h-3.5 sm:w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
                                </svg>
                                <span className="sm:hidden">{deadline.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })} · {daysLeft}d left</span>
                                <span className="hidden sm:inline">{deadlineText}</span>
                                <span className="hidden text-blue-100/50 sm:inline">· {daysLeft} days left</span>
                            </span>
                        </div>

                        <p className="mt-3 hidden max-w-xl text-[13px] leading-relaxed text-blue-50/70 sm:block">{cta.note}</p>

                        <div className="mt-2.5 rounded-xl border border-white/10 bg-white/[0.075] p-1.5 shadow-inner shadow-black/5 backdrop-blur-sm sm:mt-5 sm:rounded-2xl sm:p-4">
                            <div className="flex items-center justify-between gap-3 sm:items-end">
                                <div>
                                    <p className="hidden text-[8px] font-bold uppercase tracking-[0.14em] text-blue-100/55 sm:block sm:text-[10px]">Application progress</p>
                                    <p className="text-[11px] font-bold text-white sm:mt-1 sm:text-sm">{progressLabel}</p>
                                </div>
                                <span className="text-base font-extrabold tracking-tight text-amber-300 sm:text-2xl">{progressPct}<span className="text-[10px] sm:text-sm">%</span></span>
                            </div>
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-black/20 ring-1 ring-inset ring-white/10 sm:mt-3 sm:h-2.5">
                                <div
                                    className="h-full rounded-full bg-gradient-to-r from-[#F4B400] via-[#FFD166] to-[#F4B400] shadow-[0_0_14px_rgba(244,180,0,0.35)] transition-all duration-500"
                                    style={{ width: `${progressPct}%` }}
                                />
                            </div>
                        </div>

                        <div className="mt-2 grid grid-cols-2 gap-2 sm:mt-3 sm:gap-2.5">
                            <div className="rounded-xl border border-white/10 bg-white/[0.07] p-1 sm:rounded-2xl sm:p-3.5">
                                <div className="flex items-center gap-1.5 text-[9px] font-semibold text-blue-50/65 sm:gap-2 sm:text-[11px]">
                                    <span className="flex h-4 w-4 items-center justify-center rounded bg-amber-300/15 text-amber-200 sm:h-7 sm:w-7 sm:rounded-lg">
                                        <svg className="h-2.5 w-2.5 sm:h-4 sm:w-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" />
                                        </svg>
                                    </span>
                                    Requirements
                                </div>
                                <p className="text-[15px] font-extrabold leading-tight text-white sm:mt-2 sm:text-lg">{docsCount}<span className="text-[10px] font-semibold text-blue-100/50 sm:text-xs">/{onlineKeysFor(false).length + PHYSICAL_REQUIREMENTS.length}</span></p>
                            </div>
                            <div className="rounded-xl border border-white/10 bg-white/[0.07] p-1 sm:rounded-2xl sm:p-3.5">
                                <div className="flex items-center gap-1.5 text-[9px] font-semibold text-blue-50/65 sm:gap-2 sm:text-[11px]">
                                    <span className="flex h-4 w-4 items-center justify-center rounded bg-emerald-300/15 text-emerald-200 sm:h-7 sm:w-7 sm:rounded-lg">
                                        <svg className="h-2.5 w-2.5 sm:h-4 sm:w-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M21 11.25v8.25a1.5 1.5 0 0 1-1.5 1.5H5.25a1.5 1.5 0 0 1-1.5-1.5v-8.25M12 4.875A2.625 2.625 0 1 0 9.375 7.5H12m0-2.625V7.5m0-2.625A2.625 2.625 0 1 1 14.625 7.5H12m0 0V21m-8.625-9.75h18c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125h-18c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125Z" />
                                        </svg>
                                    </span>
                                    Benefits
                                </div>
                                <p className="text-[15px] font-extrabold leading-tight text-white sm:mt-2 sm:text-lg">{benefitAmt}<span className="ml-0.5 text-[9px] font-semibold text-blue-100/50 sm:ml-1 sm:text-[10px]">/ sem</span></p>
                            </div>
                        </div>

                        <div className="mt-2 hidden flex-wrap items-center gap-1.5 text-[9px] font-semibold text-blue-50/70 sm:mt-4 sm:flex sm:gap-2 sm:text-[11px]">
                            <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] px-2 py-0.5 ring-1 ring-white/10 sm:gap-1.5 sm:px-3 sm:py-1">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
                                AY {academicYear}
                            </span>
                            <span className="rounded-full bg-white/[0.07] px-2 py-0.5 ring-1 ring-white/10 sm:px-3 sm:py-1">
                                {isApproved ? 'Existing Beneficiary' : 'New Applicant'}
                            </span>
                        </div>

                        <Link
                            to={cta.to}
                            className={`group mt-2.5 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-extrabold shadow-lg transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl active:translate-y-0 sm:mt-5 sm:w-auto sm:min-w-[260px] sm:rounded-2xl sm:px-6 sm:py-4 sm:text-[15px] ${btnTone}`}
                        >
                            {cta.label}
                            <svg className="h-4 w-4 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                            </svg>
                        </Link>
                    </div>
                </div>

                {/* Application form progress */}
                <div className="overflow-hidden rounded-[20px] border border-slate-200/80 bg-white shadow-[0_12px_35px_-24px_rgba(15,37,75,0.28)] sm:rounded-[24px]">
                    <div className="flex items-center gap-2.5 border-b border-slate-100 px-3 py-2 sm:gap-3 sm:px-6 sm:py-5">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0E254B]/[0.06] text-[#0E254B] sm:h-11 sm:w-11 sm:rounded-2xl">
                            <svg className="h-4 w-4 sm:h-5 sm:w-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                            </svg>
                        </span>
                        <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-extrabold text-[#0E254B] sm:text-base">Scholarship Application</p>
                            <p className="text-[9px] text-slate-400 sm:mt-0.5 sm:text-xs">NEAP Application Form · 6 stages</p>
                        </div>
                        <div className="text-right">
                            <p className="text-xs font-extrabold text-[#0E254B] sm:text-sm">{completedSteps}<span className="text-[10px] text-slate-400 sm:text-xs">/{steps.length}</span></p>
                            <p className="text-[8px] font-bold uppercase tracking-wider text-slate-400 sm:text-[9px]">Completed</p>
                        </div>
                    </div>
                    <ol className="p-1.5 sm:space-y-1 sm:p-4">
                        {steps.map((step) => {
                            const isCurrent = !step.done && step.number === currentStep;
                            return (
                                <li key={step.number} className={`flex items-center gap-2 rounded-xl px-2 py-2 transition-colors sm:gap-3 sm:rounded-2xl sm:px-3 sm:py-3 ${isCurrent ? 'bg-blue-50/80 ring-1 ring-blue-100' : 'hover:bg-slate-50'}`}>
                                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold sm:h-8 sm:w-8 sm:rounded-xl sm:text-xs ${
                                        step.done
                                            ? 'bg-emerald-500 text-white shadow-sm shadow-emerald-500/20'
                                            : isCurrent
                                            ? 'bg-[#0E254B] text-white shadow-md shadow-[#0E254B]/20'
                                            : 'bg-slate-100 text-slate-400'
                                    }`}>
                                        {step.done ? (
                                            <svg className="h-3.5 w-3.5 sm:h-4 sm:w-4" fill="none" stroke="currentColor" strokeWidth="2.6" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                            </svg>
                                        ) : step.number}
                                    </span>
                                    <span className={`min-w-0 flex-1 text-[11px] leading-tight sm:text-[13px] sm:leading-snug ${step.done ? 'text-slate-500' : isCurrent ? 'font-bold text-[#0E254B]' : 'text-slate-400'}`}>
                                        {step.label}
                                    </span>
                                    {isCurrent && (
                                        <span className="shrink-0 rounded-full bg-[#0E254B] px-2 py-0.5 text-[8px] font-bold uppercase tracking-wider text-white sm:px-2.5 sm:py-1 sm:text-[9px]">Current</span>
                                    )}
                                    {step.done && (
                                        <span className="shrink-0 text-[8px] font-bold uppercase tracking-wider text-emerald-600 sm:text-[9px]">Done</span>
                                    )}
                                </li>
                            );
                        })}
                    </ol>
                    {!isPending && (
                        <div className="hidden border-t border-slate-100 px-4 py-3 sm:block sm:px-6">
                            <Link
                                to={`/apply?step=${currentStep}`}
                                className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-xs font-bold text-[#0E254B] transition-colors hover:bg-slate-100"
                            >
                                {isDraft ? 'Continue application' : 'Start application'}
                                <span aria-hidden="true">→</span>
                            </Link>
                        </div>
                    )}
                </div>

            </div>
        </StudentLayout>
    );
}
