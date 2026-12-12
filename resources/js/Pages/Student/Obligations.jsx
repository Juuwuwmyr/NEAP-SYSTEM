import StudentLayout from '@/Layouts/StudentLayout';

const OBLIGATIONS = [
    {
        key: 'School/Community Clean-up drive',
        label: 'School/Community Clean-up',
        desc: 'Participate in school or community clean-up activities endorsed by your school or barangay.',
        emoji: '🏫',
    },
    {
        key: 'Coastal Clean-up drive',
        label: 'Coastal Clean-up',
        desc: 'Join coastal clean-up drives in Naujan Lake or shoreline areas as endorsed by NEAP.',
        emoji: '🌊',
    },
    {
        key: 'Tree Planting Activity',
        label: 'Tree Planting Activity',
        desc: 'Participate in tree planting activities in designated areas endorsed by the municipality.',
        emoji: '🌳',
    },
];

export default function Obligations({ application, auth }) {
    const selected = application?.service_obligation_choice ?? null;
    const willing  = application?.service_obligation_willing ?? false;
    const isCompleted = false; // No field for this yet, default pending

    return (
        <StudentLayout title="Service Obligations" auth={auth}>
            <div className="max-w-3xl space-y-5">

                {/* Header */}
                <div className="bg-[#0E254B] rounded-2xl p-6 text-white">
                    <h2 className="font-extrabold text-xl mb-1">Service Obligations</h2>
                    <p className="text-white/70 text-sm leading-relaxed">
                        As a NEAP scholar, you are required to render one service obligation per semester before renewal of your benefits.
                    </p>
                </div>

                {/* Quote from affidavit */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5">
                    <p className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">From the Affidavit of Undertaking</p>
                    <p className="text-sm text-slate-600 leading-relaxed italic">
                        "That I must render 'service obligation' endorsed by Schools, Barangays and NEAP to the Municipality of Naujan prior to renewal of my benefits from NEAP."
                    </p>
                </div>

                {/* Obligation options */}
                <div className="space-y-3">
                    {OBLIGATIONS.map((ob) => {
                        const isSelected = selected === ob.key;
                        return (
                            <div
                                key={ob.key}
                                className={`bg-white rounded-2xl p-5 shadow-sm border-2 transition-all ${
                                    isSelected ? 'border-[#0E254B]' : 'border-slate-100'
                                }`}
                            >
                                <div className="flex items-start gap-4">
                                    <span className="text-3xl shrink-0">{ob.emoji}</span>
                                    <div className="flex-1">
                                        <div className="flex items-center gap-2 mb-1">
                                            <p className="font-bold text-[#0E254B]">{ob.label}</p>
                                            {isSelected && (
                                                <span className="px-2.5 py-0.5 rounded-full bg-[#0E254B] text-white text-xs font-bold">Selected</span>
                                            )}
                                        </div>
                                        <p className="text-sm text-slate-500">{ob.desc}</p>
                                    </div>
                                    {isSelected && (
                                        <span className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-bold ${
                                            isCompleted ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
                                        }`}>
                                            {isCompleted ? 'Completed' : 'Pending'}
                                        </span>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>

                {/* No selection yet */}
                {!selected && (
                    <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex items-start gap-3">
                        <span className="text-amber-500 text-lg shrink-0">⚠️</span>
                        <p className="text-sm text-amber-800">
                            You have not yet selected a service obligation. Please go to <strong>Scholarship Application</strong> to complete the essay and service obligation section.
                        </p>
                    </div>
                )}

                {/* Info */}
                <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
                    <h3 className="font-bold text-[#0E254B] mb-3">How It Works</h3>
                    <ol className="space-y-2">
                        {[
                            'Select your preferred obligation during application.',
                            'Complete the obligation in coordination with your school, barangay, or the NEAP Office.',
                            'Obtain a certificate of completion endorsed by the authority.',
                            'Submit the certificate to the NEAP Office before your renewal.',
                        ].map((step, i) => (
                            <li key={i} className="flex items-start gap-3 text-sm text-slate-600">
                                <span className="w-5 h-5 rounded-full bg-[#0E254B]/10 text-[#0E254B] flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">{i + 1}</span>
                                {step}
                            </li>
                        ))}
                    </ol>
                </div>

            </div>
        </StudentLayout>
    );
}
