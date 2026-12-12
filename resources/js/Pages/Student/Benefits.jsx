import StudentLayout from '@/Layouts/StudentLayout';

export default function Benefits({ application, profile, auth }) {
    const yearLevel = profile ? null : null; // placeholder
    const educLevel = profile?.year_level ?? '';
    const isSHS     = educLevel.toLowerCase().includes('grade 12') || educLevel.toLowerCase().includes('senior high') || educLevel.toLowerCase().includes('shs');
    const userAmt   = isSHS ? '₱2,000.00' : '₱2,500.00';
    const userTrack = isSHS ? 'Senior High School (Grade 12)' : 'College';

    return (
        <StudentLayout title="Scholarship Benefits" auth={auth}>
            <div className="max-w-3xl space-y-5">

                {/* Header */}
                <div className="bg-[#0E254B] rounded-2xl p-6 text-white">
                    <h2 className="font-extrabold text-xl mb-1">Scholarship Benefits</h2>
                    <p className="text-white/70 text-sm">NEAP Scholarship — AY 2026–2027</p>
                </div>

                {/* Benefit cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    {/* SHS */}
                    <div className={`rounded-2xl p-6 border-2 ${isSHS ? 'border-[#0E254B] bg-[#0E254B]/5' : 'border-slate-100 bg-white'} shadow-sm`}>
                        <div className="flex items-center justify-between mb-3">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Senior High School</span>
                            {isSHS && <span className="px-2.5 py-0.5 rounded-full bg-[#0E254B] text-white text-xs font-bold">Your Level</span>}
                        </div>
                        <p className="text-sm text-slate-500 mb-2">Grade 12 / SHS Students</p>
                        <p className="text-4xl font-extrabold text-[#0E254B]">₱2,000<span className="text-lg text-slate-400 font-normal">.00</span></p>
                        <p className="text-xs text-slate-400 mt-1">per semester</p>
                    </div>

                    {/* College */}
                    <div className={`rounded-2xl p-6 border-2 ${!isSHS ? 'border-[#0E254B] bg-[#0E254B]/5' : 'border-slate-100 bg-white'} shadow-sm`}>
                        <div className="flex items-center justify-between mb-3">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">College</span>
                            {!isSHS && <span className="px-2.5 py-0.5 rounded-full bg-[#0E254B] text-white text-xs font-bold">Your Level</span>}
                        </div>
                        <p className="text-sm text-slate-500 mb-2">College / University Students</p>
                        <p className="text-4xl font-extrabold text-[#0E254B]">₱2,500<span className="text-lg text-slate-400 font-normal">.00</span></p>
                        <p className="text-xs text-slate-400 mt-1">per semester</p>
                    </div>
                </div>

                {/* Your benefit highlight */}
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 flex items-center justify-between gap-4">
                    <div>
                        <p className="text-emerald-700 font-bold text-sm">Your Current Track</p>
                        <p className="text-emerald-800 text-xs mt-0.5">{userTrack}</p>
                    </div>
                    <p className="text-2xl font-extrabold text-emerald-700">{userAmt}<span className="text-sm font-normal text-emerald-500"> / sem</span></p>
                </div>

                {/* Payment notes */}
                <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
                    <h3 className="font-bold text-[#0E254B] mb-4">Payment Notes</h3>
                    <ul className="space-y-3">
                        {[
                            'Benefits are released per semester after verification of all submitted requirements.',
                            'You must personally claim your benefits at the NEAP Office with a valid ID.',
                            'Benefits are non-transferable and cannot be claimed by a representative.',
                            'Failure to complete service obligation will delay release of benefits.',
                            'Benefits are subject to availability of municipal funds.',
                        ].map((note, i) => (
                            <li key={i} className="flex items-start gap-3 text-sm text-slate-600">
                                <span className="w-5 h-5 rounded-full bg-[#0E254B]/10 text-[#0E254B] flex items-center justify-center text-xs font-bold shrink-0 mt-0.5">{i + 1}</span>
                                {note}
                            </li>
                        ))}
                    </ul>
                </div>

            </div>
        </StudentLayout>
    );
}
