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

const STEP_HINTS = {
    1: 'Complete your personal information',
    2: 'Add your educational background',
    3: 'Add your family background',
    4: 'Capture and submit your requirements',
    5: 'Review and sign to complete',
    6: 'Review your details and submit',
};

const STEP_ACTIONS = {
    1: 'Start',
    2: 'Continue',
    3: 'Continue',
    4: 'Upload Documents',
    5: 'Sign Declaration',
    6: 'Review & Submit',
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

    // Approved scholars can only file a new application after the admin opens
    // re-application for the next period. While closed, the approved
    // application is shown as complete.
    const reapplyOpen = settings.reapplication_open === '1';
    const approvedLocked = isBeneficiary && !reapplyOpen;

    const activeApplication = useMemo(
        () => (newApplication && ['draft', 'incomplete', 'rejected', 'submitted', 'under_review'].includes(newApplication.status)
            ? newApplication
            : null),
        [newApplication],
    );

    const steps = useMemo(() => {
        const base = [
            { number: 1, label: 'Personal Information',                 done: Boolean(details.applicant) },
            { number: 2, label: 'Educational Background',               done: Boolean(details.education) },
            { number: 3, label: 'Family & Financial Background',        done: Boolean(details.family) },
            { number: 4, label: 'Documentary Requirements',             done: Boolean(details.family) },
            { number: 5, label: "Applicant's Declaration",              done: Boolean(activeApplication?.declaration_accepted) },
            { number: 6, label: 'Review & Submit Application',          done: ['submitted', 'under_review', 'approved', 'rejected', 'incomplete'].includes(activeApplication?.status) },
        ];
        return approvedLocked ? base.map((step) => ({ ...step, done: true })) : base;
    }, [details, activeApplication, approvedLocked]);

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
    const totalDocs    = onlineKeysFor(false).length + PHYSICAL_REQUIREMENTS.length;
    const benefitAmt   = `₱${Number(settings.college_benefit ?? 2500).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;
    const academicYear = settings.academic_year ?? '2026–2027';
    const totalSteps   = steps.length;
    const currentStep  = steps.find((step) => !step.done)?.number ?? 6;
    const currentStepLabel = steps.find((step) => step.number === currentStep)?.label ?? steps[steps.length - 1]?.label ?? 'Personal Information';

    const isPending    = ['submitted', 'under_review'].includes(status);
    const isDraft      = status === 'draft' && Boolean(application);
    const isApproved   = isBeneficiary || status === 'approved';

    // Deadline countdown (configured by the admin)
    const deadline     = settings.application_deadline ? new Date(`${settings.application_deadline}T00:00:00`) : new Date('2026-12-31T00:00:00');
    const today        = new Date();
    const daysLeft     = Math.max(0, Math.ceil((deadline - today) / (1000 * 60 * 60 * 24)));
    const deadlineShort = deadline.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
    const deadlineLeft = daysLeft > 0 ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} left` : 'Deadline today';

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
            note: `You are on step ${currentStep} of ${totalSteps}. Complete the form to submit.`,
            tone: 'navy',
        };
    } else if (isApproved) {
        if (reapplyOpen) {
            cta = {
                label: 'Submit New Application',
                to: '/apply',
                note: 'NEAP has no separate renewal form. Submit a complete application with all requirements for the new semester.',
                tone: 'green',
            };
        } else {
            cta = {
                label: 'Applications Closed',
                to: null,
                note: 'Your application is approved. NEAP will announce when the next application period opens.',
                tone: 'green',
                locked: true,
            };
        }
    } else {
        cta = {
            label: 'Apply for NEAP Scholarship',
            to: '/apply',
            note: 'Complete the full NEAP Application Form to apply.',
            tone: 'navy',
        };
    }

    const ctaSub = isPending
        ? 'Wait for NEAP personnel to evaluate'
        : isApproved
        ? (reapplyOpen ? 'No renewal form — submit full requirements' : 'Next application period not yet open')
        : isDraft || status === 'none'
        ? `Step ${currentStep}: ${currentStepLabel}`
        : 'Submit a complete application';

    const heroTone = {
        navy:  'from-[#071A33] via-[#0D284D] to-[#124E70]',
        amber: 'from-[#422900] via-[#744A08] to-[#A66A0C]',
        green: 'from-[#06351F] via-[#0B5335] to-[#14724A]',
    }[cta.tone];

    const btnTone = {
        navy:  'bg-gradient-to-r from-[#E25545] to-[#C92A2A] hover:from-[#D9493A] hover:to-[#B92323] text-white shadow-red-950/20',
        amber: 'bg-white hover:bg-amber-50 text-[#744A08] shadow-amber-950/10',
        green: 'bg-white hover:bg-emerald-50 text-[#0B5335] shadow-emerald-950/10',
    }[cta.tone];

    const ctaSubTone = {
        navy:  'text-white/80',
        amber: 'text-[#744A08]/70',
        green: 'text-[#0B5335]/70',
    }[cta.tone];

    // Hero status pill + progress summary.
    const statusBadge = status === 'draft' ? 'Draft / In Progress' : statusCfg.label;
    const progressPct = isDraft
        ? Math.round((currentStep / totalSteps) * 100)
        : status === 'none' ? 0 : 100;
    const progressHeadline = isDraft
        ? `Step ${currentStep} of ${totalSteps} (${progressPct}%)`
        : status === 'none'
        ? 'Not started (0%)'
        : `${statusCfg.label} (${progressPct}%)`;
    const filledSegments = status === 'none'
        ? 0
        : isDraft
        ? Math.min(currentStep, totalSteps)
        : totalSteps;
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
            <div className="w-full pb-0 [@media(max-height:740px)]:pb-24 sm:pb-0">

                {/* Hero + overlapping progress card */}
                <div className="relative">
                    <div className={`page-hero relative isolate overflow-hidden rounded-b-[26px] bg-gradient-to-br text-white shadow-[0_18px_45px_-24px_rgba(7,26,51,0.65)] ring-1 ring-white/10 sm:rounded-[28px] ${heroTone}`}>
                        <div className="pointer-events-none absolute inset-0 opacity-[0.16]" aria-hidden="true">
                            <svg className="h-full w-full" viewBox="0 0 420 520" preserveAspectRatio="xMidYMid slice" fill="none">
                                <path d="M-40 430C80 300 130 500 250 360s180-10 260-130" stroke="white" strokeOpacity=".22" strokeWidth="1.2" />
                                <path d="M-60 470C70 330 150 530 280 380s190-20 280-150" stroke="white" strokeOpacity=".12" strokeWidth="1.2" />
                                <circle cx="360" cy="70" r="118" stroke="#F4B400" strokeOpacity=".42" strokeWidth="1.2" />
                                <circle cx="360" cy="70" r="82" stroke="#F4B400" strokeOpacity=".24" strokeWidth="1.2" />
                            </svg>
                        </div>
                        <div className="pointer-events-none absolute -bottom-24 -right-20 h-64 w-64 rounded-full bg-cyan-300/10 blur-2xl" />

                        <div className="relative px-3.5 pb-9 pt-3 sm:px-8 sm:pb-16 sm:pt-7 lg:px-10 lg:pt-8">
                            <div className="flex items-center justify-between gap-2 sm:gap-3">
                                <p className="min-w-0 truncate text-[11px] text-blue-100/75 sm:text-sm">
                                    Welcome back, <span className="font-semibold text-white">{name}</span>
                                </p>
                                <span className="shrink-0 rounded-md border border-white/15 bg-white/[0.10] px-2 py-1 text-[8px] font-bold uppercase leading-none tracking-[0.08em] text-white/90 sm:rounded-lg sm:px-3 sm:py-1.5 sm:text-[10px]">
                                    {statusBadge}
                                </span>
                            </div>

                            <h2 className="mt-1.5 max-w-2xl text-[clamp(13px,4.05vw,17px)] font-extrabold leading-[1.12] tracking-[-0.025em] text-white sm:mt-2 sm:text-4xl sm:leading-[1.12]">
                                Naujan Educational Assistance Program <span className="whitespace-nowrap">(NEAP)</span>
                            </h2>

                            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 sm:mt-4 sm:gap-2">
                                {refNo && (
                                    <div className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.08] px-2 py-1 text-[10px] font-semibold leading-none tracking-wide text-blue-50 sm:gap-2 sm:rounded-xl sm:px-3 sm:py-1.5 sm:text-[11px]">
                                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />
                                        Ref: {refNo}
                                        <button
                                            type="button"
                                            onClick={copyReference}
                                            className="ml-0.5 rounded p-0.5 text-amber-200 transition-colors hover:bg-white/10 hover:text-white"
                                            title={copiedRef ? 'Copied' : 'Copy reference number'}
                                            aria-label="Copy reference number"
                                        >
                                            {copiedRef ? (
                                                <svg className="h-3 w-3 sm:h-3.5 sm:w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                                </svg>
                                            ) : (
                                                <svg className="h-3 w-3 sm:h-3.5 sm:w-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 8.25V6a2.25 2.25 0 0 0-2.25-2.25H6A2.25 2.25 0 0 0 3.75 6v8.25A2.25 2.25 0 0 0 6 16.5h2.25m8.25-8.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-7.5A2.25 2.25 0 0 1 8.25 18v-7.5a2.25 2.25 0 0 1 2.25-2.25h6Z" />
                                                </svg>
                                            )}
                                        </button>
                                    </div>
                                )}
                                <span className="inline-flex items-center gap-1.5 rounded-md bg-[#E0A82B] px-2 py-1 text-[10px] font-bold leading-none text-[#2B1D00] shadow-sm shadow-black/10 sm:gap-2 sm:rounded-xl sm:px-3 sm:py-1.5 sm:text-[11px]">
                                    <svg className="h-3 w-3 sm:h-3.5 sm:w-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
                                    </svg>
                                    Deadline: {deadlineShort} · {deadlineLeft}
                                </span>
                            </div>

                            <p className="mt-3 hidden max-w-xl text-[13px] leading-relaxed text-blue-50/70 sm:block">{cta.note}</p>

                            <div className="mt-2 hidden flex-wrap items-center gap-1.5 text-[9px] font-semibold text-blue-50/70 sm:mt-4 sm:flex sm:gap-2 sm:text-[11px]">
                                <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] px-2 py-0.5 ring-1 ring-white/10 sm:gap-1.5 sm:px-3 sm:py-1">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
                                    AY {academicYear}
                                </span>
                                <span className="rounded-full bg-white/[0.07] px-2 py-0.5 ring-1 ring-white/10 sm:px-3 sm:py-1">
                                    {isApproved ? 'Existing Beneficiary' : 'New Applicant'}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Application Progress card overlapping the hero */}
                    <div className="relative z-10 -mt-7 px-3 sm:-mt-12 sm:px-0">
                        <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-[0_16px_40px_-24px_rgba(15,37,75,0.38)] sm:rounded-3xl sm:p-6">
                            <div className="flex items-center justify-between gap-2">
                                <p className="min-w-0 text-[11.5px] font-extrabold leading-tight text-[#0E254B] sm:text-base">
                                    Application Progress: {progressHeadline}
                                </p>
                                <span className="shrink-0 text-[12px] font-extrabold text-[#0E254B] sm:text-lg">{progressPct}%</span>
                            </div>

                            <div className="mt-2.5 flex items-center gap-1 sm:mt-4 sm:gap-2">
                                {Array.from({ length: totalSteps }).map((_, index) => (
                                    <span
                                        key={index}
                                        className={`h-1.5 flex-1 rounded-full transition-colors sm:h-2.5 ${
                                            index < filledSegments ? 'bg-[#D99A1F]' : 'bg-slate-200'
                                        }`}
                                    />
                                ))}
                            </div>

                            <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-5 sm:gap-3">
                                <div className="rounded-xl border border-slate-200 bg-slate-50/50 px-2.5 py-2 sm:rounded-2xl sm:px-4 sm:py-3.5">
                                    <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-500 sm:gap-2 sm:text-xs">
                                        <span className="flex h-4 w-4 items-center justify-center rounded bg-slate-200/70 text-slate-500 sm:h-6 sm:w-6 sm:rounded-lg">
                                            <svg className="h-2.5 w-2.5 sm:h-3.5 sm:w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
                                            </svg>
                                        </span>
                                        Requirements
                                    </div>
                                    <p className="mt-1.5 text-[12px] font-extrabold leading-tight text-[#0E254B] sm:mt-2 sm:text-base">
                                        {docsCount} of {totalDocs} <span className="text-[10.5px] font-semibold text-slate-600 sm:text-sm">Submitted</span>
                                    </p>
                                </div>
                                <div className="rounded-xl border border-slate-200 bg-slate-50/50 px-2.5 py-2 sm:rounded-2xl sm:px-4 sm:py-3.5">
                                    <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-500 sm:gap-2 sm:text-xs">
                                        <span className="flex h-4 w-4 items-center justify-center rounded bg-slate-200/70 text-slate-500 sm:h-6 sm:w-6 sm:rounded-lg">
                                            <svg className="h-2.5 w-2.5 sm:h-3.5 sm:w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                                            </svg>
                                        </span>
                                        Grant Allocation
                                    </div>
                                    <p className="mt-1.5 text-[12px] font-extrabold leading-tight text-[#0E254B] sm:mt-2 sm:text-base">
                                        {benefitAmt}<span className="ml-0.5 text-[10px] font-semibold text-slate-400 sm:ml-1 sm:text-xs"> / sem</span>
                                    </p>
                                </div>
                            </div>

                            {cta.locked ? (
                                <div
                                    className={`mt-3 flex w-full flex-col items-center justify-center rounded-xl px-4 py-2 text-center shadow-lg sm:mt-5 sm:rounded-2xl sm:py-3.5 ${btnTone}`}
                                    role="status"
                                >
                                    <span className="inline-flex items-center justify-center gap-1.5 text-[13px] font-extrabold leading-tight sm:gap-2 sm:text-[15px]">
                                        {cta.label}
                                    </span>
                                    <span className={`mt-0.5 text-[9.5px] font-medium leading-tight sm:text-[11px] ${ctaSubTone}`}>{ctaSub}</span>
                                </div>
                            ) : (
                                <Link
                                    to={cta.to}
                                    className={`group mt-3 flex w-full flex-col items-center justify-center rounded-xl px-4 py-2 text-center shadow-lg transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl active:translate-y-0 sm:mt-5 sm:rounded-2xl sm:py-3.5 ${btnTone}`}
                                >
                                    <span className="inline-flex items-center justify-center gap-1.5 text-[13px] font-extrabold leading-tight sm:gap-2 sm:text-[15px]">
                                        {cta.label}
                                        <svg className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 sm:h-4 sm:w-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                                        </svg>
                                    </span>
                                    <span className={`mt-0.5 text-[9.5px] font-medium leading-tight sm:text-[11px] ${ctaSubTone}`}>{ctaSub}</span>
                                </Link>
                            )}
                        </div>
                    </div>
                </div>

                {/* Application Stages card */}
                <div className="mt-3 px-3 sm:mt-5 sm:px-0">
                    <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-[0_12px_35px_-24px_rgba(15,37,75,0.28)] sm:rounded-3xl sm:p-6">
                        <div className="flex items-center justify-between gap-2">
                            <h3 className="text-[13px] font-extrabold text-[#0E254B] sm:text-base">Application Stages</h3>
                            <span className="rounded-md bg-slate-100 px-2 py-1 text-[9.5px] font-bold leading-none text-[#0E254B] sm:rounded-lg sm:px-3 sm:py-1.5 sm:text-xs">
                                {completedSteps} of {totalSteps} Completed
                            </span>
                        </div>

                        <ol className="mt-2.5 space-y-0.5 sm:mt-4 sm:space-y-2">
                            {steps.map((step) => {
                                const isCurrent = !step.done && step.number === currentStep;
                                const isLocked = !step.done && !isCurrent;

                                if (isCurrent) {
                                    return (
                                        <li key={step.number} className="rounded-xl border-2 border-[#0E254B] bg-slate-50/60 px-2.5 py-2 sm:rounded-2xl sm:px-4 sm:py-3.5">
                                            <div className="flex items-center justify-between gap-2 sm:gap-4">
                                                <div className="min-w-0">
                                                    <span className="inline-block rounded bg-[#0E254B] px-1.5 py-0.5 text-[7.5px] font-bold uppercase leading-none tracking-[0.1em] text-white sm:text-[9px]">
                                                        Current Step
                                                    </span>
                                                    <p className="mt-1.5 text-[12px] font-extrabold leading-tight text-[#0E254B] sm:text-sm">
                                                        {step.number}. {step.label}
                                                    </p>
                                                    <p className="mt-0.5 text-[9.5px] leading-tight text-slate-500 sm:text-xs">
                                                        {STEP_HINTS[step.number] ?? 'Complete this stage to continue'}
                                                    </p>
                                                </div>
                                                <Link
                                                    to={`/apply?step=${step.number}`}
                                                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#0E254B]/25 bg-white px-2.5 py-1.5 text-[10px] font-bold leading-none text-[#0E254B] transition-colors hover:bg-slate-50 sm:gap-1.5 sm:rounded-xl sm:px-3.5 sm:py-2 sm:text-xs"
                                                >
                                                    {STEP_ACTIONS[step.number] ?? 'Continue'}
                                                    <span aria-hidden="true">→</span>
                                                </Link>
                                            </div>
                                        </li>
                                    );
                                }

                                return (
                                    <li key={step.number} className="flex items-center gap-2 rounded-xl px-2 py-1.5 sm:gap-3 sm:px-3 sm:py-2.5">
                                        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full sm:h-6 sm:w-6 ${
                                            step.done ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-400'
                                        }`}>
                                            {step.done ? (
                                                <svg className="h-3 w-3 sm:h-3.5 sm:w-3.5" fill="none" stroke="currentColor" strokeWidth="2.8" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                                </svg>
                                            ) : (
                                                <svg className="h-3 w-3 sm:h-3.5 sm:w-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                                                </svg>
                                            )}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <p className={`text-[11.5px] leading-tight sm:text-[13px] ${
                                                isLocked ? 'font-medium text-slate-400' : 'font-semibold text-slate-800'
                                            }`}>
                                                {step.number}. {step.label}
                                            </p>
                                            {step.number === 4 && step.done && (
                                                <p className="mt-0.5 text-[9px] font-medium leading-tight text-slate-400 sm:text-[11px]">
                                                    {docsCount}/{totalDocs} documents
                                                </p>
                                            )}
                                        </div>
                                        <span className={`shrink-0 rounded-md px-2 py-0.5 text-[9px] font-bold leading-none sm:text-[10px] ${
                                            step.done ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                                        }`}>
                                            {step.done ? 'Completed' : 'Locked'}
                                        </span>
                                    </li>
                                );
                            })}
                        </ol>
                    </div>
                </div>

            </div>
        </StudentLayout>
    );
}
