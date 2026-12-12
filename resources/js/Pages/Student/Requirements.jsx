import StudentLayout from '@/Layouts/StudentLayout';
import { RecordCard } from '@/Components/RecordCard';
import { DOCUMENTS, RENEWAL_DOCUMENTS, documentLabel } from '@/constants/scholarship';

const STATES = {
    verified:  { label: 'Verified',        cls: 'bg-green-100 text-green-700',   dot: 'bg-green-500',  circle: 'bg-green-500 text-white', complete: true },
    received:  { label: 'Received',        cls: 'bg-blue-100 text-blue-700',     dot: 'bg-blue-500',   circle: 'bg-blue-500 text-white',  complete: true },
    requested: { label: 'Requested',       cls: 'bg-amber-100 text-amber-700',   dot: 'bg-amber-500',  circle: 'bg-amber-500 text-white', complete: false },
    invalid:   { label: 'Invalid',         cls: 'bg-red-100 text-red-700',       dot: 'bg-red-500',    circle: 'bg-red-500 text-white',   complete: false },
    uploaded:  { label: 'Uploaded',        cls: 'bg-indigo-100 text-indigo-700', dot: 'bg-indigo-500', circle: 'bg-indigo-500 text-white', complete: false },
    pending:   { label: 'To submit',       cls: 'bg-slate-100 text-slate-500',   dot: 'bg-slate-400',  circle: 'bg-slate-100 text-slate-500', complete: false },
};

function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' });
}

export default function Requirements({ application, documents = [], requests = [], required_document_types = [], auth }) {
    const isRenewal = application?.application_type === 'renewal';
    const labelFor = (type) => documentLabel(type, isRenewal);

    const requiredTypes = required_document_types.length
        ? required_document_types
        : (isRenewal ? RENEWAL_DOCUMENTS.map((doc) => doc.key) : DOCUMENTS.map((doc) => doc.key));

    const docMap = {};
    documents.forEach((doc) => { docMap[doc.document_type] = doc; });

    const openRequests = requests.filter((request) => request.status === 'requested');
    const openByType = {};
    openRequests.forEach((request) => {
        openByType[request.document_type] = openByType[request.document_type] ?? [];
        openByType[request.document_type].push(request);
    });

    function stateFor(type) {
        const doc = docMap[type];
        if (doc) {
            if (doc.verification_status === 'verified' || doc.is_verified) return 'verified';
            if (doc.verification_status === 'invalid') return 'invalid';
            if (doc.received_at) return 'received';
            if (doc.file_path) return 'uploaded';
            return 'received';
        }
        return openByType[type] ? 'requested' : 'pending';
    }

    const states = requiredTypes.map(stateFor);
    const total = requiredTypes.length;
    const onFile = states.filter((state) => state === 'verified' || state === 'received').length;
    const verifiedCount = states.filter((state) => state === 'verified').length;

    const handlePrint = () => window.print();

    return (
        <StudentLayout
            title="My Requirements"
            subtitle={isRenewal
                ? 'Track the requirements for your semester renewal at the NEAP Office.'
                : 'Check which documents you still need to submit in person at the NEAP Office.'}
            auth={auth}
        >
            <div className="w-full space-y-5">

                {/* Info banner */}
                <div className="bg-blue-50 border border-blue-200 rounded-2xl p-5 flex items-start gap-4">
                    <span className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" />
                        </svg>
                    </span>
                    <div>
                        <p className="font-bold text-blue-800 text-sm mb-1">Face-to-Face Submission Only</p>
                        <p className="text-sm text-blue-700 leading-relaxed">
                            Submit all documents <strong>in person</strong> at the NEAP Office, Municipal Hall, Santiago, Naujan, Oriental Mindoro.
                            Office hours: <strong>Monday – Friday, 8:00 AM – 5:00 PM</strong>.
                        </p>
                    </div>
                </div>

                {/* Open document requests from NEAP staff */}
                {openRequests.length > 0 && (
                    <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5">
                        <div className="flex items-start gap-3">
                            <span className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                                <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
                                </svg>
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="font-bold text-amber-900 text-sm">
                                    {openRequests.length} document {openRequests.length === 1 ? 'request' : 'requests'} from the NEAP Office
                                </p>
                                <div className="mt-3 space-y-3">
                                    {openRequests.map((request) => (
                                        <RecordCard
                                            key={request.id}
                                            code={`REQ-${String(request.id).padStart(4, '0')}`}
                                            codeIcon="document"
                                            status="Requested"
                                            statusClass="bg-amber-50 text-amber-700"
                                            accent
                                            title={labelFor(request.document_type)}
                                            subtitle={request.message || 'Please submit this requirement at the NEAP Office.'}
                                            meta={[
                                                { icon: 'calendar', text: `Requested ${formatDate(request.created_at)}` },
                                                request.requester?.name ? { icon: 'user', text: request.requester.name } : null,
                                            ]}
                                        />
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Summary strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
                    {application?.reference_no && (
                        <div className="sm:col-span-2 bg-white rounded-2xl px-5 py-4 shadow-sm border border-slate-200/70 flex items-center justify-between gap-4">
                            <div>
                                <p className="text-[11px] text-slate-400 font-bold uppercase tracking-[0.12em]">Reference No.</p>
                                <p className="font-extrabold text-[#0E254B] text-lg tracking-[0.08em] mt-0.5 break-all">{application.reference_no}</p>
                                <p className="text-[11px] text-slate-400 mt-1">
                                    {isRenewal ? 'Semester renewal application' : 'New scholarship application'}
                                </p>
                            </div>
                            <span className="w-10 h-10 rounded-xl bg-[#0E254B]/[0.06] text-[#0E254B] flex items-center justify-center shrink-0">
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25ZM6.75 12h.008v.008H6.75V12Zm0 3h.008v.008H6.75V15Zm0 3h.008v.008H6.75V18Z" />
                                </svg>
                            </span>
                        </div>
                    )}
                    <div className={`bg-white rounded-2xl px-5 py-4 shadow-sm border border-slate-200/70 ${application?.reference_no ? '' : 'sm:col-span-3'}`}>
                        <p className="text-[11px] text-slate-400 font-bold uppercase tracking-[0.12em]">Progress</p>
                        <p className="font-extrabold text-[#0E254B] text-lg mt-0.5">
                            {onFile}<span className="text-slate-400 font-medium text-sm"> of {total} on file</span>
                        </p>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 mt-2 overflow-hidden">
                            <div
                                className="h-full rounded-full bg-gradient-to-r from-[#0E254B] to-[#2C6BA8]"
                                style={{ width: `${(onFile / Math.max(total, 1)) * 100}%` }}
                            />
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1.5">{verifiedCount} verified by NEAP</p>
                    </div>
                </div>

                {/* Document checklist */}
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200/70 overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <p className="font-bold text-[#0E254B]">Required Documents Checklist</p>
                            <p className="text-xs text-slate-400 mt-0.5">Bring originals and photocopies.</p>
                        </div>
                        <button
                            onClick={handlePrint}
                            className="no-print inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0E254B] text-white text-xs font-bold hover:bg-[#143D73] transition-colors"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0 1 10.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0 .229 2.523a1.125 1.125 0 0 1-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0 0 21 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 0 0-1.913-.247M6.34 18H5.25A2.25 2.25 0 0 1 3 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 0 1 1.913-.247m10.5 0a48.536 48.536 0 0 0-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5Zm-3 0h.008v.008H15V10.5Z" />
                            </svg>
                            Print Checklist
                        </button>
                    </div>

                    <div className="space-y-3 p-3 md:hidden">
                        {requiredTypes.map((type, index) => {
                            const doc = docMap[type];
                            const state = stateFor(type);
                            const cfg = STATES[state];
                            const request = openByType[type]?.[0];

                            return (
                                <RecordCard
                                    key={type}
                                    code={`DOC-${String(index + 1).padStart(3, '0')}`}
                                    codeIcon="document"
                                    status={cfg.label}
                                    statusClass={cfg.cls}
                                    accent={state === 'invalid' || state === 'requested'}
                                    title={labelFor(type)}
                                    subtitle="Bring the original and a photocopy to the NEAP Office."
                                    meta={[
                                        doc?.received_at ? { icon: 'calendar', text: `Received ${formatDate(doc.received_at)}${doc.receiver?.name ? ` · ${doc.receiver.name}` : ''}` } : null,
                                        doc?.verification_status === 'verified' && doc?.verified_at ? { icon: 'check', text: `Verified ${formatDate(doc.verified_at)}` } : null,
                                        !doc?.received_at && doc?.file_path ? { icon: 'document', text: 'Submitted online — bring the original to the NEAP Office.' } : null,
                                    ]}
                                >
                                    {doc?.verification_status === 'invalid' && doc?.remarks && (
                                        <p className="mt-2 text-[11px] text-red-700 bg-red-50 border border-red-100 rounded-lg px-2.5 py-1.5 leading-relaxed">
                                            <span className="font-bold">Staff remarks:</span> {doc.remarks}
                                        </p>
                                    )}
                                    {request && state !== 'verified' && (
                                        <p className="mt-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-2.5 py-1.5 leading-relaxed">
                                            <span className="font-bold">NEAP requested:</span> {request.message || 'Please submit this requirement.'}
                                        </p>
                                    )}
                                </RecordCard>
                            );
                        })}
                    </div>

                    <div className="hidden divide-y divide-slate-100 md:block">
                        {requiredTypes.map((type, index) => {
                            const doc = docMap[type];
                            const state = stateFor(type);
                            const cfg = STATES[state];
                            const request = openByType[type]?.[0];
                            return (
                                <div key={type} className="flex items-start gap-3.5 px-6 py-4">
                                    <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${cfg.circle}`}>
                                        {cfg.complete ? (
                                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                            </svg>
                                        ) : state === 'invalid' ? '!' : index + 1}
                                    </span>
                                    <div className="flex-1 min-w-0">
                                        <p className="text-sm text-slate-700 leading-snug">{labelFor(type)}</p>

                                        {doc?.received_at && (
                                            <p className="text-[11px] text-slate-400 mt-1">
                                                Received at NEAP Office {formatDate(doc.received_at)}
                                                {doc.receiver?.name ? ` · ${doc.receiver.name}` : ''}
                                            </p>
                                        )}
                                        {!doc?.received_at && doc?.file_path && (
                                            <p className="text-[11px] text-slate-400 mt-1">
                                                Submitted online — bring the original to the NEAP Office.
                                            </p>
                                        )}
                                        {doc?.verification_status === 'verified' && doc?.verified_at && (
                                            <p className="text-[11px] text-green-700 mt-1">Verified {formatDate(doc.verified_at)}</p>
                                        )}
                                        {doc?.verification_status === 'invalid' && doc?.remarks && (
                                            <p className="mt-1.5 text-[11px] text-red-700 bg-red-50 border border-red-100 rounded-lg px-2.5 py-1.5 leading-relaxed">
                                                <span className="font-bold">Staff remarks:</span> {doc.remarks}
                                            </p>
                                        )}
                                        {request && state !== 'verified' && (
                                            <p className="mt-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-2.5 py-1.5 leading-relaxed">
                                                <span className="font-bold">NEAP requested:</span> {request.message || 'Please submit this requirement.'}
                                            </p>
                                        )}
                                    </div>
                                    <span className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold ${cfg.cls}`}>
                                        <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
                                        {cfg.label}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* Note */}
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                        <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
                        </svg>
                    </span>
                    <p className="text-sm text-amber-800 leading-relaxed">
                        Documents uploaded online are <strong>not accepted</strong>. All requirements must be physically submitted to the NEAP Office for verification.
                        Your checklist updates once staff record your documents as received.
                    </p>
                </div>

            </div>
        </StudentLayout>
    );
}
