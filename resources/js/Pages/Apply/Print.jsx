import { Head, Link } from '@inertiajs/react';

const DOC_TYPES = [
    'Accomplished Application Form (with passport photo)',
    'Affidavit of Undertaking',
    'Copy of PSA/LCR Birth Certificate',
    'Recent Certificate of Residency',
    "Parent's/Guardian's Government ID",
    'Certificate of Enrollment',
    'Certificate of Good Moral Character',
    'Copy of Recent Transcript of Records/Grades',
];

function FieldRow({ label, value, wide }) {
    return (
        <div className={`flex gap-1 items-baseline ${wide ? 'col-span-2' : ''}`}>
            <span className="text-[9px] text-slate-500 whitespace-nowrap">{label}:</span>
            <span className="flex-1 border-b border-slate-400 text-[11px] font-medium text-slate-800 pb-0.5 min-w-0">
                {value ?? ''}
            </span>
        </div>
    );
}

export default function Print({ application, profile, education, family }) {
    const docs = application?.documents ?? [];
    const uploadedTypes = docs.map((d) => d.document_type);

    function fullName() {
        const parts = [profile?.last_name, profile?.given_name, profile?.middle_name].filter(Boolean);
        return parts.join(', ');
    }

    function address() {
        return [profile?.house_no, profile?.street_sitio, profile?.barangay, profile?.municipality, profile?.province]
            .filter(Boolean)
            .join(', ');
    }

    return (
        <>
            <Head title="NEAP Application Form — Print" />
            <style>{`@media print { .no-print { display: none !important; } body { font-size: 11px; } }`}</style>

            {/* Action buttons */}
            <div className="no-print fixed top-4 right-4 z-50 flex gap-3">
                <Link
                    href={route('dashboard')}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 shadow transition-colors"
                >
                    ← Back to Dashboard
                </Link>
                <button
                    onClick={() => window.print()}
                    className="px-4 py-2 rounded-lg bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#143D73] shadow transition-colors"
                >
                    🖨 Print This Form
                </button>
            </div>

            {/* Printable area */}
            <div className="max-w-[850px] mx-auto px-6 py-8 bg-white min-h-screen text-slate-800" style={{ fontFamily: 'Arial, sans-serif' }}>

                {/* Header */}
                <div className="flex items-start justify-between mb-4">
                    {/* Municipality seal placeholder */}
                    <div className="w-16 h-16 border-2 border-slate-300 rounded-full flex items-center justify-center text-[9px] text-slate-400 text-center leading-tight">
                        Municipal<br />Seal
                    </div>

                    {/* Center text */}
                    <div className="flex-1 text-center px-4">
                        <p className="text-[11px] font-semibold uppercase tracking-wide">Republic of the Philippines</p>
                        <p className="text-[11px] font-semibold uppercase tracking-wide">Province of Oriental Mindoro</p>
                        <p className="text-[13px] font-bold uppercase tracking-wide mt-0.5">Office of the Municipal Mayor</p>
                        <p className="text-[14px] font-extrabold uppercase tracking-wider text-[#0E254B] mt-1">
                            Naujan Educational Assistance Program (NEAP)
                        </p>
                        <p className="text-[11px] text-slate-600 mt-0.5">Santiago, Naujan Oriental Mindoro, 5204</p>
                        <div className="mt-2 inline-block border border-slate-400 px-4 py-0.5">
                            <p className="text-[13px] font-bold uppercase tracking-wide">Application Form</p>
                        </div>
                    </div>

                    {/* Logo */}
                    <img src="/images/logo.png" alt="NEAP Logo" className="w-16 h-16 object-contain" />
                </div>

                <div className="flex gap-4">
                    {/* Main form content */}
                    <div className="flex-1 space-y-4">

                        {/* Reference / Date row */}
                        <div className="flex gap-6 text-[10px]">
                            <div className="flex gap-1 items-baseline">
                                <span className="text-slate-500">Reference No.:</span>
                                <span className="border-b border-slate-400 px-10 font-semibold">{application?.reference_no ?? ''}</span>
                            </div>
                            <div className="flex gap-1 items-baseline">
                                <span className="text-slate-500">Date:</span>
                                <span className="border-b border-slate-400 px-16">{application?.submitted_at ? new Date(application.submitted_at).toLocaleDateString('en-PH') : ''}</span>
                            </div>
                        </div>

                        {/* PERSONAL INFORMATION */}
                        <div>
                            <div className="bg-[#0E254B] text-white text-[10px] font-bold uppercase px-2 py-0.5 tracking-wide mb-2">
                                I. Personal Information
                            </div>
                            <div className="grid grid-cols-2 gap-x-6 gap-y-2">
                                <FieldRow label="Last Name" value={profile?.last_name} />
                                <FieldRow label="Given Name" value={profile?.given_name} />
                                <FieldRow label="Middle Name" value={profile?.middle_name} />
                                <FieldRow label="Age" value={profile?.age} />
                                <FieldRow label="Birthday" value={profile?.birthday} />
                                <FieldRow label="Place of Birth" value={profile?.place_of_birth} />
                                <FieldRow label="Civil Status" value={profile?.civil_status} />
                                <FieldRow label="Contact No." value={profile?.contact_no} />
                                <FieldRow label="Email Address" value={profile?.email_address} wide />
                                <FieldRow label="Complete Address" value={address()} wide />
                                <FieldRow label="Height (cm)" value={profile?.height} />
                                <FieldRow label="Weight (kg)" value={profile?.weight} />
                                <FieldRow label="Special Skills" value={profile?.special_skills} wide />
                            </div>
                        </div>

                        {/* EDUCATIONAL BACKGROUND */}
                        <div>
                            <div className="bg-[#0E254B] text-white text-[10px] font-bold uppercase px-2 py-0.5 tracking-wide mb-2">
                                II. Educational Background
                            </div>
                            <div className="grid grid-cols-2 gap-x-6 gap-y-2">
                                <FieldRow label="School Name" value={education?.school_name} wide />
                                <FieldRow label="Year Level" value={education?.year_level} />
                                <FieldRow label="School Type" value={education?.school_type} />
                                <FieldRow label="Course / Major" value={education?.course_major} />
                                <FieldRow label="Academic Standing" value={education?.academic_standing} />
                            </div>
                        </div>

                        {/* FAMILY BACKGROUND */}
                        <div>
                            <div className="bg-[#0E254B] text-white text-[10px] font-bold uppercase px-2 py-0.5 tracking-wide mb-2">
                                III. Family Background
                            </div>
                            <div className="grid grid-cols-2 gap-x-6 gap-y-2">
                                <FieldRow label="Father's Name" value={family?.father_name} />
                                <FieldRow label="Father's Occupation" value={family?.father_occupation} />
                                <FieldRow label="Mother's Name" value={family?.mother_name} />
                                <FieldRow label="Mother's Occupation" value={family?.mother_occupation} />
                                <FieldRow label="Contact Numbers" value={family?.contact_numbers} />
                                <FieldRow label="Annual Income" value={family?.household_annual_income ? `₱${Number(family.household_annual_income).toLocaleString()}` : ''} />
                                <FieldRow label="Address" value={family?.address} wide />
                            </div>

                            {/* Siblings */}
                            {family?.siblings?.length > 0 && (
                                <div className="mt-2">
                                    <p className="text-[9px] font-semibold text-slate-600 mb-1 uppercase">Siblings</p>
                                    <table className="w-full text-[9px] border-collapse">
                                        <thead>
                                            <tr className="bg-slate-100">
                                                <th className="border border-slate-300 px-2 py-0.5 text-left">#</th>
                                                <th className="border border-slate-300 px-2 py-0.5 text-left">Name</th>
                                                <th className="border border-slate-300 px-2 py-0.5 text-left">Age</th>
                                                <th className="border border-slate-300 px-2 py-0.5 text-left">Grade &amp; School</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {family.siblings.map((s, i) => (
                                                <tr key={i}>
                                                    <td className="border border-slate-300 px-2 py-0.5">{i + 1}</td>
                                                    <td className="border border-slate-300 px-2 py-0.5">{s.name}</td>
                                                    <td className="border border-slate-300 px-2 py-0.5">{s.age}</td>
                                                    <td className="border border-slate-300 px-2 py-0.5">{s.grade_school}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>

                        {/* ESSAY */}
                        <div>
                            <div className="bg-[#0E254B] text-white text-[10px] font-bold uppercase px-2 py-0.5 tracking-wide mb-2">
                                IV. Essay
                            </div>
                            <div className="border border-slate-300 rounded p-2 min-h-[80px] text-[10px] leading-relaxed whitespace-pre-wrap">
                                {application?.essay ?? ''}
                            </div>
                            <div className="flex gap-6 mt-1 text-[9px] text-slate-500">
                                <span>Service Obligation Willing: <strong>{application?.service_obligation_willing ? 'Yes' : 'No'}</strong></span>
                                {application?.service_obligation_willing && (
                                    <span>Choice: <strong>{application?.service_obligation_choice ?? '—'}</strong></span>
                                )}
                            </div>
                        </div>

                        {/* APPLICANT'S DECLARATION */}
                        <div>
                            <div className="bg-[#0E254B] text-white text-[10px] font-bold uppercase px-2 py-0.5 tracking-wide mb-2">
                                V. Applicant's Declaration
                            </div>
                            <p className="text-[9px] leading-relaxed text-slate-700">
                                I hereby certify that all information provided in this application form is true, correct, and complete to the best of my knowledge and belief.
                                I understand that any false or misleading information may result in the rejection of my application or cancellation of any assistance granted.
                            </p>
                            <div className="grid grid-cols-2 gap-8 mt-4">
                                <div>
                                    <div className="border-b border-slate-400 mt-6" />
                                    <p className="text-[9px] text-center mt-1 text-slate-600">Signature of Applicant over Printed Name</p>
                                </div>
                                <div>
                                    <div className="border-b border-slate-400 mt-6" />
                                    <p className="text-[9px] text-center mt-1 text-slate-600">Date</p>
                                </div>
                            </div>
                        </div>

                        {/* FOR NEAP USE ONLY */}
                        <div className="border-2 border-[#0E254B] rounded p-3">
                            <p className="text-[10px] font-bold uppercase text-[#0E254B] mb-2">For NEAP Use Only</p>
                            <div className="grid grid-cols-2 gap-4">
                                <FieldRow label="Application Received By" value="" />
                                <FieldRow label="Date Received" value="" />
                                <FieldRow label="Assessed By" value="" />
                                <FieldRow label="Date Assessed" value="" />
                                <FieldRow label="Remarks" value="" wide />
                            </div>
                        </div>

                        {/* Certified by */}
                        <div className="text-center pt-4">
                            <div className="border-b border-slate-400 w-64 mx-auto mt-8" />
                            <p className="text-[10px] font-bold mt-1">MARILYN OFRECIO-MORTEL, MPA</p>
                            <p className="text-[9px] text-slate-600">AA IV / NEAP Head</p>
                            <p className="text-[9px] text-slate-500 italic">Certified by</p>
                        </div>
                    </div>

                    {/* Right sidebar: photo box + documentary requirements */}
                    <div className="w-44 shrink-0 flex flex-col gap-4">

                        {/* Passport photo box */}
                        <div>
                            <p className="text-[9px] font-semibold text-slate-600 mb-1 uppercase">2x2 Photo</p>
                            <div className="border-2 border-slate-400" style={{ width: '1.4in', height: '1.8in', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                {profile?.photo ? (
                                    <img src={`/storage/${profile.photo}`} alt="Passport Photo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                ) : (
                                    <span style={{ fontSize: '9px', color: '#94a3b8', textAlign: 'center', padding: '4px' }}>Paste photo here</span>
                                )}
                            </div>
                        </div>

                        {/* Documentary Requirements checklist */}
                        <div>
                            <div className="bg-[#0E254B] text-white text-[9px] font-bold uppercase px-2 py-0.5 tracking-wide mb-2">
                                Documentary Requirements
                            </div>
                            <ul className="space-y-1">
                                {DOC_TYPES.map((docType) => {
                                    const checked = uploadedTypes.includes(docType);
                                    return (
                                        <li key={docType} className="flex items-start gap-1.5 text-[9px]">
                                            <span className={`mt-0.5 w-3 h-3 border shrink-0 flex items-center justify-center ${checked ? 'border-green-600 bg-green-600 text-white' : 'border-slate-400'}`}>
                                                {checked ? '✓' : ''}
                                            </span>
                                            <span className="leading-tight text-slate-700">{docType}</span>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    </div>
                </div>
            </div>
        </>
    );
}
