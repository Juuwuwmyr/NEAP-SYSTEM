import StudentLayout from '@/Layouts/StudentLayout';

const CLAUSES = [
    'That I am a recipient of the NEAP of the Municipality of Naujan, enrolled in ___ at ___.',
    'That BOTH my parents/LEGAL guardians are residents and registered voters of the Municipality of Naujan;',
    'That I am entitled to a maximum of: a. Two Thousand Pesos (Php. 2,000.00) per semester for Senior High School (Grade 12); b. Two Thousand Five Hundred Pesos (Php. 2,500.00) per semester for college;',
    'That in any case that I avail of any exchange program or incur prolonged illness, I must file a leave of absence, not exceeding one year, to the NEAP Office;',
    'That in case the NEAP Office gives permission for my leave of absence, I shall not be entitled to receive the scholarship benefits pertaining to the period of my absence;',
    'That I must PERSONALLY submit the requirements for the processing of my scholarship to the NEAP Office;',
    'That I must PERSONALLY transact with NEAP with utmost respect;',
    'That I shall observe the obligations and responsibilities of students, together with the rules and regulations of the school and the regulations established by the NEAP Office;',
    'That dishonesty or any display of conduct unbecoming of a courteous beneficiary shall AUTOMATICALLY DISQUALIFY me, as well, from the NEA Program;',
    'That the undersigned Parent/Legal Guardian understands that any display of misconduct or involvement in any activity that aims to malign or discredit the NEAP, the Municipal Government, its officials and programs shall disqualify his/her child from the program;',
    "That I must render 'service obligation' endorsed by Schools, Barangays and NEAP to the Municipality of Naujan prior to renewal of my benefits from NEAP; (please select: a. School/Community Clean-up drive; b. Coastal Clean-up drive; c. Tree Planting Activity)",
    'That I will adhere to the provisions of the Municipal Ordinance No. 170 series of 2025 and Executive Order No. 25-010;',
    'That I execute this affidavit in order to attest that I will faithfully abide the above guidelines set forth by the NEAP;',
    'That I am entitled to avail of the NEAP only during the period of my studies which shall be from S.Y. 2025 to S.Y. 2026 (2nd semester) only.',
];

export default function Affidavit({ application, profile, auth }) {
    const fullName    = profile
        ? `${profile.given_name} ${profile.middle_name ? profile.middle_name + ' ' : ''}${profile.last_name}`
        : auth?.user?.name ?? '___________________';
    const age         = profile?.age ?? '___';
    const civilStatus = profile?.civil_status ?? '___';
    const address     = profile
        ? [profile.house_no, profile.street_sitio, profile.barangay, profile.municipality, profile.province].filter(Boolean).join(', ')
        : '___________________';

    return (
        <StudentLayout title="Digital Affidavit" auth={auth}>
            {/* Print button (hidden during print) */}
            <div className="no-print mb-5 flex justify-end max-w-4xl">
                <button
                    onClick={() => window.print()}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#1a3a6b] transition-colors"
                >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0 1 10.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0 .229 2.523a1.125 1.125 0 0 1-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0 0 21 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 0 0-1.913-.247M6.34 18H5.25A2.25 2.25 0 0 1 3 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 0 1 1.913-.247m10.5 0a48.536 48.536 0 0 0-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5Zm-3 0h.008v.008H15V10.5Z" />
                    </svg>
                    Print Affidavit
                </button>
            </div>

            {/* Printable area */}
            <div id="affidavit-print" className="max-w-4xl bg-white rounded-2xl shadow-sm border border-slate-100 p-8 sm:p-12 print:shadow-none print:border-none print:rounded-none print:p-0">

                {/* Header */}
                <div className="text-center mb-8">
                    <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Republic of the Philippines</p>
                    <p className="text-xs text-slate-500">Province of Oriental Mindoro</p>
                    <p className="text-xs text-slate-500">Municipality of Naujan</p>
                    <p className="text-xs text-slate-500">Office of the Municipal Mayor</p>
                    <div className="mt-3 mb-4 flex justify-center">
                        <img src="/images/logo.png" alt="NEAP" className="w-14 h-14 object-contain" />
                    </div>
                    <h1 className="text-lg font-extrabold text-[#0E254B] uppercase tracking-wide">Naujan Educational Assistance Program</h1>
                    <h2 className="text-base font-bold text-[#0E254B] mt-1">AFFIDAVIT OF UNDERTAKING</h2>
                </div>

                <hr className="border-slate-200 mb-6" />

                {/* Intro */}
                <p className="text-sm text-slate-700 leading-relaxed mb-6">
                    I, <strong className="text-[#0E254B]">{fullName}</strong>, {age} years old, {civilStatus}, residing at {address},
                    after being duly sworn to in accordance with law, do hereby depose and state that:
                </p>

                {/* Clauses */}
                <ol className="space-y-4 mb-8">
                    {CLAUSES.map((clause, i) => (
                        <li key={i} className="flex items-start gap-3 text-sm text-slate-700 leading-relaxed">
                            <span className="shrink-0 w-6 font-bold text-[#0E254B]">{i + 1}.</span>
                            <span>{clause}</span>
                        </li>
                    ))}
                </ol>

                <p className="text-sm text-slate-700 leading-relaxed mb-8">
                    IN WITNESS WHEREOF, I have hereunto set my hand this _____ day of ___________, 2026 at Naujan, Oriental Mindoro, Philippines.
                </p>

                {/* Signature lines */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-8 mb-8">
                    {[
                        { label: 'Applicant', name: fullName },
                        { label: 'NEAP Support Staff', name: '' },
                        { label: 'Parent / Guardian', name: '' },
                    ].map((sig, i) => (
                        <div key={i} className="text-center">
                            <div className="border-b-2 border-[#0E254B] mb-2 h-10" />
                            <p className="text-xs font-bold text-slate-700">{sig.name || '\u00A0'}</p>
                            <p className="text-xs text-slate-400">{sig.label}</p>
                        </div>
                    ))}
                </div>

                {/* Noted by */}
                <div className="border-t border-slate-200 pt-6 text-center">
                    <p className="text-xs text-slate-400 mb-1">Noted by:</p>
                    <p className="font-bold text-[#0E254B] text-sm">MARILYN O. MORTEL, MPA</p>
                    <p className="text-xs text-slate-500">AA IV / NEAP Head</p>
                </div>

            </div>

            {/* Print styles */}
            <style>{`
                @media print {
                    .no-print { display: none !important; }
                    aside, header { display: none !important; }
                    .ml-64 { margin-left: 0 !important; }
                    body { background: white !important; }
                    #affidavit-print { margin: 0; padding: 2cm; }
                }
            `}</style>

        </StudentLayout>
    );
}
