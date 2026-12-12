import StudentLayout from '@/Layouts/StudentLayout';

const OBLIGATIONS = [
    {
        key: 'school_cleanup',
        label: 'School/Community Clean-up',
        desc: 'Participate in school or community clean-up activities endorsed by your school or barangay.',
        icon: (
            <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 21v-8.25M15.75 21v-8.25M8.25 21v-8.25M3 9l9-6 9 6m-1.5 12V10.332A48.36 48.36 0 0 0 12 9.75c-2.551 0-5.056.2-7.5.582V21M3 21h18M12 6.75h.008v.008H12V6.75Z" />
            </svg>
        ),
    },
    {
        key: 'coastal_cleanup',
        label: 'Coastal Clean-up',
        desc: 'Join coastal clean-up drives in Naujan Lake or shoreline areas as endorsed by NEAP.',
        icon: (
            <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15a4.5 4.5 0 0 0 4.5 4.5H18a3.75 3.75 0 0 0 1.332-7.257 3 3 0 0 0-3.758-3.848 5.25 5.25 0 0 0-10.233 2.33A4.502 4.502 0 0 0 2.25 15Z" />
            </svg>
        ),
    },
    {
        key: 'tree_planting',
        label: 'Tree Planting Activity',
        desc: 'Participate in tree planting activities in designated areas endorsed by the municipality.',
        icon: (
            <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 21v-6m0 0c-3.314 0-6-2.462-6-5.5S8.686 4 12 4s6 2.462 6 5.5S15.314 15 12 15Zm0 0c0-2.485-1.343-4.5-3-4.5" />
            </svg>
        ),
    },
];

const HOW_IT_WORKS = [
    'Select your preferred obligation during application.',
    'Complete the obligation in coordination with your school, barangay, or the NEAP Office.',
    'Obtain a certificate of completion endorsed by the authority.',
    'Submit the certificate to the NEAP Office before your renewal.',
];

export default function Obligations({ application, auth }) {
    const selected    = application?.service_obligation_choice ?? null;
    const willing     = application?.service_obligation_willing ?? false;
    const isCompleted = false; // No field for this yet, default pending

    return (
        <StudentLayout
            title="Service Obligations"
            subtitle="Every NEAP scholar renders one service obligation per semester before benefits are renewed."
            auth={auth}
        >
            <div className="w-full space-y-5">

                {/* Selected / status hero */}
                <div className="page-hero relative overflow-hidden rounded-2xl p-6 sm:p-7 bg-gradient-to-br from-[#0B1F3F] via-[#0E254B] to-[#143D73] ring-1 ring-black/5 text-white">
                    <div className="pointer-events-none absolute -right-16 -top-20 w-56 h-56 rounded-full bg-white/[0.06]" />
                    <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/50">Your Obligation</p>
                            <p className="text-xl sm:text-2xl font-extrabold mt-1.5">
                                {OBLIGATIONS.find((o) => o.key === selected)?.label ?? 'Not yet selected'}
                            </p>
                            <p className="text-white/70 text-sm mt-1.5 max-w-xl leading-relaxed">
                                As a NEAP scholar, you are required to render one service obligation per semester before renewal of your benefits.
                            </p>
                        </div>
                        <span className={`shrink-0 self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold ${
                            selected
                                ? (isCompleted ? 'bg-green-400/20 text-green-200 ring-1 ring-green-300/30' : 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-300/30')
                                : 'bg-white/10 text-white/80 ring-1 ring-white/20'
                        }`}>
                            <span className={`w-2 h-2 rounded-full ${
                                selected ? (isCompleted ? 'bg-green-300' : 'bg-amber-300') : 'bg-white/50'
                            }`} />
                            {selected ? (isCompleted ? 'Completed' : 'Pending') : 'Awaiting Selection'}
                        </span>
                    </div>
                </div>

                {/* Quote from affidavit */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5">
                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-[0.12em] mb-2">From the Affidavit of Undertaking</p>
                    <p className="text-sm text-slate-600 leading-relaxed italic">
                        "That I must render 'service obligation' endorsed by Schools, Barangays and NEAP to the Municipality of Naujan prior to renewal of my benefits from NEAP."
                    </p>
                </div>

                {/* Obligation options */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4">
                    {OBLIGATIONS.map((ob) => {
                        const isSelected = selected === ob.key;
                        return (
                            <div
                                key={ob.key}
                                className={`bg-white rounded-2xl p-5 shadow-sm border transition-all ${
                                    isSelected
                                        ? 'border-[#0E254B]/35 ring-1 ring-[#0E254B]/10'
                                        : 'border-slate-200/70'
                                }`}
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                                        isSelected ? 'bg-[#0E254B] text-white' : 'bg-[#0E254B]/[0.06] text-[#0E254B]'
                                    }`}>
                                        {ob.icon}
                                    </span>
                                    {isSelected && (
                                        <span className="px-2.5 py-1 rounded-full bg-[#0E254B] text-white text-[10px] font-bold uppercase tracking-wider">
                                            Selected
                                        </span>
                                    )}
                                </div>
                                <p className="font-bold text-[#0E254B] mt-4 leading-tight">{ob.label}</p>
                                <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">{ob.desc}</p>
                            </div>
                        );
                    })}
                </div>

                {/* No selection yet */}
                {!selected && (
                    <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex items-start gap-3">
                        <span className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                            <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
                            </svg>
                        </span>
                        <p className="text-sm text-amber-800 leading-relaxed">
                            You have not yet selected a service obligation. Please go to <strong>Scholarship Application</strong> (Step 3 — Essay / Statement of Purpose) to complete the service obligation section.
                        </p>
                    </div>
                )}

                {/* How it works */}
                <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/70">
                    <h3 className="font-bold text-[#0E254B] mb-5">How It Works</h3>
                    <ol className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                        {HOW_IT_WORKS.map((step, i) => (
                            <li key={i} className="relative rounded-xl border border-slate-200/70 bg-slate-50/60 p-4">
                                <span className="inline-flex w-7 h-7 rounded-full bg-[#0E254B] text-white items-center justify-center text-xs font-bold mb-2.5">
                                    {i + 1}
                                </span>
                                <p className="text-sm text-slate-600 leading-relaxed">{step}</p>
                            </li>
                        ))}
                    </ol>
                </div>

            </div>
        </StudentLayout>
    );
}
