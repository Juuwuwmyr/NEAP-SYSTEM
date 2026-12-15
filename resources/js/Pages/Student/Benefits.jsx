import StudentLayout from '@/Layouts/StudentLayout';

const BENEFIT_TIERS = [
    {
        key: 'college',
        tier: 'College',
        who: 'College / University Students',
        amount: '2,500',
        icon: (
            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 21v-8.25M15.75 21v-8.25M8.25 21v-8.25M3 9l9-6 9 6m-1.5 12V10.332A48.36 48.36 0 0 0 12 9.75c-2.551 0-5.056.2-7.5.582V21M3 21h18M12 6.75h.008v.008H12V6.75Z" />
            </svg>
        ),
    },
];

const PAYMENT_NOTES = [
    'Benefits are deposited directly to your LandBank account once all submitted requirements are verified and the release is approved.',
    'Keep your LandBank account details updated. Releases go to the account on file — there is no over-the-counter claiming at the NEAP Office.',
    'The LandBank account must be in your own name. Benefits cannot be transferred or deposited to a parent, guardian or representative.',
    'Failure to complete service obligation will delay release of benefits.',
    'Benefits are subject to availability of municipal funds.',
];

export default function Benefits({ application, profile, benefits = {}, auth }) {
    const collegeAmt = Number(benefits.college ?? 2500);
    const peso       = (value) => `₱${Number(value).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const academicYear = benefits.academic_year ?? '2026–2027';

    return (
        <StudentLayout
            title="Scholarship Benefits"
            subtitle="Benefit amount, LandBank release details and payment notes for NEAP scholars."
            auth={auth}
        >
            <div className="w-full space-y-5">

                {/* Your benefit highlight */}
                <div className="page-hero relative overflow-hidden rounded-2xl p-6 sm:p-7 bg-gradient-to-br from-[#0F3D21] via-[#14532d] to-[#1B6B3A] ring-1 ring-black/5 text-white">
                    <div className="pointer-events-none absolute -right-16 -top-20 w-56 h-56 rounded-full bg-white/[0.06]" />
                    <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-200/90">Your Current Track</p>
                            <p className="text-xl sm:text-2xl font-extrabold mt-1.5">College</p>
                            <p className="text-white/70 text-sm mt-1">NEAP Scholarship — AY {academicYear}</p>
                        </div>
                        <div className="sm:text-right shrink-0">
                            <p className="text-4xl font-extrabold leading-none">{peso(collegeAmt)}</p>
                            <p className="text-emerald-200/90 text-xs font-semibold mt-1.5 uppercase tracking-wider">per semester</p>
                        </div>
                    </div>
                </div>

                {/* Benefit cards */}
                <div className="grid grid-cols-1 gap-3 sm:gap-4">
                    {BENEFIT_TIERS.map((tier) => {
                        const active = true;
                        const amount = collegeAmt;
                        return (
                            <div
                                key={tier.key}
                                className={`rounded-2xl p-6 bg-white shadow-sm border transition-all ${
                                    active
                                        ? 'border-[#0E254B]/30 ring-1 ring-[#0E254B]/10'
                                        : 'border-slate-200/70'
                                }`}
                            >
                                <div className="flex items-center justify-between gap-3 mb-4">
                                    <span className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                                        active ? 'bg-[#0E254B] text-white' : 'bg-slate-100 text-slate-400'
                                    }`}>
                                        {tier.icon}
                                    </span>
                                    {active && (
                                        <span className="px-2.5 py-1 rounded-full bg-[#0E254B] text-white text-[10px] font-bold uppercase tracking-wider">
                                            Your Level
                                        </span>
                                    )}
                                </div>
                                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">{tier.tier}</p>
                                <p className="text-sm text-slate-500 mt-1">{tier.who}</p>
                                <p className="text-4xl font-extrabold text-[#0E254B] mt-4 leading-none">
                                    <span className="text-base align-top">₱</span>
                                    {amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </p>
                                <p className="text-xs text-slate-400 mt-1.5">per semester</p>
                            </div>
                        );
                    })}
                </div>

                {/* Payment notes */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4 items-start">
                    <div className="lg:col-span-2 bg-white rounded-2xl p-6 shadow-sm border border-slate-200/70">
                        <h3 className="font-bold text-[#0E254B] mb-4">Payment Notes</h3>
                        <ul className="space-y-3">
                            {PAYMENT_NOTES.map((note, i) => (
                                <li key={i} className="flex items-start gap-3 text-sm text-slate-600 leading-relaxed">
                                    <span className="w-5 h-5 rounded-full bg-[#0E254B]/[0.08] text-[#0E254B] flex items-center justify-center text-[10px] font-bold shrink-0 mt-0.5">
                                        {i + 1}
                                    </span>
                                    {note}
                                </li>
                            ))}
                        </ul>
                    </div>

                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6">
                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-[0.12em]">Reminder</p>
                        <p className="text-sm text-slate-600 leading-relaxed mt-2">
                            Keep your contact details and LandBank account updated in{' '}
                            <span className="font-semibold text-[#0E254B]">My Profile</span>{' '}
                            so NEAP can reach you and release your benefit to the correct account.
                        </p>
                    </div>
                </div>

            </div>
        </StudentLayout>
    );
}
