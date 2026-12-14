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
        navy:  'from-[#0B1F3F] via-[#0E254B] to-[#143D73]',
        amber: 'from-[#6B4600] via-[#8a5a00] to-[#A36A00]',
        green: 'from-[#0F3D21] via-[#14532d] to-[#1B6B3A]',
    }[cta.tone];

    const btnTone = {
        navy:  'bg-[#C92A2A] hover:bg-[#AD2121] text-white',
        amber: 'bg-white hover:bg-amber-50 text-[#8a5a00]',
        green: 'bg-white hover:bg-green-50 text-[#14532d]',
    }[cta.tone];

    // Progress bar inside the hero (pictured layout).
    const progressPct = isDraft
        ? Math.round((currentStep / steps.length) * 100)
        : status === 'none' ? 0 : 100;
    const progressLabel = isDraft ? `Step ${currentStep} of ${steps.length}` : statusCfg.label;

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
            <div className="w-full space-y-6">

                {/* Welcome + primary call to action */}
                <div className={`page-hero relative overflow-hidden rounded-2xl bg-gradient-to-br p-6 ring-1 ring-black/5 sm:p-8 ${heroTone}`}>
                    {/* decorative accents */}
                    <svg
                        className="pointer-events-none absolute -right-16 -top-28 h-80 w-80 text-[#F4B400]/25"
                        viewBox="0 0 200 200"
                        fill="none"
                        aria-hidden="true"
                    >
                        <circle cx="140" cy="60" r="120" stroke="currentColor" strokeWidth="1.5" />
                        <circle cx="140" cy="60" r="84" stroke="currentColor" strokeWidth="1.2" opacity=".65" />
                    </svg>
                    <div className="pointer-events-none absolute -right-6 bottom-[-70px] h-48 w-48 rounded-full bg-white/[0.04]" />

                    <div className="relative">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="min-w-0">
                                <p className="mb-1.5 text-sm text-white/60">Welcome back, {name}</p>
                                <h2 className="text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-3xl">
                                    Naujan Educational Assistance Program
                                </h2>
                            </div>
                            {refNo && (
                                <div className="inline-flex items-center gap-2 rounded-xl border border-[#F4B400]/40 bg-[#F4B400]/[0.13] px-3 py-1.5 text-xs font-bold tracking-wide text-[#F8D77E] shadow-sm">
                                    <span className="h-1.5 w-1.5 rounded-full bg-[#F4B400]" />
                                    Ref: {refNo}
                                    <button
                                        type="button"
                                        onClick={copyReference}
                                        className="ml-0.5 rounded-md p-0.5 text-[#F4B400] transition-colors hover:bg-white/10 hover:text-white"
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
                        </div>

                        <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-white/70">{cta.note}</p>

                        {/* Progress */}
                        <div className="mt-5 max-w-xl">
                            <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
                                <span className="text-[#F8D77E]">{progressPct}%</span>
                                <span className="text-white/60">{progressLabel}</span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10 ring-1 ring-inset ring-white/10">
                                <div
                                    className="h-full rounded-full bg-gradient-to-r from-[#F4B400] to-[#E9A200] transition-all"
                                    style={{ width: `${progressPct}%` }}
                                />
                            </div>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85 ring-1 ring-white/15">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
                                AY {academicYear}
                            </span>
                            <span className="inline-block rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85 ring-1 ring-white/15">
                                {isApproved ? 'Existing Beneficiary' : 'New Applicant'}
                            </span>
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85 ring-1 ring-white/15">
                                <svg className="h-3.5 w-3.5 text-white/55" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
                                </svg>
                                Deadline: {deadlineText}
                                <span className="text-white/45">· {daysLeft} day{daysLeft === 1 ? '' : 's'} left</span>
                            </span>
                        </div>

                        <div className="mt-5 flex flex-col gap-4 border-t border-white/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-white/60">
                                <span className="inline-flex items-center gap-1.5">
                                    <svg className="h-4 w-4 text-white/45" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" />
                                    </svg>
                                    Requirements
                                    <span className="font-bold text-white">{docsCount}/{onlineKeysFor(false).length + PHYSICAL_REQUIREMENTS.length}</span>
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                    <svg className="h-4 w-4 text-white/45" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M21 11.25v8.25a1.5 1.5 0 0 1-1.5 1.5H5.25a1.5 1.5 0 0 1-1.5-1.5v-8.25M12 4.875A2.625 2.625 0 1 0 9.375 7.5H12m0-2.625V7.5m0-2.625A2.625 2.625 0 1 1 14.625 7.5H12m0 0V21m-8.625-9.75h18c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125h-18c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125Z" />
                                    </svg>
                                    Benefits
                                    <span className="font-bold text-white">{benefitAmt}</span>
                                    <span className="text-white/45">/ semester</span>
                                </span>
                            </div>
                            <Link
                                to={cta.to}
                                className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-7 py-3.5 text-base font-extrabold shadow-lg shadow-black/10 transition-all hover:-translate-y-0.5 sm:w-auto ${btnTone}`}
                            >
                                {cta.label}
                                <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                                </svg>
                            </Link>
                        </div>
                    </div>
                </div>

                {/* Application form progress */}
                <div className="overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-sm">
                    <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                        <div>
                            <p className="font-bold text-[#0E254B]">Scholarship Application</p>
                            <p className="mt-0.5 text-xs text-slate-400">NEAP Application Form — 6 stages</p>
                        </div>
                        {!isPending && (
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

            </div>
        </StudentLayout>
    );
}
