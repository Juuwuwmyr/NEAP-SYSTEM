import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import {
    fetchApprovedApplication,
    fetchDocumentRequests,
    fetchDocuments,
    fetchFullApplication,
    fetchLatestApplication,
    fetchScholarshipBenefit,
    fetchSettings,
} from '@/lib/data';
import PageSkeleton from '@/components/PageSkeleton';
import {
    APPLICATION_STEPS,
    PHYSICAL_REQUIREMENTS,
    documentLabel,
    onlineKeysFor,
} from '@/constants/scholarship';
import { formatDate } from '@/lib/format';
import { formatBenefitAmount } from '@/lib/scholarship';

const STATUS_CONFIG = {
    draft:        { label: 'Draft',            dot: 'bg-slate-300' },
    submitted:    { label: 'Submitted',        dot: 'bg-sky-300' },
    under_review: { label: 'Under Review',     dot: 'bg-amber-300' },
    approved:     { label: 'Approved',         dot: 'bg-emerald-300' },
    waitlisted:   { label: 'Waitlisted',       dot: 'bg-violet-300' },
    rejected:     { label: 'Not Approved',     dot: 'bg-red-300' },
    incomplete:   { label: 'Incomplete',       dot: 'bg-orange-300' },
    none:         { label: 'No Application',   dot: 'bg-slate-300' },
};

const HERO_STATUS_TONE = {
    draft:        'bg-white/10 text-white ring-white/20',
    submitted:    'bg-sky-400/20 text-sky-100 ring-sky-300/40',
    under_review: 'bg-amber-400/20 text-amber-100 ring-amber-300/40',
    approved:     'bg-emerald-400/20 text-emerald-100 ring-emerald-300/50',
    waitlisted:   'bg-violet-400/25 text-violet-100 ring-violet-300/40',
    rejected:     'bg-red-400/20 text-red-100 ring-red-300/40',
    incomplete:   'bg-orange-400/20 text-orange-100 ring-orange-300/40',
    none:         'bg-white/10 text-white/85 ring-white/20',
};

const STEP_HINTS = {
    1: 'Personal, address and contact details',
    2: 'School, course and year level',
    3: 'Family, guardian and income details',
    4: 'Submit all required documents',
    5: 'Sign the applicant\'s declaration',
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

// Application statuses that mean the form was already submitted.
const SUBMITTED_STATUSES = ['submitted', 'under_review', 'approved', 'waitlisted', 'rejected'];

const DECISION = {
    none:         { label: 'No Application',            hint: 'Submit an application to start the evaluation.', tone: 'slate' },
    draft:        { label: 'Not Yet Submitted',         hint: 'Your application enters evaluation after you submit it.', tone: 'slate' },
    incomplete:   { label: 'Returned as Incomplete',    hint: 'Complete the requested items and resubmit for evaluation.', tone: 'orange' },
    submitted:    { label: 'Waiting for Evaluation',    hint: 'Your application is queued for NEAP staff evaluation.', tone: 'sky' },
    under_review: { label: 'Under Evaluation',          hint: 'NEAP staff are evaluating your application.', tone: 'amber' },
    approved:     { label: 'Approved',                  hint: 'Your application passed evaluation. You are an NEAP scholar.', tone: 'emerald' },
    waitlisted:   { label: 'Waitlisted',                hint: 'Your application passed evaluation but is on the waitlist. NEAP will contact you if a slot opens.', tone: 'violet' },
    rejected:     { label: 'Not Approved',              hint: 'Your application did not pass evaluation. See Application Tracking for details.', tone: 'red' },
};

const DECISION_TONE = {
    slate:   'border-slate-200 bg-slate-50 text-slate-700',
    sky:     'border-sky-200 bg-sky-50 text-sky-800',
    amber:   'border-amber-200 bg-amber-50 text-amber-800',
    emerald: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    orange:  'border-orange-200 bg-orange-50 text-orange-800',
    violet:  'border-violet-200 bg-violet-50 text-violet-800',
    red:     'border-red-200 bg-red-50 text-red-800',
};

const CTA_TONE = {
    navy:    'bg-[#0E254B] hover:bg-[#143D73]',
    red:     'bg-[#C92A2A] hover:bg-[#AD2121]',
    emerald: 'bg-emerald-700 hover:bg-emerald-800',
};

function CheckIcon({ className = 'h-3.5 w-3.5' }) {
    return (
        <svg className={className} fill="none" stroke="currentColor" strokeWidth="2.8" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
        </svg>
    );
}

function StepMarker({ state, number }) {
    if (state === 'done') {
        return (
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                <CheckIcon className="h-3 w-3" />
            </span>
        );
    }
    if (state === 'action') {
        return (
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-100 text-[12px] font-extrabold text-orange-700 ring-1 ring-orange-300">
                !
            </span>
        );
    }
    if (state === 'current') {
        return (
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0E254B] text-[11px] font-bold text-white">
                {number}
            </span>
        );
    }
    if (state === 'incomplete') {
        return (
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-50 text-[11px] font-bold text-amber-700 ring-1 ring-amber-300">
                {number}
            </span>
        );
    }
    return (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-400 ring-1 ring-slate-200">
            {number}
        </span>
    );
}

function MetricTile({ label, value, pct, tone }) {
    const bar = { navy: 'bg-[#0E254B]', amber: 'bg-[#D99A1F]', emerald: 'bg-emerald-600' }[tone] ?? 'bg-[#0E254B]';
    return (
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-2.5 py-2 sm:px-3 sm:py-2.5">
            <p className="text-[10px] font-semibold leading-tight text-slate-500 sm:text-[11px]">{label}</p>
            <p className="mt-1 text-[15px] font-extrabold leading-none tabular-nums text-[#0E254B] sm:text-lg">{value}</p>
            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                <div className={`h-full rounded-full ${bar}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
            </div>
        </div>
    );
}

function PeriodItem({ label, value, tone = 'navy' }) {
    return (
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2">
            <dt className="text-[10px] font-semibold leading-tight text-slate-500">{label}</dt>
            <dd className={`mt-1 text-[12.5px] font-bold leading-snug ${tone === 'emerald' ? 'text-emerald-700' : 'text-[#0E254B]'}`}>
                {value}
            </dd>
        </div>
    );
}

export default function Dashboard() {
    const { user, fullName } = useAuth();
    const [loading, setLoading] = useState(true);
    const [application, setApplication] = useState(null);
    const [details, setDetails] = useState({});
    const [documents, setDocuments] = useState([]);
    const [requests, setRequests] = useState([]);
    const [isBeneficiary, setIsBeneficiary] = useState(false);
    const [settings, setSettings] = useState({});
    const [benefit, setBenefit] = useState(null);
    const [copiedRef, setCopiedRef] = useState(false);

    useEffect(() => {
        let active = true;
        (async () => {
            if (!user) return;
            try {
                const [app, full, config, approved, currentBenefit] = await Promise.all([
                    fetchLatestApplication(user.id),
                    fetchFullApplication(user.id),
                    fetchSettings(),
                    fetchApprovedApplication(user.id),
                    fetchScholarshipBenefit('college'),
                ]);
                if (!active) return;
                setApplication(app);
                setDetails(full);
                setSettings(config);
                setIsBeneficiary(Boolean(approved));
                setBenefit(currentBenefit);
                if (app) {
                    const [docs, openRequests] = await Promise.all([
                        fetchDocuments(app.id),
                        fetchDocumentRequests(app.id).catch(() => []),
                    ]);
                    if (!active) return;
                    setDocuments(docs ?? []);
                    setRequests(openRequests ?? []);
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
    // re-application for the next period.
    const reapplyOpen = settings.reapplication_open === '1';

    if (loading) {
        return (
            <StudentLayout title="Dashboard" subtitle="Your scholarship application, requirements and benefits at a glance.">
                <PageSkeleton />
            </StudentLayout>
        );
    }

    const status = application?.status ?? 'none';
    const statusCfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.none;
    const name = fullName || 'Student';
    const refNo = application?.reference_no;
    const isRenewal = application?.application_type === 'renewal';

    // ── Real-data progress ──────────────────────────────────────────────────
    const onlineKeys = onlineKeysFor(isRenewal);
    const requiredKeys = [...onlineKeys, ...PHYSICAL_REQUIREMENTS.map((item) => item.key)];
    const documentMap = Object.fromEntries(documents.map((doc) => [doc.document_type, doc]));
    const requiredDocs = requiredKeys.map((key) => documentMap[key]).filter(Boolean);

    const totalDocs = onlineKeys.length + PHYSICAL_REQUIREMENTS.length;
    const submittedCount = requiredDocs.length;
    const verifiedCount = requiredDocs.filter((doc) => doc.document_status === 'verified').length;
    const onlineSubmitted = onlineKeys.filter((key) => documentMap[key]).length;
    const onlineVerified = onlineKeys.filter((key) => documentMap[key]?.document_status === 'verified').length;
    const physicalSubmitted = PHYSICAL_REQUIREMENTS.filter((item) => documentMap[item.key]).length;
    const physicalVerified = PHYSICAL_REQUIREMENTS.filter((item) => documentMap[item.key]?.document_status === 'verified').length;
    const submittedPct = totalDocs ? Math.round((submittedCount / totalDocs) * 100) : 0;
    const verifiedPct = totalDocs ? Math.round((verifiedCount / totalDocs) * 100) : 0;

    // Staff corrections: flagged documents and open document requests.
    const correctionMap = new Map();
    documents.forEach((doc) => {
        if (doc.document_status === 'for_correction' || doc.document_status === 'rejected') {
            correctionMap.set(doc.document_type, {
                key: `doc-${doc.id}`,
                label: documentLabel(doc.document_type, isRenewal),
                note: doc.remarks || (doc.document_status === 'rejected'
                    ? 'This requirement was rejected. Please submit a new copy.'
                    : 'Please submit a corrected copy of this requirement.'),
            });
        }
    });
    requests
        .filter((request) => request.status === 'requested')
        .forEach((request) => {
            correctionMap.set(request.document_type, {
                key: `req-${request.id}`,
                label: documentLabel(request.document_type, isRenewal),
                note: request.message || 'NEAP staff requested an additional or corrected document.',
            });
        });
    const corrections = [...correctionMap.values()];
    const correctionCount = corrections.length;

    // Form stages are derived from the saved records — never assumed.
    const doneByStep = {
        1: Boolean(details.applicant?.last_name && details.applicant?.given_name),
        2: Boolean(details.education?.school_name),
        3: Boolean(details.family?.father_name || details.family?.mother_name),
        4: totalDocs > 0 && submittedCount >= totalDocs && correctionCount === 0,
        5: Boolean(application?.declaration_accepted) || Boolean(application?.submitted_at) || SUBMITTED_STATUSES.includes(status),
        6: Boolean(application?.submitted_at) || SUBMITTED_STATUSES.includes(status),
    };
    const steps = APPLICATION_STEPS.map((label, index) => {
        const number = index + 1;
        return { number, label, done: doneByStep[number] };
    });
    const totalSteps = steps.length;
    const completedStages = steps.filter((step) => step.done).length;
    const currentStep = steps.find((step) => !step.done)?.number ?? null;
    const currentStepLabel = steps.find((step) => step.number === currentStep)?.label ?? '';
    const stagePct = Math.round((completedStages / totalSteps) * 100);

    const isPending = ['submitted', 'under_review'].includes(status);
    const isDraft = ['draft', 'incomplete'].includes(status) && Boolean(application);
    const isApproved = status === 'approved';
    const isWaitlisted = status === 'waitlisted';
    const waitlistRank = Number.isFinite(Number(application?.waitlist_rank)) && application?.waitlist_rank !== null && application?.waitlist_rank !== ''
        ? Number(application.waitlist_rank)
        : null;
    const isLockedApp = ['submitted', 'under_review', 'approved', 'waitlisted'].includes(status);

    // ── Header values from the current grant configuration ────────────────
    const benefitAmt = benefit?.amount !== null && benefit?.amount !== undefined
        ? formatBenefitAmount(benefit.amount, benefit.currency)
        : null;
    const currentAcademicYear = benefit?.academicYear ?? settings.academic_year;
    const currentSemester = benefit?.semester ?? settings.semester;
    const periodLabel = [
        currentAcademicYear ? `AY ${currentAcademicYear}` : null,
        currentSemester || null,
    ].filter(Boolean).join(' · ');

    const deadlineDate = settings.application_deadline
        ? new Date(`${settings.application_deadline}T00:00:00`)
        : null;
    const validDeadline = deadlineDate && !Number.isNaN(deadlineDate.getTime()) ? deadlineDate : null;
    const today = new Date();
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const daysLeft = validDeadline
        ? Math.round((validDeadline - todayStart) / (1000 * 60 * 60 * 24))
        : null;
    const deadlineShort = validDeadline
        ? formatDate(validDeadline, { month: 'short', day: 'numeric' })
        : '';
    // The deadline is only relevant to students who can still apply or finish
    // a draft. Pending applications and closed re-application hide it here.
    const deadlineRelevant = Boolean(validDeadline) && (
        !application
        || ['draft', 'incomplete', 'rejected'].includes(status)
        || (isBeneficiary && reapplyOpen)
    );
    const deadlineLeft = daysLeft === null
        ? ''
        : daysLeft > 0
            ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`
            : daysLeft === 0
                ? 'Deadline today'
                : 'Deadline passed';

    // ── Next action ─────────────────────────────────────────────────────────
    const showCorrections = correctionCount > 0 && !isApproved && !isWaitlisted;
    let cta;
    if (showCorrections) {
        cta = {
            label: 'Review Required Corrections',
            to: '/student/requirements',
            tone: 'red',
            sub: `${correctionCount} requirement${correctionCount === 1 ? '' : 's'} need${correctionCount === 1 ? 's' : ''} your attention.`,
        };
    } else if (isWaitlisted) {
        cta = {
            label: 'Track Application',
            to: '/student/tracking',
            tone: 'navy',
            sub: waitlistRank
                ? `You are on the waitlist at rank #${waitlistRank}. NEAP will contact you if a slot opens — no further action is needed right now.`
                : 'You are on the waitlist. NEAP will contact you if a slot opens — no further action is needed right now.',
        };
    } else if (isPending) {
        cta = {
            label: 'Track Application',
            to: '/student/tracking',
            tone: 'navy',
            sub: 'Wait for NEAP personnel to evaluate the application.',
        };
    } else if (isDraft) {
        cta = {
            label: status === 'incomplete' ? 'Complete Your Application' : 'Continue Your Application',
            to: `/apply?step=${currentStep ?? 1}`,
            tone: 'red',
            sub: currentStep
                ? `You are on stage ${currentStep} of ${totalSteps} — ${currentStepLabel}.`
                : 'Review your details and submit your application.',
        };
    } else if (isApproved) {
        if (reapplyOpen) {
            cta = {
                label: 'Submit New Application',
                to: '/apply',
                tone: 'emerald',
                sub: 'No renewal form — submit a complete application with all requirements for the new semester.',
            };
        } else {
            cta = {
                label: 'Applications Closed',
                locked: true,
                sub: 'Your application is approved. NEAP will announce when the next application period opens.',
            };
        }
    } else if (isBeneficiary && !reapplyOpen) {
        cta = {
            label: 'Applications Closed',
            locked: true,
            sub: 'Re-application for approved scholars is not open yet. NEAP will announce the next application period.',
        };
    } else {
        cta = {
            label: isBeneficiary ? 'Submit New Application' : 'Apply for NEAP Scholarship',
            to: '/apply',
            tone: 'navy',
            sub: 'Complete the full NEAP Application Form to apply.',
        };
    }

    const statusBadge = status === 'draft'
        ? 'Draft / In Progress'
        : status === 'waitlisted'
            ? (waitlistRank ? `Waitlisted · Rank #${waitlistRank}` : 'Waitlisted')
            : statusCfg.label;
    const heroStatusTone = HERO_STATUS_TONE[status] ?? HERO_STATUS_TONE.none;
    const progressHeadline = !application
        ? 'No application started'
        : status === 'draft'
            ? (currentStep ? `In progress · Next: ${currentStepLabel}` : 'Draft in progress')
            : status === 'submitted'
                ? 'Submitted — waiting for evaluation'
                : status === 'under_review'
                    ? 'Under evaluation by NEAP staff'
                    : status === 'approved'
                        ? 'Application approved'
                        : status === 'waitlisted'
                            ? (waitlistRank ? `On the waitlist · Rank #${waitlistRank}` : 'On the waitlist — a slot may still open')
                            : status === 'rejected'
                                ? 'Application not approved'
                                : status === 'incomplete'
                                    ? 'Returned as incomplete'
                                    : `${completedStages} of ${totalSteps} stages completed`;

    const decisionCfg = DECISION[status] ?? DECISION.none;

    let periodMessage;
    if (isApproved || isBeneficiary) {
        periodMessage = reapplyOpen
            ? 'Re-application is open for approved scholars. Submit a complete new application for the new semester — NEAP has no separate renewal form.'
            : 'Re-application for approved scholars is currently closed. NEAP will announce when the next application period opens.';
    } else if (validDeadline && daysLeft >= 0) {
        periodMessage = `New applications are open until ${formatDate(validDeadline)}${settings.academic_year ? ` for AY ${settings.academic_year}` : ''}.`;
    } else if (validDeadline) {
        periodMessage = `The application period closed on ${formatDate(validDeadline)}.`;
    } else {
        periodMessage = 'The next application period has not been announced yet.';
    }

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
            <div className="w-full">

                {/* Hero + overlapping progress card */}
                <div className="relative">
                    <section className="page-hero relative overflow-hidden rounded-b-2xl bg-gradient-to-br from-[#0B1F3F] via-[#0E254B] to-[#143D73] text-white shadow-[0_18px_40px_-26px_rgba(7,26,51,0.7)] ring-1 ring-white/10 sm:rounded-2xl">
                        <div className="pointer-events-none absolute -right-20 -top-24 h-60 w-60 rounded-full bg-white/[0.06] blur-3xl" aria-hidden="true" />
                        <div className="pointer-events-none absolute -bottom-28 -left-16 h-60 w-60 rounded-full bg-[#D5A52C]/[0.08] blur-3xl" aria-hidden="true" />

                        <div className="relative px-4 pb-12 pt-5 sm:px-7 sm:pb-14 sm:pt-6 lg:px-8">
                            <p className="text-[10px] font-bold uppercase leading-snug tracking-[0.14em] text-blue-100/65 sm:text-[11px]">
                                Naujan Educational Assistance Program (NEAP)
                            </p>

                            <div className="mt-1.5 flex items-center justify-between gap-2.5">
                                <p className="min-w-0 truncate text-[15px] font-semibold leading-snug text-white sm:text-lg">
                                    <span className="font-normal text-blue-100/75">Welcome back, </span>
                                    {name}
                                </p>
                                <span className="shrink-0 whitespace-nowrap rounded-full border border-white/15 bg-white/[0.08] px-2.5 py-1 text-[10px] font-semibold leading-none text-blue-50/90">
                                    {isBeneficiary ? 'Existing Beneficiary' : 'New Applicant'}
                                </span>
                            </div>

                            <div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-5">
                                <h2 className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-[18px] font-extrabold leading-none ring-1 sm:text-2xl ${heroStatusTone}`}>
                                    <span className={`h-2 w-2 shrink-0 rounded-full ${statusCfg.dot}`} />
                                    {statusBadge}
                                </h2>
                                {refNo && (
                                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.07] py-1 pl-2.5 pr-1 text-[11px] font-semibold leading-none text-blue-50 sm:text-xs">
                                        <span className="font-medium text-blue-100/60">Ref</span>
                                        <span className="font-mono font-bold tracking-tight text-white">{refNo}</span>
                                        <button
                                            type="button"
                                            onClick={copyReference}
                                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-amber-200 transition-colors hover:bg-white/10 hover:text-white"
                                            title={copiedRef ? 'Copied' : 'Copy reference number'}
                                            aria-label="Copy reference number"
                                        >
                                            {copiedRef ? (
                                                <CheckIcon className="h-3.5 w-3.5" />
                                            ) : (
                                                <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 8.25V6a2.25 2.25 0 0 0-2.25-2.25H6A2.25 2.25 0 0 0 3.75 6v8.25A2.25 2.25 0 0 0 6 16.5h2.25m8.25-8.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-7.5A2.25 2.25 0 0 1 8.25 18v-7.5a2.25 2.25 0 0 1 2.25-2.25h6Z" />
                                                </svg>
                                            )}
                                        </button>
                                    </span>
                                )}
                            </div>

                            <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-3 border-t border-white/10 pt-4 sm:mt-5">
                                <div className="min-w-[132px]">
                                    <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-blue-100/55">Grant allocation</dt>
                                    <dd className="mt-1 text-[13px] font-bold leading-none text-white sm:text-sm">
                                        {benefitAmt ?? 'To be announced'}
                                        {benefitAmt && <span className="font-medium text-blue-100/65"> / semester</span>}
                                    </dd>
                                </div>
                                {periodLabel && (
                                    <div className="min-w-[132px]">
                                        <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-blue-100/55">Academic period</dt>
                                        <dd className="mt-1 text-[13px] font-semibold leading-none text-blue-50/90 sm:text-sm">{periodLabel}</dd>
                                    </div>
                                )}
                                {deadlineRelevant && (
                                    <div className="min-w-[132px]">
                                        <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-blue-100/55">Deadline</dt>
                                        <dd className="mt-1 text-[13px] font-semibold leading-none text-amber-200 sm:text-sm">{deadlineShort} · {deadlineLeft}</dd>
                                    </div>
                                )}
                            </dl>
                        </div>
                    </section>

                    {/* Application Progress card overlapping the hero */}
                    <div className="relative z-10 -mt-8 px-3 sm:-mt-10 sm:px-0">
                        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <h2 className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400">
                                        Application Progress
                                    </h2>
                                    <p className="mt-0.5 text-[13.5px] font-extrabold leading-snug text-[#0E254B] sm:text-base">
                                        {progressHeadline}
                                    </p>
                                </div>
                                <span className="shrink-0 text-xl font-extrabold leading-none tabular-nums text-[#0E254B] sm:text-2xl">
                                    {stagePct}%
                                </span>
                            </div>

                            <div className="mt-3 flex items-center gap-1 sm:gap-1.5" aria-hidden="true">
                                {steps.map((step) => {
                                    const tone = step.number === 4 && correctionCount > 0
                                        ? 'bg-orange-400'
                                        : step.done
                                            ? 'bg-[#D99A1F]'
                                            : step.number === currentStep
                                                ? 'bg-[#0E254B]/25'
                                                : 'bg-slate-200';
                                    return <span key={step.number} className={`h-1.5 flex-1 rounded-full sm:h-2 ${tone}`} />;
                                })}
                            </div>

                            <div className="mt-3 grid grid-cols-3 gap-2 sm:mt-4 sm:gap-3">
                                <MetricTile label="Form stages" value={`${completedStages}/${totalSteps}`} pct={stagePct} tone="navy" />
                                <MetricTile label="Docs submitted" value={`${submittedCount}/${totalDocs}`} pct={submittedPct} tone="amber" />
                                <MetricTile label="Docs verified" value={`${verifiedCount}/${totalDocs}`} pct={verifiedPct} tone="emerald" />
                            </div>

                            {cta.locked ? (
                                <div
                                    role="status"
                                    className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-center"
                                >
                                    <p className="text-sm font-bold text-emerald-800">{cta.label}</p>
                                    <p className="mt-0.5 text-[11.5px] leading-snug text-emerald-700">{cta.sub}</p>
                                </div>
                            ) : (
                                <>
                                    <Link
                                        to={cta.to}
                                        className={`group mt-4 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white transition-colors ${CTA_TONE[cta.tone] ?? CTA_TONE.navy}`}
                                    >
                                        {cta.label}
                                        <svg className="h-4 w-4 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                                        </svg>
                                    </Link>
                                    <p className="mt-1.5 text-center text-[11.5px] leading-snug text-slate-500">{cta.sub}</p>
                                </>
                            )}
                        </div>
                    </div>
                </div>

                <div className="mt-4 space-y-4 px-3 sm:mt-5 sm:space-y-5 sm:px-0">

                    {/* Waitlist status */}
                    {isWaitlisted && (
                        <section className="rounded-2xl border border-violet-200 bg-violet-50 p-4 sm:p-5">
                            <div className="flex items-start gap-3">
                                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-violet-700 ring-1 ring-violet-200">
                                    <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                                    </svg>
                                </span>
                                <div className="min-w-0">
                                    <h3 className="text-sm font-extrabold text-violet-900 sm:text-[15px]">
                                        You are on the waitlist{waitlistRank ? ` · Rank #${waitlistRank}` : ''}
                                    </h3>
                                    <p className="mt-1 text-[12.5px] leading-relaxed text-violet-800">
                                        Your application passed evaluation, but available scholarship slots are currently filled.
                                        You do not need to submit anything else — NEAP will notify you if a slot opens and your application is promoted.
                                    </p>
                                    <Link
                                        to="/student/tracking"
                                        className="mt-3 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-violet-700 px-4 py-2 text-[12.5px] font-bold text-white transition-colors hover:bg-violet-800"
                                    >
                                        View Application Tracking
                                        <span aria-hidden="true">→</span>
                                    </Link>
                                </div>
                            </div>
                        </section>
                    )}

                    {/* Correction requests */}
                    {correctionCount > 0 && !isWaitlisted && (
                        <section className="rounded-2xl border border-orange-200 bg-orange-50 p-4 sm:p-5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-100 text-orange-700 ring-1 ring-orange-200">
                                        <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m0 3.75h.008v.008H12v-.008ZM21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                                        </svg>
                                    </span>
                                    <h3 className="text-sm font-extrabold text-orange-900 sm:text-[15px]">
                                        Requirements need your attention
                                    </h3>
                                </div>
                                <span className="rounded-full bg-orange-100 px-2.5 py-1 text-[10.5px] font-bold leading-none text-orange-800 ring-1 ring-orange-200">
                                    {correctionCount} to fix
                                </span>
                            </div>

                            <ul className="mt-3 space-y-1.5">
                                {corrections.map((item) => (
                                    <li key={item.key} className="rounded-xl bg-white/70 px-3 py-2 ring-1 ring-orange-200/70">
                                        <p className="text-[12.5px] font-bold leading-snug text-orange-900">{item.label}</p>
                                        <p className="mt-0.5 text-[11.5px] leading-snug text-orange-800/85">{item.note}</p>
                                    </li>
                                ))}
                            </ul>

                            <Link
                                to="/student/requirements"
                                className="mt-3 inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#C92A2A] px-4 py-2 text-[13px] font-bold text-white transition-colors hover:bg-[#AD2121]"
                            >
                                Open Requirements to fix
                                <span aria-hidden="true">→</span>
                            </Link>
                        </section>
                    )}

                    <div className="grid gap-4 lg:grid-cols-2 sm:gap-5">

                        {/* Requirements Summary */}
                        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                            <div className="flex items-center justify-between gap-2">
                                <h3 className="text-sm font-extrabold text-[#0E254B] sm:text-base">Requirements Summary</h3>
                                <Link
                                    to="/student/requirements"
                                    className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11.5px] font-bold text-[#0E254B] transition-colors hover:bg-slate-50"
                                >
                                    View Requirements
                                    <span aria-hidden="true">→</span>
                                </Link>
                            </div>

                            <div className="mt-3 grid grid-cols-3 gap-2">
                                <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-2.5 py-2">
                                    <p className="text-[10px] font-semibold leading-tight text-slate-500">Submitted</p>
                                    <p className="mt-1 text-[15px] font-extrabold leading-none tabular-nums text-[#0E254B]">
                                        {submittedCount} of {totalDocs}
                                    </p>
                                </div>
                                <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-2.5 py-2">
                                    <p className="text-[10px] font-semibold leading-tight text-slate-500">Verified</p>
                                    <p className="mt-1 text-[15px] font-extrabold leading-none tabular-nums text-emerald-700">
                                        {verifiedCount} of {totalDocs}
                                    </p>
                                </div>
                                <div className={`rounded-xl border px-2.5 py-2 ${
                                    correctionCount > 0
                                        ? 'border-orange-200 bg-orange-50'
                                        : 'border-slate-200 bg-slate-50/60'
                                }`}>
                                    <p className="text-[10px] font-semibold leading-tight text-slate-500">Needs action</p>
                                    <p className={`mt-1 text-[15px] font-extrabold leading-none tabular-nums ${
                                        correctionCount > 0 ? 'text-orange-700' : 'text-slate-500'
                                    }`}>
                                        {correctionCount}
                                    </p>
                                </div>
                            </div>

                            <dl className="mt-3 space-y-1.5 text-[11.5px] leading-snug text-slate-600">
                                <div className="flex items-start justify-between gap-3">
                                    <dt className="font-semibold text-slate-700">Online submissions</dt>
                                    <dd className="text-right tabular-nums">
                                        {onlineSubmitted} of {onlineKeys.length} submitted · {onlineVerified} verified
                                    </dd>
                                </div>
                                <div className="flex items-start justify-between gap-3">
                                    <dt className="font-semibold text-slate-700">In person at NEAP Office</dt>
                                    <dd className="text-right tabular-nums">
                                        {physicalSubmitted} of {PHYSICAL_REQUIREMENTS.length} submitted · {physicalVerified} verified
                                    </dd>
                                </div>
                            </dl>

                            <p className="mt-3 text-[11.5px] leading-snug text-slate-500">
                                {application
                                    ? `All ${totalDocs} requirements are required for your application — ${onlineKeys.length} online and ${PHYSICAL_REQUIREMENTS.length} in person. There are no optional requirements.`
                                    : `Once you start an application, ${totalDocs} requirements will be required — ${onlineKeys.length} online and ${PHYSICAL_REQUIREMENTS.length} in person. There are no optional requirements.`}
                            </p>

                            <div className="mt-3 grid gap-1.5 rounded-xl bg-slate-50 px-3 py-2.5 text-[11px] leading-snug text-slate-600 sm:grid-cols-3 sm:gap-3">
                                <p><span className="font-bold text-slate-700">Submitted</span> — you sent the requirement to NEAP.</p>
                                <p><span className="font-bold text-slate-700">Verified</span> — NEAP staff checked and accepted the document.</p>
                                <p><span className="font-bold text-slate-700">Approved</span> — your whole application passed evaluation (final decision).</p>
                            </div>
                        </section>

                        {/* Application Stages */}
                        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                            <div className="flex items-center justify-between gap-2">
                                <h3 className="text-sm font-extrabold text-[#0E254B] sm:text-base">Application Stages</h3>
                                <span className="rounded-md bg-slate-100 px-2.5 py-1 text-[10.5px] font-bold leading-none text-[#0E254B]">
                                    {completedStages} of {totalSteps} completed
                                </span>
                            </div>

                            <ol className="mt-3 space-y-1.5">
                                {steps.map((step) => {
                                    const isAction = step.number === 4 && correctionCount > 0;
                                    const isMissingDocs = step.number === 4 && !step.done && correctionCount === 0;
                                    const state = isAction
                                        ? 'action'
                                        : step.done
                                            ? 'done'
                                            : !isLockedApp && step.number === currentStep
                                                ? 'current'
                                                : isMissingDocs
                                                    ? 'incomplete'
                                                    : 'pending';

                                    let hint = '';
                                    if (state === 'action') {
                                        hint = `${correctionCount} requirement${correctionCount === 1 ? '' : 's'} need${correctionCount === 1 ? 's' : ''} correction`;
                                    } else if (step.number === 4 && (step.done || state === 'incomplete')) {
                                        hint = `${submittedCount} of ${totalDocs} documents submitted · ${verifiedCount} verified`;
                                    } else if (state === 'current') {
                                        hint = STEP_HINTS[step.number];
                                    }

                                    return (
                                        <li
                                            key={step.number}
                                            className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 sm:gap-3 sm:px-3 ${
                                                state === 'current'
                                                    ? 'border border-[#0E254B]/25 bg-[#0E254B]/[0.03]'
                                                    : state === 'action'
                                                        ? 'border border-orange-200 bg-orange-50/60'
                                                        : state === 'incomplete'
                                                            ? 'border border-amber-200 bg-amber-50/50'
                                                            : 'border border-transparent'
                                            }`}
                                        >
                                            <StepMarker state={state} number={step.number} />
                                            <div className="min-w-0 flex-1">
                                                <p className={`text-[12.5px] leading-tight sm:text-[13px] ${
                                                    state === 'pending'
                                                        ? 'font-medium text-slate-500'
                                                        : 'font-semibold text-slate-800'
                                                }`}>
                                                    <span className="tabular-nums text-slate-400">{step.number}.</span> {step.label}
                                                </p>
                                                {hint && (
                                                    <p className={`mt-0.5 text-[10.5px] leading-snug sm:text-[11px] ${
                                                        state === 'action'
                                                            ? 'text-orange-700'
                                                            : state === 'incomplete'
                                                                ? 'text-amber-800'
                                                                : 'text-slate-500'
                                                    }`}>
                                                        {hint}
                                                    </p>
                                                )}
                                            </div>

                                            {state === 'current' && (
                                                <Link
                                                    to={`/apply?step=${step.number}`}
                                                    className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-lg border border-[#0E254B]/25 bg-white px-3 py-1.5 text-[11px] font-bold leading-none text-[#0E254B] transition-colors hover:bg-slate-50"
                                                >
                                                    {STEP_ACTIONS[step.number] ?? 'Continue'}
                                                    <span aria-hidden="true">→</span>
                                                </Link>
                                            )}
                                            {state === 'action' && (
                                                <Link
                                                    to="/student/requirements"
                                                    className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-lg bg-[#C92A2A] px-3 py-1.5 text-[11px] font-bold leading-none text-white transition-colors hover:bg-[#AD2121]"
                                                >
                                                    Fix
                                                    <span aria-hidden="true">→</span>
                                                </Link>
                                            )}
                                            {state === 'done' && (
                                                <Link
                                                    to={`/apply?step=${step.number}`}
                                                    className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold leading-none text-slate-600 transition-colors hover:bg-slate-50 hover:text-[#0E254B]"
                                                    aria-label={`View ${step.label}`}
                                                >
                                                    View
                                                </Link>
                                            )}
                                            {state === 'incomplete' && (
                                                <Link
                                                    to="/student/requirements"
                                                    className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 text-[11px] font-bold leading-none text-amber-800 transition-colors hover:bg-amber-50"
                                                    aria-label="Open Requirements to submit missing documents"
                                                >
                                                    Open
                                                </Link>
                                            )}
                                            {state === 'pending' && (
                                                <span className="shrink-0 text-[10.5px] font-semibold leading-none text-slate-400">
                                                    Pending
                                                </span>
                                            )}
                                        </li>
                                    );
                                })}
                            </ol>

                            <div className="mt-3 border-t border-slate-100 pt-3">
                                <div className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 ${DECISION_TONE[decisionCfg.tone]}`}>
                                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/70 ring-1 ring-slate-900/10">
                                        {decisionCfg.tone === 'emerald' ? (
                                            <CheckIcon className="h-3 w-3" />
                                        ) : (
                                            <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                                            </svg>
                                        )}
                                    </span>
                                    <div className="min-w-0">
                                        <p className="text-[9.5px] font-bold uppercase tracking-[0.12em] opacity-70">
                                            Final Decision · NEAP Evaluation
                                        </p>
                                        <p className="mt-0.5 text-[13px] font-extrabold leading-tight">{decisionCfg.label}</p>
                                        <p className="mt-0.5 text-[11px] leading-snug opacity-80">{decisionCfg.hint}</p>
                                    </div>
                                </div>
                            </div>
                        </section>
                    </div>

                    {/* Application Period */}
                    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                        <h3 className="text-sm font-extrabold text-[#0E254B] sm:text-base">Application Period</h3>
                        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
                            <PeriodItem
                                label="Academic Year"
                                value={settings.academic_year ? `AY ${settings.academic_year}` : 'Not announced yet'}
                            />
                            <PeriodItem
                                label="Semester"
                                value={settings.semester || 'Not announced yet'}
                            />
                            <PeriodItem
                                label="Application Deadline"
                                value={validDeadline
                                    ? formatDate(validDeadline, { year: 'numeric', month: 'short', day: 'numeric' })
                                    : 'Not announced yet'}
                            />
                            <PeriodItem
                                label="Approved Scholar Re-application"
                                value={reapplyOpen ? 'Open' : 'Closed'}
                                tone={reapplyOpen ? 'emerald' : 'navy'}
                            />
                        </dl>
                        <p className="mt-3 text-[12px] leading-relaxed text-slate-600">{periodMessage}</p>
                        <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500">
                            Your current application and its records stay accessible on this dashboard and in Application Tracking
                            even when new applications are closed.
                        </p>
                    </section>
                </div>

            </div>
        </StudentLayout>
    );
}
