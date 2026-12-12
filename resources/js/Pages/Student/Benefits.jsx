import StudentLayout from '@/Layouts/StudentLayout';

const BENEFIT_TIERS = [
    {
        key: 'shs',
        tier: 'Senior High School',
        who: 'Grade 12 / SHS Students',
        amount: '2,000',
        icon: (
            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.26 10.147a60.438 60.438 0 0 0-.491 6.347A48.62 48.62 0 0 1 12 20.904a48.62 48.62 0 0 1 8.232-4.41 60.46 60.46 0 0 0-.491-6.347m-15.482 0a50.636 50.636 0 0 0-2.658-.813A59.906 59.906 0 0 1 12 3.493a59.903 59.903 0 0 1 10.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.717 50.717 0 0 1 12 13.489a50.702 50.702 0 0 1 7.74-3.342M6.75 15a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm0 0v-3.675A55.378 55.378 0 0 1 12 8.443m-7.007 11.55A5.981 5.981 0 0 0 6.75 15.75v-1.5" />
            </svg>
        ),
    },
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
    'Benefits are released per semester after verification of all submitted requirements.',
    'You must personally claim your benefits at the NEAP Office with a valid ID.',
    'Benefits are non-transferable and cannot be claimed by a representative.',
    'Failure to complete service obligation will delay release of benefits.',
    'Benefits are subject to availability of municipal funds.',
];

export default function Benefits({ application, profile, benefits = {}, auth }) {
    const educLevel = profile?.year_level ?? '';
    const isSHS     = educLevel.toLowerCase().includes('grade 12')
        || educLevel.toLowerCase().includes('senior high')
        || educLevel.toLowerCase().includes('shs');
    const collegeAmt = Number(benefits.college ?? 2500);
    const shsAmt     = Number(benefits.shs ?? 2000);
    const peso       = (value) => `₱${Number(value).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const userAmt   = isSHS ? peso(shsAmt) : peso(collegeAmt);
    const userTrack = isSHS ? 'Senior High School (Grade 12)' : 'College';
    const academicYear = benefits.academic_year ?? '2026–2027';

    return (
        <StudentLayout
            title="Scholarship Benefits"
            subtitle="Benefit amount, claim details and payment notes for NEAP scholars."
            auth={auth}
        >
            <div className="w-full space-y-5">

                {/* Your benefit highlight */}
                <div className="page-hero relative overflow-hidden rounded-2xl p-6 sm:p-7 bg-gradient-to-br from-[#0F3D21] via-[#14532d] to-[#1B6B3A] ring-1 ring-black/5 text-white">
                    <div className="pointer-events-none absolute -right-16 -top-20 w-56 h-56 rounded-full bg-white/[0.06]" />
                    <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-200/90">Your Current Track</p>
                            <p className="text-xl sm:text-2xl font-extrabold mt-1.5">{userTrack}</p>
                            <p className="text-white/70 text-sm mt-1">NEAP Scholarship — AY {academicYear}</p>
                        </div>
                        <div className="sm:text-right shrink-0">
                            <p className="text-4xl font-extrabold leading-none">{userAmt}</p>
                            <p className="text-emerald-200/90 text-xs font-semibold mt-1.5 uppercase tracking-wider">per semester</p>
                        </div>
                    </div>
                </div>

                {/* Benefit cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    {BENEFIT_TIERS.map((tier) => {
                        const active = (tier.key === 'shs') === isSHS;
                        const amount = tier.key === 'shs' ? shsAmt : collegeAmt;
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
                            Keep your contact details updated in{' '}
                            <span className="font-semibold text-[#0E254B]">My Profile</span>{' '}
                            so NEAP can reach you when benefits are ready for release.
                        </p>
                    </div>
                </div>

            </div>
        </StudentLayout>
    );
}
