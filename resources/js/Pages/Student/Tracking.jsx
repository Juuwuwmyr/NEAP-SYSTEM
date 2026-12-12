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

export default function Tracking({ application, auth }) {
    const currentIdx = getStepIndex(application?.status);

    return (
        <StudentLayout title="Application Tracking" auth={auth}>
            <div className="max-w-2xl space-y-5">

                {/* Reference number */}
                {application?.reference_no && (
                    <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 flex items-center justify-between">
                        <span className="text-sm text-slate-500 font-medium">Reference No.</span>
                        <span className="font-extrabold text-[#0E254B] text-lg tracking-wider">{application.reference_no}</span>
                    </div>
                )}

                {/* Timeline */}
                <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
                    <h3 className="font-bold text-[#0E254B] mb-6">Application Progress</h3>
                    <div className="relative">
                        {/* Vertical line */}
                        <div className="absolute left-5 top-0 bottom-0 w-0.5 bg-slate-100" />

                        <div className="space-y-6">
                            {STEPS.map((step, i) => {
                                const done    = i < currentIdx;
                                const current = i === currentIdx;
                                const future  = i > currentIdx;
                                return (
                                    <div key={step.key} className="relative flex items-start gap-5">
                                        {/* Circle */}
                                        <div className={`relative z-10 w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                                            done    ? 'bg-green-500 text-white' :
                                            current ? 'bg-[#0E254B] text-white ring-4 ring-[#0E254B]/20' :
                                                      'bg-slate-100 text-slate-400'
                                        }`}>
                                            {done ? (
                                                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                                </svg>
                                            ) : (
                                                <span className="text-sm font-bold">{i + 1}</span>
                                            )}
                                        </div>
                                        {/* Content */}
                                        <div className="pt-1.5 pb-2">
                                            <p className={`font-semibold text-sm ${future ? 'text-slate-400' : 'text-slate-800'}`}>{step.title}</p>
                                            <p className={`text-xs mt-0.5 leading-relaxed ${future ? 'text-slate-300' : 'text-slate-500'}`}>{step.desc}</p>
                                            {current && (
                                                <span className="inline-block mt-1.5 px-2.5 py-0.5 rounded-full bg-[#0E254B] text-white text-xs font-semibold">
                                                    Current Status
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {/* Remarks */}
                {application?.remarks && (
                    <div className={`rounded-2xl p-5 border ${application.status === 'rejected' ? 'bg-red-50 border-red-200' : 'bg-amber-50 border-amber-200'}`}>
                        <p className={`font-bold text-sm mb-2 ${application.status === 'rejected' ? 'text-red-700' : 'text-amber-700'}`}>
                            Remarks from NEAP Staff
                        </p>
                        <p className={`text-sm leading-relaxed ${application.status === 'rejected' ? 'text-red-800' : 'text-amber-800'}`}>
                            {application.remarks}
                        </p>
                    </div>
                )}

                {/* No application */}
                {!application && (
                    <div className="bg-white rounded-2xl p-8 shadow-sm border border-slate-100 text-center">
                        <p className="text-slate-400 text-sm mb-4">You have not submitted an application yet.</p>
                        <a href={route('apply.index')} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#1a3a6b] transition-colors">
                            Start Application →
                        </a>
                    </div>
                )}

            </div>
        </StudentLayout>
    );
}
