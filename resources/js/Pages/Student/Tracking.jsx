import { Link } from '@inertiajs/react';
import StudentLayout from '@/Layouts/StudentLayout';

const STEPS = [
    { key: 'created',   title: 'Account Created',       desc: 'Your E-NEAP account was successfully registered.' },
    { key: 'submitted', title: 'Form Submitted',         desc: 'Your application form has been submitted online.' },
    { key: 'docs',      title: 'Docs at NEAP Office',    desc: 'Required documents submitted in person at the NEAP Office.' },
    { key: 'review',    title: 'Under Review',           desc: 'Your application is being evaluated by NEAP staff.' },
    { key: 'decision',  title: 'Decision',               desc: 'The scholarship committee has reviewed your application.' },
];

function getStepIndex(status) {
    if (!status || status === 'draft') return 0;
    if (status === 'submitted')        return 1;
    if (status === 'under_review')     return 3;
    if (status === 'approved' || status === 'rejected' || status === 'incomplete') return 4;
    return 0;
}

function StepIcon({ done, current, number }) {
    return (
        <div className={`relative z-10 w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors ${
            done    ? 'bg-green-500 text-white shadow-sm shadow-green-500/30' :
            current ? 'bg-[#0E254B] text-white ring-4 ring-[#0E254B]/15' :
                      'bg-slate-100 text-slate-400 ring-1 ring-slate-200'
        }`}>
            {done ? (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                </svg>
            ) : (
                <span className="text-sm font-bold">{number}</span>
            )}
        </div>
    );
}

export default function Tracking({ application, documents_summary, auth, flash }) {
    const currentIdx = getStepIndex(application?.status);
    const isPending  = ['submitted', 'under_review'].includes(application?.status);

    return (
        <StudentLayout
            title="Application Tracking"
            subtitle="Follow every stage of your NEAP application from submission to decision."
            auth={auth}
        >
            <div className="w-full space-y-5">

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

                {!application ? (
                    <div className="bg-white rounded-2xl p-10 shadow-sm border border-slate-200/70 text-center">
                        <span className="inline-flex w-14 h-14 rounded-2xl bg-[#0E254B]/[0.06] text-[#0E254B] items-center justify-center mb-4">
                            <svg className="w-7 h-7" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0ZM3.75 12h.007v.008H3.75V12Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm-.375 5.25h.007v.008H3.75v-.008Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z" />
                            </svg>
                        </span>
                        <p className="text-slate-500 text-sm mb-4">You have not submitted an application yet.</p>
                        <Link
                            href={route('apply.index')}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-bold hover:bg-[#143D73] transition-colors"
                        >
                            Start Application
                            <span aria-hidden>→</span>
                        </Link>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5 items-start">

                        {/* Timeline */}
                        <div className="lg:col-span-2 bg-white rounded-2xl p-6 sm:p-7 shadow-sm border border-slate-200/70">
                            <div className="flex items-center justify-between gap-3 mb-6">
                                <h3 className="font-bold text-[#0E254B]">Application Progress</h3>
                                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">
                                    Step {Math.min(currentIdx + 1, STEPS.length)} of {STEPS.length}
                                </span>
                            </div>

                            {/* Progress bar */}
                            <div className="h-1.5 w-full rounded-full bg-slate-100 mb-7 overflow-hidden">
                                <div
                                    className="h-full rounded-full bg-gradient-to-r from-[#0E254B] to-[#2C6BA8] transition-all"
                                    style={{ width: `${(currentIdx / (STEPS.length - 1)) * 100}%` }}
                                />
                            </div>

                            <div className="relative">
                                <div className="absolute left-5 top-2 bottom-2 w-0.5 bg-slate-100" />
                                <div className="space-y-6">
                                    {STEPS.map((step, i) => {
                                        const done    = i < currentIdx;
                                        const current = i === currentIdx;
                                        const future  = i > currentIdx;
                                        return (
                                            <div key={step.key} className="relative flex items-start gap-5">
                                                <StepIcon done={done} current={current} number={i + 1} />
                                                <div className={`pt-1.5 pb-2 ${future ? '' : ''}`}>
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <p className={`font-semibold text-sm ${future ? 'text-slate-400' : 'text-slate-800'}`}>{step.title}</p>
                                                        {current && (
                                                            <span className="inline-block px-2 py-0.5 rounded-full bg-[#0E254B] text-white text-[10px] font-bold uppercase tracking-wider">
                                                                Current
                                                            </span>
                                                        )}
                                                        {done && (
                                                            <span className="inline-block px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-[10px] font-bold uppercase tracking-wider">
                                                                Completed
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className={`text-xs mt-1 leading-relaxed ${future ? 'text-slate-300' : 'text-slate-500'}`}>{step.desc}</p>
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
                                <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
                                    <p className="text-[11px] text-slate-400 font-bold uppercase tracking-[0.12em]">
                                        {application.application_type === 'renewal' ? 'Semester Renewal' : 'New Application'}
                                    </p>
                                    <p className="text-xs text-slate-500 mt-2">Reference No.</p>
                                    <p className="font-extrabold text-[#0E254B] text-lg tracking-[0.08em] mt-0.5 break-all">
                                        {application.reference_no}
                                    </p>
                                    {(application.school_year || application.semester) && (
                                        <p className="text-xs text-slate-500 mt-2 pt-2 border-t border-slate-100">
                                            {[application.school_year, application.semester].filter(Boolean).join(' • ')}
                                        </p>
                                    )}
                                </div>
                            )}

                            {isPending && (
                                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5">
                                    <p className="font-bold text-amber-800 text-sm flex items-center gap-2">
                                        <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                                        Under Review
                                    </p>
                                    <p className="text-sm text-amber-700 mt-1.5 leading-relaxed">
                                        Wait for NEAP personnel to evaluate the application.
                                    </p>
                                </div>
                            )}

                            {application?.remarks && (
                                <div className={`rounded-2xl p-5 border ${
                                    application.status === 'rejected'
                                        ? 'bg-red-50 border-red-200'
                                        : 'bg-amber-50 border-amber-200'
                                }`}>
                                    <p className={`font-bold text-sm mb-2 ${
                                        application.status === 'rejected' ? 'text-red-700' : 'text-amber-700'
                                    }`}>
                                        Remarks from NEAP Staff
                                    </p>
                                    <p className={`text-sm leading-relaxed ${
                                        application.status === 'rejected' ? 'text-red-800' : 'text-amber-800'
                                    }`}>
                                        {application.remarks}
                                    </p>
                                </div>
                            )}

                            {documents_summary && (
                                <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="text-[11px] text-slate-400 font-bold uppercase tracking-[0.12em]">Requirements</p>
                                        <span className="text-[11px] font-bold text-slate-500">
                                            {documents_summary.on_file} / {documents_summary.total}
                                        </span>
                                    </div>
                                    <div className="h-1.5 w-full rounded-full bg-slate-100 mt-2.5 overflow-hidden">
                                        <div
                                            className="h-full rounded-full bg-gradient-to-r from-[#0E254B] to-[#2C6BA8]"
                                            style={{ width: `${(documents_summary.on_file / Math.max(documents_summary.total, 1)) * 100}%` }}
                                        />
                                    </div>
                                    <p className="text-[11px] text-slate-400 mt-2">
                                        {documents_summary.verified} verified by NEAP
                                    </p>
                                    {documents_summary.open_requests > 0 && (
                                        <p className="mt-2 text-[11px] font-semibold text-amber-700">
                                            {documents_summary.open_requests} document {documents_summary.open_requests === 1 ? 'request' : 'requests'} awaiting your submission
                                        </p>
                                    )}
                                    <Link
                                        href={route('student.requirements')}
                                        className="mt-2 inline-flex text-xs font-bold text-[#0E254B] hover:underline"
                                    >
                                        View checklist →
                                    </Link>
                                </div>
                            )}

                            <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/70">
                                <p className="text-xs text-slate-500 leading-relaxed">
                                    Need help with your application? Visit the NEAP Office or check{' '}
                                    <Link href={route('student.requirements')} className="font-semibold text-[#0E254B] underline decoration-slate-300 underline-offset-2 hover:decoration-[#0E254B]">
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
