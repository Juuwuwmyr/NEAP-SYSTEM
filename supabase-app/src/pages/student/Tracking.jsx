import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import { fetchDocumentRequests, fetchDocuments, fetchLatestApplication } from '@/lib/data';
import { PHYSICAL_REQUIREMENTS, onlineKeysFor } from '@/constants/scholarship';
import PageSkeleton from '@/components/PageSkeleton';
import { FormError } from '@/components/Form';

const STEPS = [
    { key: 'created', title: 'Account Created', desc: 'Your E-NEAP account was successfully registered.' },
    { key: 'submitted', title: 'Form Submitted', desc: 'Your application form has been submitted online.' },
    { key: 'docs', title: 'Docs at NEAP Office', desc: 'Required documents submitted in person at the NEAP Office.' },
    { key: 'review', title: 'Under Review', desc: 'Your application is being evaluated by NEAP staff.' },
    { key: 'decision', title: 'Decision', desc: 'The scholarship committee has reviewed your application.' },
];

function getStepIndex(status) {
    if (!status || status === 'draft') return 0;
    if (status === 'submitted') return 1;
    if (status === 'under_review') return 3;
    if (status === 'approved' || status === 'rejected' || status === 'waitlisted' || status === 'incomplete') return 4;
    return 0;
}

function StepIcon({ done, current, number }) {
    return (
        <div className={`relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
            done
                ? 'bg-green-500 text-white shadow-sm shadow-green-500/30'
                : current
                  ? 'bg-[#0E254B] text-white ring-4 ring-[#0E254B]/15'
                  : 'bg-slate-100 text-slate-400 ring-1 ring-slate-200'
        }`}>
            {done ? (
                <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                </svg>
            ) : (
                <span className="text-sm font-bold">{number}</span>
            )}
        </div>
    );
}

export default function Tracking() {
    const { user } = useAuth();
    const [loading, setLoading] = useState(true);
    const [application, setApplication] = useState(null);
    const [documents, setDocuments] = useState([]);
    const [requests, setRequests] = useState([]);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        (async () => {
            if (!user) return;
            try {
                const app = await fetchLatestApplication(user.id);
                if (!active) return;
                setApplication(app);
                if (app) {
                    const [docs, openRequests] = await Promise.all([
                        fetchDocuments(app.id),
                        fetchDocumentRequests(app.id),
                    ]);
                    if (!active) return;
                    setDocuments(docs ?? []);
                    setRequests(openRequests ?? []);
                }
            } catch (loadError) {
                if (active) setError(loadError.message);
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, [user]);

    const currentIdx = getStepIndex(application?.status);
    const isPending = ['submitted', 'under_review'].includes(application?.status);
    const isWaitlisted = application?.status === 'waitlisted';
    const waitlistRank = Number.isFinite(Number(application?.waitlist_rank)) && application?.waitlist_rank !== null && application?.waitlist_rank !== ''
        ? Number(application.waitlist_rank)
        : null;
    const isRenewal = application?.application_type === 'renewal';
    const remarksTone = application?.status === 'rejected'
        ? { box: 'border-red-200 bg-red-50', title: 'text-red-700', body: 'text-red-800' }
        : isWaitlisted
            ? { box: 'border-violet-200 bg-violet-50', title: 'text-violet-700', body: 'text-violet-800' }
            : { box: 'border-amber-200 bg-amber-50', title: 'text-amber-700', body: 'text-amber-800' };

    const documentsSummary = useMemo(() => {
        // Mirror the checklist used by My Requirements and staff verification:
        // new applicants have 7 online + 3 in-person documents.
        const total = isRenewal
            ? onlineKeysFor(true).length + 1
            : onlineKeysFor(false).length + PHYSICAL_REQUIREMENTS.length;
        const onFile = documents.length;
        const verified = documents.filter((doc) => doc.document_status === 'verified').length;
        const openRequests = requests.filter((request) => request.status === 'requested').length;
        return { total, on_file: onFile, verified, open_requests: openRequests };
    }, [documents, requests, isRenewal]);

    if (loading) {
        return (
            <StudentLayout title="Application Tracking" subtitle="Follow every stage of your NEAP application from submission to decision.">
                <PageSkeleton rows={3} />
            </StudentLayout>
        );
    }

    return (
        <StudentLayout
            title="Application Tracking"
            subtitle="Follow every stage of your NEAP application from submission to decision."
        >
            <div className="w-full space-y-5">
                <FormError>{error}</FormError>

                {!application ? (
                    <div className="rounded-2xl border border-slate-200/70 bg-white p-10 text-center shadow-sm">
                        <span className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0E254B]/[0.06] text-[#0E254B]">
                            <svg className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0ZM3.75 12h.007v.008H3.75V12Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm-.375 5.25h.007v.008H3.75v-.008Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z" />
                            </svg>
                        </span>
                        <p className="mb-4 text-sm text-slate-500">You have not submitted an application yet.</p>
                        <Link
                            to="/apply"
                            className="inline-flex items-center gap-2 rounded-xl bg-[#0E254B] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#143D73]"
                        >
                            Start Application
                            <span aria-hidden>→</span>
                        </Link>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 items-start gap-4 sm:gap-5 lg:grid-cols-3">
                        {/* Timeline */}
                        <div className="rounded-2xl border border-slate-200/70 bg-white p-6 shadow-sm sm:p-7 lg:col-span-2">
                            <div className="mb-6 flex items-center justify-between gap-3">
                                <h3 className="font-bold text-[#0E254B]">Application Progress</h3>
                                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
                                    Step {Math.min(currentIdx + 1, STEPS.length)} of {STEPS.length}
                                </span>
                            </div>

                            {/* Progress bar */}
                            <div className="mb-7 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                    className="h-full rounded-full bg-gradient-to-r from-[#0E254B] to-[#2C6BA8] transition-all"
                                    style={{ width: `${(currentIdx / (STEPS.length - 1)) * 100}%` }}
                                />
                            </div>

                            <div className="relative">
                                <div className="absolute bottom-2 left-5 top-2 w-0.5 bg-slate-100" />
                                <div className="space-y-6">
                                    {STEPS.map((step, i) => {
                                        const done = i < currentIdx;
                                        const current = i === currentIdx;
                                        const future = i > currentIdx;
                                        const waitlistedDecision = isWaitlisted && step.key === 'decision';
                                        const stepTitle = waitlistedDecision ? 'Decision — Waitlisted' : step.title;
                                        const stepDesc = waitlistedDecision
                                            ? (waitlistRank
                                                ? `Your application passed evaluation and is on the waitlist at rank #${waitlistRank}. NEAP will notify you if a scholarship slot opens, or the application may be approved or not approved as slots are finalized.`
                                                : 'Your application passed evaluation and is on the waitlist. NEAP will notify you if a scholarship slot opens, or the application may be approved or not approved as slots are finalized.')
                                            : step.desc;
                                        return (
                                            <div key={step.key} className="relative flex items-start gap-5">
                                                <StepIcon done={done} current={current} number={i + 1} />
                                                <div className="pb-2 pt-1.5">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <p className={`text-sm font-semibold ${future ? 'text-slate-400' : 'text-slate-800'}`}>{stepTitle}</p>
                                                        {current && (
                                                            <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white ${waitlistedDecision ? 'bg-violet-600' : 'bg-[#0E254B]'}`}>
                                                                {waitlistedDecision ? 'Waitlisted' : 'Current'}
                                                            </span>
                                                        )}
                                                        {done && (
                                                            <span className="inline-block rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-green-700">
                                                                Completed
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className={`mt-1 text-xs leading-relaxed ${future ? 'text-slate-300' : 'text-slate-500'}`}>{stepDesc}</p>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>

                        {/* Sidebar */}
                        <div className="space-y-4">
                            {application?.reference_no && (
                                <div className="rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm">
                                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
                                        {isRenewal ? 'Semester Renewal' : 'New Application'}
                                    </p>
                                    <p className="mt-2 text-xs text-slate-500">Reference No.</p>
                                    <p className="mt-0.5 break-all text-lg font-extrabold tracking-[0.08em] text-[#0E254B]">
                                        {application.reference_no}
                                    </p>
                                    {(application.school_year || application.semester) && (
                                        <p className="mt-2 border-t border-slate-100 pt-2 text-xs text-slate-500">
                                            {[application.school_year, application.semester].filter(Boolean).join(' • ')}
                                        </p>
                                    )}
                                </div>
                            )}

                            {isWaitlisted && (
                                <div className="rounded-2xl border border-violet-200 bg-violet-50 p-5">
                                    <p className="flex items-center gap-2 text-sm font-bold text-violet-800">
                                        <span className="h-2 w-2 rounded-full bg-violet-500" />
                                        Waitlisted{waitlistRank ? ` · Rank #${waitlistRank}` : ''}
                                    </p>
                                    <p className="mt-1.5 text-sm leading-relaxed text-violet-700">
                                        Your application passed evaluation and is on the waitlist. NEAP will notify you if a scholarship slot opens.
                                    </p>
                                </div>
                            )}

                            {isPending && (
                                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
                                    <p className="flex items-center gap-2 text-sm font-bold text-amber-800">
                                        <span className="h-2 w-2 animate-pulse rounded-full bg-amber-500" />
                                        Under Review
                                    </p>
                                    <p className="mt-1.5 text-sm leading-relaxed text-amber-700">
                                        Wait for NEAP personnel to evaluate the application.
                                    </p>
                                </div>
                            )}

                            {application?.remarks && (
                                <div className={`rounded-2xl border p-5 ${remarksTone.box}`}>
                                    <p className={`mb-2 text-sm font-bold ${remarksTone.title}`}>
                                        Remarks from NEAP Staff
                                    </p>
                                    <p className={`text-sm leading-relaxed ${remarksTone.body}`}>
                                        {application.remarks}
                                    </p>
                                </div>
                            )}

                            <div className="rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm">
                                <div className="flex items-center justify-between gap-2">
                                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Requirements</p>
                                    <span className="text-[11px] font-bold text-slate-500">
                                        {documentsSummary.on_file} / {documentsSummary.total}
                                    </span>
                                </div>
                                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                                    <div
                                        className="h-full rounded-full bg-gradient-to-r from-[#0E254B] to-[#2C6BA8]"
                                        style={{ width: `${(documentsSummary.on_file / Math.max(documentsSummary.total, 1)) * 100}%` }}
                                    />
                                </div>
                                <p className="mt-2 text-[11px] text-slate-400">
                                    {documentsSummary.verified} verified by NEAP
                                </p>
                                {documentsSummary.open_requests > 0 && (
                                    <p className="mt-2 text-[11px] font-semibold text-amber-700">
                                        {documentsSummary.open_requests} document {documentsSummary.open_requests === 1 ? 'request' : 'requests'} awaiting your submission
                                    </p>
                                )}
                                <Link
                                    to="/student/requirements"
                                    className="mt-2 inline-flex text-xs font-bold text-[#0E254B] hover:underline"
                                >
                                    View checklist →
                                </Link>
                            </div>

                            <div className="rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm">
                                <p className="text-xs leading-relaxed text-slate-500">
                                    Need help with your application? Visit the NEAP Office or check{' '}
                                    <Link to="/student/requirements" className="font-semibold text-[#0E254B] underline decoration-slate-300 underline-offset-2 hover:decoration-[#0E254B]">
                                        My Requirements
                                    </Link>{' '}
                                    for the documents you still need to submit.
                                </p>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </StudentLayout>
    );
}
