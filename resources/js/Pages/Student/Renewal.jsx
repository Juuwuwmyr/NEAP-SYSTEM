import { Link } from '@inertiajs/react';
import StudentLayout from '@/Layouts/StudentLayout';

const REQUIRED_DOCS = [
    'Accomplished Application Form (with passport photo)',
    'Affidavit of Undertaking',
    'Copy of PSA/LCR Birth Certificate',
    'Recent Certificate of Residency (issued by Punong Barangay)',
    "Parent's/Guardian's Government ID",
    'Certificate of Enrollment',
    'Certificate of Good Moral Character',
    'Copy of Recent Transcript of Records or Grades',
];

export default function Renewal({ application, auth }) {
    const isApproved = application?.status === 'approved';

    return (
        <StudentLayout title="Semester Renewal" auth={auth}>
            <div className="max-w-3xl space-y-5">

                {/* Info card */}
                <div className="bg-[#0E254B] rounded-2xl p-6 text-white">
                    <h2 className="font-extrabold text-xl mb-2">Semester Renewal</h2>
                    <p className="text-white/70 text-sm leading-relaxed">
                        As a continuing NEAP scholar, you must renew your scholarship every semester by submitting updated requirements and completing your service obligation.
                    </p>
                </div>

                {/* Eligibility */}
                <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
                    <h3 className="font-bold text-[#0E254B] mb-4">Renewal Eligibility</h3>
                    <div className="space-y-3">
                        {[
                            { label: 'Currently enrolled in an accredited school', ok: true },
                            { label: 'Completed service obligation from previous semester', ok: null },
                            { label: 'Application status: Approved', ok: isApproved },
                            { label: 'No disciplinary record', ok: true },
                        ].map((item, i) => (
                            <div key={i} className="flex items-center gap-3">
                                <span className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${
                                    item.ok === true  ? 'bg-green-100 text-green-600' :
                                    item.ok === false ? 'bg-red-100 text-red-500' :
                                                        'bg-slate-100 text-slate-400'
                                }`}>
                                    {item.ok === true ? '✓' : item.ok === false ? '✗' : '?'}
                                </span>
                                <span className="text-sm text-slate-700">{item.label}</span>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Service obligation note */}
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex items-start gap-3">
                    <span className="text-amber-500 text-lg shrink-0">⚠️</span>
                    <div>
                        <p className="font-bold text-amber-800 text-sm mb-1">Service Obligation Required</p>
                        <p className="text-sm text-amber-800 leading-relaxed">
                            You must complete your service obligation (School/Community Clean-up, Coastal Clean-up, or Tree Planting) endorsed by your school, barangay, or NEAP before renewal will be processed.
                        </p>
                    </div>
                </div>

                {/* Documents checklist */}
                <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-100">
                        <p className="font-bold text-[#0E254B]">Renewal Requirements</p>
                        <p className="text-xs text-slate-400 mt-0.5">Same documents as initial application. Submit in person at NEAP Office.</p>
                    </div>
                    {REQUIRED_DOCS.map((doc, i) => (
                        <div key={i} className="flex items-center gap-4 px-6 py-3.5 border-b border-slate-50 last:border-0">
                            <span className="w-6 h-6 rounded-full bg-[#0E254B]/10 text-[#0E254B] flex items-center justify-center text-xs font-bold shrink-0">
                                {i + 1}
                            </span>
                            <span className="text-sm text-slate-700">{doc}</span>
                        </div>
                    ))}
                </div>

                {/* CTA */}
                <div className="flex gap-3">
                    <Link
                        href={route('apply.index')}
                        className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#0E254B] text-white font-semibold text-sm hover:bg-[#1a3a6b] transition-colors"
                    >
                        Start Renewal Application →
                    </Link>
                </div>

            </div>
        </StudentLayout>
    );
}
