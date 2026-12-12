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

const STATUS_MAP = {
    verified:  { label: 'Verified',   cls: 'bg-green-100 text-green-700' },
    submitted: { label: 'Submitted',  cls: 'bg-blue-100 text-blue-700' },
    pending:   { label: 'Pending',    cls: 'bg-slate-100 text-slate-500' },
};

export default function Requirements({ application, documents, auth }) {
    const docMap = {};
    (documents ?? []).forEach(d => { docMap[d.document_type] = d; });

    const getStatus = (docLabel) => {
        const doc = docMap[docLabel];
        if (!doc) return 'pending';
        return doc.verified_at ? 'verified' : 'submitted';
    };

    const handlePrint = () => window.print();

    return (
        <StudentLayout title="My Requirements" auth={auth}>
            <div className="max-w-3xl space-y-5">

                {/* Info banner */}
                <div className="bg-blue-50 border border-blue-200 rounded-2xl p-5 flex items-start gap-4">
                    <span className="text-2xl shrink-0">📍</span>
                    <div>
                        <p className="font-bold text-blue-800 text-sm mb-1">Face-to-Face Submission Only</p>
                        <p className="text-sm text-blue-700 leading-relaxed">
                            Submit all documents <strong>in person</strong> at the NEAP Office, Municipal Hall, Santiago, Naujan, Oriental Mindoro.
                            Office hours: <strong>Monday – Friday, 8:00 AM – 5:00 PM</strong>.
                        </p>
                    </div>
                </div>

                {/* Reference number */}
                {application?.reference_no && (
                    <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 flex items-center justify-between">
                        <span className="text-sm text-slate-500 font-medium">Reference No.</span>
                        <span className="font-extrabold text-[#0E254B] text-lg tracking-wider">{application.reference_no}</span>
                    </div>
                )}

                {/* Document checklist */}
                <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                        <div>
                            <p className="font-bold text-[#0E254B]">Required Documents Checklist</p>
                            <p className="text-xs text-slate-400 mt-0.5">Bring originals and photocopies.</p>
                        </div>
                        <button
                            onClick={handlePrint}
                            className="no-print px-4 py-2 rounded-lg bg-[#0E254B] text-white text-xs font-semibold hover:bg-[#1a3a6b] transition-colors flex items-center gap-2"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0 1 10.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0 .229 2.523a1.125 1.125 0 0 1-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0 0 21 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 0 0-1.913-.247M6.34 18H5.25A2.25 2.25 0 0 1 3 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 0 1 1.913-.247m10.5 0a48.536 48.536 0 0 0-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5Zm-3 0h.008v.008H15V10.5Z" />
                            </svg>
                            Print Checklist
                        </button>
                    </div>

                    {REQUIRED_DOCS.map((doc, i) => {
                        const st     = getStatus(doc);
                        const stCfg  = STATUS_MAP[st];
                        return (
                            <div key={i} className="flex items-center gap-4 px-6 py-4 border-b border-slate-50 last:border-0">
                                <span className="w-7 h-7 rounded-full bg-[#0E254B]/10 text-[#0E254B] flex items-center justify-center text-xs font-bold shrink-0">
                                    {i + 1}
                                </span>
                                <span className="flex-1 text-sm text-slate-700">{doc}</span>
                                <span className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-bold ${stCfg.cls}`}>{stCfg.label}</span>
                            </div>
                        );
                    })}
                </div>

                {/* Note */}
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex items-start gap-3">
                    <span className="text-amber-500 text-lg shrink-0">⚠️</span>
                    <p className="text-sm text-amber-800 leading-relaxed">
                        Documents uploaded online are <strong>not accepted</strong>. All requirements must be physically submitted to the NEAP Office for verification.
                    </p>
                </div>

            </div>
        </StudentLayout>
    );
}
