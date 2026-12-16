import { useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import StaffLayout from '@/Layouts/StaffLayout';
import Modal from '@/Components/Modal';
import { DOCUMENTS, RENEWAL_DOCUMENTS, documentLabel } from '@/constants/scholarship';

function StatusBadge({ status }) {
    const cfg = {
        draft:        'bg-slate-100 text-slate-600',
        submitted:    'bg-blue-100 text-blue-700',
        under_review: 'bg-amber-100 text-amber-700',
        approved:     'bg-green-100 text-green-700',
        rejected:     'bg-red-100 text-red-700',
        incomplete:   'bg-orange-100 text-orange-700',
    };
    const labels = {
        draft: 'Draft', submitted: 'Submitted', under_review: 'Under Review',
        approved: 'Approved', rejected: 'Rejected', incomplete: 'Incomplete',
    };
    return (
        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${cfg[status] ?? 'bg-slate-100 text-slate-600'}`}>
            {labels[status] ?? status}
        </span>
    );
}

function InfoRow({ label, value }) {
    return (
        <div>
            <dt className="text-xs font-medium text-slate-500 uppercase tracking-wide">{label}</dt>
            <dd className="mt-0.5 text-sm text-slate-800 font-medium">{value || '—'}</dd>
        </div>
    );
}

function SectionCard({ title, children, action = null }) {
    return (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50 flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-[#0E254B]">{title}</h3>
                {action}
            </div>
            <div className="p-5">{children}</div>
        </div>
    );
}

function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' });
}

// Camera-captured documents are reviewed in the dedicated verification panel so
// their versions, hashes and audit trail stay intact.
const CAMERA_DOCUMENT_TYPES = ['birth_certificate', 'residency_cert', 'enrollment_cert', 'good_moral', 'transcript', 'parent_id'];

const CAMERA_SECURITY_LABELS = {
    secure_capture: 'Secure capture',
    review_required: 'Camera review required',
    suspicious: 'Suspicious capture',
    camera_verification_unavailable: 'Camera verification unavailable',
};

const AUTHENTICITY_LABELS = {
    no_significant_indicators: 'No significant indicators detected',
    review_required: 'Authenticity review required',
    possible_manipulation: 'Possible manipulation detected',
    assessment_unavailable: 'Authenticity assessment unavailable',
};

const CAMERA_STAFF_STATUS = {
    submitted: ['Pending verification', 'bg-amber-100 text-amber-700'],
    under_verification: ['Under verification', 'bg-amber-100 text-amber-700'],
    verified: ['Verified by NEAP Staff', 'bg-emerald-100 text-emerald-700'],
    for_correction: ['For correction', 'bg-orange-100 text-orange-700'],
    rejected: ['Rejected', 'bg-red-100 text-red-700'],
};

function isCameraRequirement(type, isRenewal) {
    return CAMERA_DOCUMENT_TYPES.includes(type) && (type !== 'transcript' || isRenewal);
}

function CameraDocumentRow({ application, doc }) {
    const isRenewal = application.application_type === 'renewal';
    const [staffLabel, staffClass] = CAMERA_STAFF_STATUS[doc.document_status] ?? CAMERA_STAFF_STATUS.submitted;
    const [verifying, setVerifying] = useState(false);
    const sizeKb = doc.file_size ? Math.round(doc.file_size / 1024) : null;
    const pending = doc.document_status === 'submitted' || doc.document_status === 'under_verification';

    function quickVerify() {
        setVerifying(true);
        router.post(route('staff.documents.verify', doc.id), {}, {
            preserveScroll: true,
            onFinish: () => setVerifying(false),
        });
    }

    return (
        <div className="py-3.5 border-b border-slate-100 last:border-0 space-y-2">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800">{documentLabel(doc.document_type, isRenewal)}</p>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                        Camera capture · version {doc.current_version ?? 1}
                        {sizeKb ? ` · ${sizeKb} KB` : ''}
                        {doc.submitted_at ? ` · ${formatDate(doc.submitted_at)}` : ''}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                        {CAMERA_SECURITY_LABELS[doc.camera_security_status] ?? 'Camera security not recorded'}
                        {' · '}
                        {AUTHENTICITY_LABELS[doc.authenticity_assessment] ?? 'Authenticity not assessed'}
                    </p>
                    {doc.remarks && <p className="text-[11px] text-slate-400 mt-0.5">Remark: {doc.remarks}</p>}
                </div>
                <span className={`inline-flex shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold ${staffClass}`}>
                    {staffLabel}
                </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                {pending && (
                    <button
                        type="button"
                        onClick={quickVerify}
                        disabled={verifying}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors"
                    >
                        {verifying ? 'Verifying…' : 'Verify'}
                    </button>
                )}
                <Link
                    href={route('staff.documents.show', doc.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#0E254B] text-white text-xs font-semibold hover:bg-[#1a3a6b] transition-colors"
                >
                    Open review
                </Link>
                <a
                    href={`/documents/${doc.id}/file`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B] transition-colors"
                >
                    View file
                </a>
            </div>
        </div>
    );
}

// ── Document row with verified / invalid marks ───────────────────────────────
function DocumentRow({ application, doc }) {
    const isRenewal = application.application_type === 'renewal';
    const initial = doc.verification_status ?? (doc.is_verified ? 'verified' : 'pending');
    const [status, setStatus] = useState(initial);
    const [remarks, setRemarks] = useState(doc.remarks ?? '');
    const [saving, setSaving] = useState(false);
    const [quickSaving, setQuickSaving] = useState(false);
    const [receiving, setReceiving] = useState(false);
    const [verifyOpen, setVerifyOpen] = useState(false);

    function quickVerify() {
        setQuickSaving(true);
        router.patch(route('staff.document.update', doc.id), { verification_status: 'verified', remarks: doc.remarks ?? '' }, {
            preserveScroll: true,
            onSuccess: () => setStatus('verified'),
            onFinish: () => setQuickSaving(false),
        });
    }

    function save() {
        setSaving(true);
        router.patch(route('staff.document.update', doc.id), { verification_status: status, remarks }, {
            preserveScroll: true,
            onFinish: () => setSaving(false),
            onSuccess: () => setVerifyOpen(false),
        });
    }

    function receive() {
        setReceiving(true);
        router.post(route('staff.document.receive', application.id), { document_type: doc.document_type }, {
            preserveScroll: true,
            onFinish: () => setReceiving(false),
        });
    }

    const badge = {
        pending: 'bg-slate-100 text-slate-500',
        verified: 'bg-green-100 text-green-700',
        invalid: 'bg-red-100 text-red-700',
    }[status] ?? 'bg-slate-100 text-slate-500';

    const sizeKb = doc.file_size ? Math.round(doc.file_size / 1024) : null;
    const received = !!doc.received_at;

    return (
        <div className="py-3.5 border-b border-slate-100 last:border-0 space-y-2">
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800">{documentLabel(doc.document_type, isRenewal)}</p>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {doc.file_path
                            ? `Uploaded${doc.file_name ? ` · ${doc.file_name}` : ''}${sizeKb ? ` · ${sizeKb} KB` : ''}`
                            : 'Hard copy — no digital file'}
                    </p>
                    {received ? (
                        <p className="text-[11px] text-slate-400 mt-0.5">
                            Received at NEAP Office {formatDate(doc.received_at)}
                            {doc.receiver?.name ? ` · ${doc.receiver.name}` : ''}
                        </p>
                    ) : (
                        <button
                            type="button"
                            onClick={receive}
                            disabled={receiving}
                            className="mt-1 text-[11px] font-bold text-[#0E254B] hover:underline disabled:opacity-60"
                        >
                            {receiving ? 'Recording…' : 'Record F2F receipt'}
                        </button>
                    )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${badge}`}>
                        {status === 'pending' ? (received ? 'Received' : 'Pending') : status === 'verified' ? 'Verified' : 'Invalid'}
                    </span>
                    {doc.file_path && (
                        <a href={`/storage/${doc.file_path}`} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-[#0E254B] hover:underline">
                            View
                        </a>
                    )}
                </div>
            </div>

            <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] text-slate-400 truncate">
                    {doc.remarks ? `Remark: ${doc.remarks}` : 'No verification remark'}
                </p>
                <div className="flex shrink-0 items-center gap-1.5">
                    {status !== 'verified' && (
                        <button
                            type="button"
                            onClick={quickVerify}
                            disabled={quickSaving}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors"
                        >
                            {quickSaving ? 'Verifying…' : 'Verify'}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setVerifyOpen(true)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B] transition-colors"
                    >
                        Remarks / Status
                    </button>
                </div>
            </div>

            <Modal
                open={verifyOpen}
                onClose={() => setVerifyOpen(false)}
                eyebrow="Document Verification"
                title={documentLabel(doc.document_type, isRenewal)}
                subtitle="Set the verification status and record any remark for this requirement."
                maxWidth="max-w-md"
            >
                <div className="space-y-4">
                    <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1.5">Verification status</label>
                        <div className="grid grid-cols-3 gap-2">
                            {[
                                { value: 'pending', label: 'Pending' },
                                { value: 'verified', label: 'Verified' },
                                { value: 'invalid', label: 'Invalid' },
                            ].map((option) => (
                                <button
                                    key={option.value}
                                    type="button"
                                    onClick={() => setStatus(option.value)}
                                    aria-pressed={status === option.value}
                                    className={`rounded-xl border px-2 py-2 text-xs font-bold transition-colors ${
                                        status === option.value
                                            ? 'border-[#0E254B] bg-[#0E254B] text-white'
                                            : 'border-slate-200 text-slate-600 hover:border-[#0E254B]/40 hover:text-[#0E254B]'
                                    }`}
                                >
                                    {option.label}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Remarks</label>
                        <textarea
                            rows={3}
                            value={remarks}
                            onChange={(e) => setRemarks(e.target.value)}
                            placeholder="Remarks (optional)"
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/25 resize-none"
                        />
                    </div>
                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <button
                            type="button"
                            onClick={() => setVerifyOpen(false)}
                            className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={save}
                            disabled={saving}
                            className="px-5 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#1a3a6b] disabled:opacity-60 transition-colors"
                        >
                            {saving ? 'Saving…' : 'Save Verification'}
                        </button>
                    </div>
                </div>
            </Modal>
        </div>
    );
}

// ── Requirement awaiting a face-to-face submission ───────────────────────────
function MissingDocumentRow({ application, documentType }) {
    const isRenewal = application.application_type === 'renewal';
    const [receiving, setReceiving] = useState(false);

    function receive() {
        setReceiving(true);
        router.post(route('staff.document.receive', application.id), { document_type: documentType }, {
            preserveScroll: true,
            onFinish: () => setReceiving(false),
        });
    }

    if (isCameraRequirement(documentType, isRenewal)) {
        return (
            <div className="py-3.5 border-b border-slate-100 last:border-0 flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-700">{documentLabel(documentType, isRenewal)}</p>
                    <p className="text-xs text-slate-400 mt-0.5">Not submitted — awaiting camera capture in the student portal.</p>
                </div>
                <span className="shrink-0 px-2.5 py-1 rounded-full bg-slate-100 text-slate-500 text-[11px] font-semibold">
                    Awaiting camera capture
                </span>
            </div>
        );
    }

    return (
        <div className="py-3.5 border-b border-slate-100 last:border-0 flex items-start justify-between gap-3">
            <div className="min-w-0">
                <p className="text-sm font-medium text-slate-700">{documentLabel(documentType, isRenewal)}</p>
                <p className="text-xs text-slate-400 mt-0.5">Not on file — waiting for face-to-face submission.</p>
            </div>
            <button
                type="button"
                onClick={receive}
                disabled={receiving}
                className="shrink-0 px-3 py-1.5 rounded-lg border border-[#0E254B]/30 text-[#0E254B] text-xs font-bold hover:bg-[#0E254B]/5 disabled:opacity-60 transition-colors"
            >
                {receiving ? 'Recording…' : 'Mark received (F2F)'}
            </button>
        </div>
    );
}

// ── Full requirements checklist for the application type ─────────────────────
function DocumentChecklist({ application, documents, requiredTypes }) {
    const byType = {};
    documents.forEach((doc) => { byType[doc.document_type] = doc; });

    const extras = documents.filter((doc) => !requiredTypes.includes(doc.document_type));
    const onFile = requiredTypes.filter((type) => {
        const doc = byType[type];
        return doc && (doc.received_at || doc.file_path);
    }).length;

    return (
        <SectionCard
            title="Document Verification"
            action={<span className="text-[11px] font-semibold text-slate-500">{onFile} / {requiredTypes.length} on file</span>}
        >
            <div>
                {requiredTypes.map((type) => {
                    const doc = byType[type];
                    if (!doc) {
                        return <MissingDocumentRow key={type} application={application} documentType={type} />;
                    }
                    return doc.submission_type === 'camera'
                        ? <CameraDocumentRow key={type} application={application} doc={doc} />
                        : <DocumentRow key={type} application={application} doc={doc} />;
                })}
            </div>
            {extras.length > 0 && (
                <div className="mt-4 pt-4 border-t border-slate-100">
                    <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-1">Additional documents</p>
                    {extras.map((doc) => (
                        doc.submission_type === 'camera'
                            ? <CameraDocumentRow key={doc.id} application={application} doc={doc} />
                            : <DocumentRow key={doc.id} application={application} doc={doc} />
                    ))}
                </div>
            )}
        </SectionCard>
    );
}

// ── Evaluation card ──────────────────────────────────────────────────────────
function EvaluationCard({ application }) {
    const [open, setOpen] = useState(false);
    const { data, setData, post, processing, errors } = useForm({
        eligibility: application.eligibility ?? 'pending',
        evaluation_remarks: application.evaluation_remarks ?? '',
        recommended_for_approval: !!application.recommended_for_approval,
        forward_to_head: false,
    });

    function submit(e) {
        e.preventDefault();
        post(route('staff.application.evaluate', application.id), {
            preserveScroll: true,
            onSuccess: () => setOpen(false),
        });
    }

    function forward() {
        router.post(route('staff.application.forward', application.id), {}, { preserveScroll: true });
    }

    const eligibilityLabel = {
        pending: 'Pending evaluation',
        eligible: 'Eligible',
        ineligible: 'Ineligible',
    }[application.eligibility ?? 'pending'];

    return (
        <>
            <SectionCard
                title="Application Evaluation"
                action={(
                    <button
                        type="button"
                        onClick={() => setOpen(true)}
                        className="px-3 py-1.5 rounded-lg bg-[#0E254B] text-white text-xs font-bold hover:bg-[#1a3a6b] transition-colors"
                    >
                        Open Evaluation
                    </button>
                )}
            >
                <div className="space-y-2 text-xs">
                    <p className="text-slate-600">
                        Eligibility: <span className="font-semibold text-slate-800">{eligibilityLabel}</span>
                    </p>
                    {application.evaluation_remarks ? (
                        <p className="text-slate-500 leading-relaxed whitespace-pre-line">{application.evaluation_remarks}</p>
                    ) : (
                        <p className="text-slate-400">No evaluation remarks yet.</p>
                    )}
                    {application.evaluated_at && (
                        <p className="text-slate-500">
                            Evaluated {formatDate(application.evaluated_at)}
                            {application.evaluator?.name ? ` by ${application.evaluator.name}` : ''}
                        </p>
                    )}
                    {application.recommended_for_approval && (
                        <p className="font-semibold text-emerald-700">Recommended for approval</p>
                    )}
                    {application.forwarded_to_head ? (
                        <p className="font-semibold text-blue-700">Forwarded to the NEAP Head · {formatDate(application.forwarded_at)}</p>
                    ) : application.recommended_for_approval ? (
                        <button
                            type="button"
                            onClick={forward}
                            className="w-full py-2 rounded-lg border border-[#0E254B]/30 text-[#0E254B] text-xs font-bold hover:bg-[#0E254B]/5 transition-colors"
                        >
                            Forward to NEAP Head
                        </button>
                    ) : null}
                </div>
            </SectionCard>

            <Modal
                open={open}
                onClose={() => setOpen(false)}
                eyebrow={application.reference_no}
                title="Application Evaluation"
                subtitle="Assess eligibility and recommend the application for approval."
                maxWidth="max-w-lg"
            >
                <form onSubmit={submit} className="space-y-4">
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1.5">Eligibility</label>
                        <select
                            value={data.eligibility}
                            onChange={(e) => setData('eligibility', e.target.value)}
                            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                        >
                            <option value="pending">Pending evaluation</option>
                            <option value="eligible">Eligible</option>
                            <option value="ineligible">Ineligible</option>
                        </select>
                        {errors.eligibility && <p className="mt-1 text-xs text-red-600">{errors.eligibility}</p>}
                    </div>

                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1.5">Evaluation remarks</label>
                        <textarea
                            value={data.evaluation_remarks}
                            onChange={(e) => setData('evaluation_remarks', e.target.value)}
                            rows={4}
                            placeholder="Assessment of eligibility, requirements and supporting documents…"
                            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 resize-none"
                        />
                    </div>

                    <label className="flex items-start gap-2 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={data.recommended_for_approval}
                            onChange={(e) => setData('recommended_for_approval', e.target.checked)}
                            className="w-4 h-4 mt-0.5 rounded accent-[#0E254B]"
                        />
                        <span className="text-xs text-slate-600">
                            Recommend this application for approval by the NEAP Head.
                        </span>
                    </label>

                    <label className="flex items-start gap-2 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={data.forward_to_head}
                            onChange={(e) => setData('forward_to_head', e.target.checked)}
                            className="w-4 h-4 mt-0.5 rounded accent-[#0E254B]"
                        />
                        <span className="text-xs text-slate-600">
                            Forward to the NEAP Head for final approval upon saving.
                        </span>
                    </label>

                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <button
                            type="button"
                            onClick={() => setOpen(false)}
                            className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={processing}
                            className="px-5 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#1a3a6b] disabled:opacity-60 transition-colors"
                        >
                            {processing ? 'Saving…' : 'Save Evaluation'}
                        </button>
                    </div>
                </form>
            </Modal>
        </>
    );
}

// ── Request a document ───────────────────────────────────────────────────────
function RequestDocumentCard({ application, requiredTypes }) {
    const isRenewal = application.application_type === 'renewal';
    const options = requiredTypes.length ? requiredTypes : DOCUMENTS.map((doc) => doc.key);
    const [open, setOpen] = useState(false);
    const { data, setData, post, processing, errors, reset } = useForm({
        document_type: options[0],
        message: '',
    });

    function submit(e) {
        e.preventDefault();
        post(route('staff.document.request', application.id), {
            preserveScroll: true,
            onSuccess: () => {
                reset('message');
                setOpen(false);
            },
        });
    }

    return (
        <>
            <SectionCard
                title="Request Missing / Corrected Document"
                action={(
                    <button
                        type="button"
                        onClick={() => setOpen(true)}
                        className="px-3 py-1.5 rounded-lg border border-[#0E254B]/30 text-[#0E254B] text-xs font-bold hover:bg-[#0E254B]/5 transition-colors"
                    >
                        New Request
                    </button>
                )}
            >
                <p className="text-xs text-slate-500 leading-relaxed">
                    Ask the applicant to submit or correct a requirement at the NEAP office. Open requests appear in the student portal.
                </p>
            </SectionCard>

            <Modal
                open={open}
                onClose={() => setOpen(false)}
                eyebrow={application.reference_no}
                title="Request a document"
                subtitle="The applicant sees this request in their requirements page."
            >
                <form onSubmit={submit} className="space-y-4">
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1.5">Document</label>
                        <select
                            value={data.document_type}
                            onChange={(e) => setData('document_type', e.target.value)}
                            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                        >
                            {options.map((type) => (
                                <option key={type} value={type}>{documentLabel(type, isRenewal)}</option>
                            ))}
                        </select>
                        {errors.document_type && <p className="text-xs text-red-600 mt-1">{errors.document_type}</p>}
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1.5">Message</label>
                        <textarea
                            value={data.message}
                            onChange={(e) => setData('message', e.target.value)}
                            rows={3}
                            placeholder="Explain what the applicant needs to submit or correct…"
                            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 resize-none"
                        />
                    </div>
                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <button
                            type="button"
                            onClick={() => setOpen(false)}
                            className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={processing}
                            className="px-5 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#1a3a6b] disabled:opacity-60 transition-colors"
                        >
                            {processing ? 'Sending…' : 'Send Document Request'}
                        </button>
                    </div>
                </form>
            </Modal>
        </>
    );
}

// ── Status update form ───────────────────────────────────────────────────────
function StatusUpdateCard({ application }) {
    const [open, setOpen] = useState(false);
    const { data, setData, patch, processing, errors } = useForm({
        status: application.status ?? 'submitted',
        remarks: application.remarks ?? '',
    });

    function submit(e) {
        e.preventDefault();
        patch(route('staff.application.status', application.id), {
            preserveScroll: true,
            onSuccess: () => setOpen(false),
        });
    }

    return (
        <>
            <SectionCard
                title="Update Status"
                action={(
                    <button
                        type="button"
                        onClick={() => setOpen(true)}
                        className="px-3 py-1.5 rounded-lg bg-[#0E254B] text-white text-xs font-bold hover:bg-[#1a3a6b] transition-colors"
                    >
                        Change Status
                    </button>
                )}
            >
                <div className="space-y-2 text-xs">
                    <StatusBadge status={application.status} />
                    <p className="text-slate-500 leading-relaxed">
                        {application.remarks || 'No status remarks on record.'}
                    </p>
                </div>
            </SectionCard>

            <Modal
                open={open}
                onClose={() => setOpen(false)}
                eyebrow={application.reference_no}
                title="Update application status"
                subtitle="Change the status and add remarks visible to the applicant."
            >
                <form onSubmit={submit} className="space-y-4">
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1.5">Status</label>
                        <select
                            value={data.status}
                            onChange={(e) => setData('status', e.target.value)}
                            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                        >
                            <option value="submitted">Submitted</option>
                            <option value="under_review">Under Review</option>
                            <option value="approved">Approved</option>
                            <option value="rejected">Rejected</option>
                            <option value="incomplete">Incomplete</option>
                        </select>
                        {errors.status && <p className="text-xs text-red-600 mt-1">{errors.status}</p>}
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1.5">Remarks</label>
                        <textarea
                            value={data.remarks}
                            onChange={(e) => setData('remarks', e.target.value)}
                            rows={3}
                            placeholder="Remarks or notes…"
                            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 resize-none"
                        />
                    </div>
                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <button
                            type="button"
                            onClick={() => setOpen(false)}
                            className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={processing}
                            className="px-5 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#1a3a6b] disabled:opacity-60 transition-colors"
                        >
                            {processing ? 'Updating…' : 'Update Status'}
                        </button>
                    </div>
                </form>
            </Modal>
        </>
    );
}

// ── Main page ────────────────────────────────────────────────────────────────
export default function ApplicationDetail({ application, profile, education, family, guardian, documents = [], requests = [], required_document_types = [] }) {
    const [accepting, setAccepting] = useState(false);

    const requiredTypes = required_document_types.length
        ? required_document_types
        : (application.application_type === 'renewal'
            ? RENEWAL_DOCUMENTS.map((doc) => doc.key)
            : DOCUMENTS.map((doc) => doc.key));

    const name = profile
        ? `${profile.last_name}, ${profile.given_name}${profile.middle_name ? ' ' + profile.middle_name : ''}`
        : (application.user?.name ?? '—');
    const barangay = profile?.barangay ?? '—';

    function accept() {
        setAccepting(true);
        router.patch(route('staff.application.accept', application.id), {}, {
            onFinish: () => setAccepting(false),
        });
    }

    const openRequests = requests.filter((request) => request.status === 'requested');
    const months = family?.household_annual_income
        ? `₱${Number(family.household_annual_income).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`
        : null;

    return (
        <>
            <Head title={`Application ${application.reference_no} – E-NEAP`} />
            <StaffLayout
                title="Application Detail"
                subtitle={`${application.reference_no} · ${application.application_type === 'renewal' ? 'Semester Renewal' : 'New Application'}`}
                active="applications"
                headerExtra={
                    <Link href={route('staff.applications')} className="text-sm font-medium text-slate-500 hover:text-[#0E254B] transition-colors">
                        ← Back to Applications
                    </Link>
                }
            >
                {/* Summary */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h2 className="text-lg font-extrabold text-[#0E254B]">{name}</h2>
                        <p className="text-xs text-slate-500 mt-1 font-mono">{application.reference_no}</p>
                        <p className="text-sm text-slate-600 mt-0.5">Barangay {barangay} · {application.user?.email}</p>
                        <p className="text-xs text-slate-400 mt-1">
                            Student ID / LRN:{' '}
                            {application.user?.student_id_no ? (
                                <span className="font-mono font-semibold text-slate-600">{application.user.student_id_no}</span>
                            ) : (
                                <span className="font-semibold text-amber-600">Not provided</span>
                            )}
                        </p>
                    </div>
                    <div className="flex flex-col sm:items-end gap-2">
                        <StatusBadge status={application.status} />
                        {application.forwarded_to_head && (
                            <span className="inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-700">
                                Forwarded to NEAP Head
                            </span>
                        )}
                        <span className="text-xs text-slate-400">
                            Submitted: {application.submitted_at ? formatDate(application.submitted_at) : 'Not yet submitted'}
                        </span>
                        {application.status === 'submitted' && (
                            <button
                                type="button"
                                onClick={accept}
                                disabled={accepting}
                                className="mt-1 px-4 py-2 rounded-lg bg-[#C92A2A] text-white text-xs font-bold hover:bg-[#AD2121] disabled:opacity-60 transition-colors"
                            >
                                {accepting ? 'Accepting…' : 'Accept for Evaluation'}
                            </button>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                    {/* LEFT — applicant data */}
                    <div className="xl:col-span-2 space-y-5">
                        {profile && (
                            <SectionCard title="Personal Information">
                                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                                    <InfoRow label="Last Name" value={profile.last_name} />
                                    <InfoRow label="Given Name" value={profile.given_name} />
                                    <InfoRow label="Middle Name" value={profile.middle_name} />
                                    <InfoRow label="Birthday" value={formatDate(profile.birthday)} />
                                    <InfoRow label="Age" value={profile.age} />
                                    <InfoRow label="Civil Status" value={profile.civil_status} />
                                    <InfoRow label="Place of Birth" value={profile.place_of_birth} />
                                    <InfoRow label="Height / Weight" value={`${String(profile.height ?? '').replace(/\.0+$/, '') || '—'} cm / ${String(profile.weight ?? '').replace(/\.0+$/, '') || '—'} kg`} />
                                    <InfoRow label="Contact No." value={profile.contact_no} />
                                    <InfoRow label="Email" value={profile.email_address} />
                                    <InfoRow label="Special Skills" value={profile.special_skills} />
                                    <div className="col-span-full">
                                        <InfoRow label="Address" value={[profile.house_no, profile.street_sitio, profile.barangay, profile.municipality, profile.province].filter(Boolean).join(', ')} />
                                    </div>
                                </dl>
                            </SectionCard>
                        )}

                        {education && (
                            <SectionCard title="Educational Background">
                                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                                    <InfoRow label="School Name" value={education.school_name} />
                                    <InfoRow label="Year Level" value={education.year_level} />
                                    <InfoRow label="School Type" value={education.school_type} />
                                    <InfoRow label="Course / Major" value={education.course_major} />
                                    <InfoRow label="Academic Standing" value={education.academic_standing} />
                                </dl>
                            </SectionCard>
                        )}

                        {family && (
                            <SectionCard title="Family Background">
                                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                                    <InfoRow label="Father's Name" value={family.father_name} />
                                    <InfoRow label="Father's Occupation" value={family.father_occupation} />
                                    <InfoRow label="Mother's Name" value={family.mother_name} />
                                    <InfoRow label="Mother's Occupation" value={family.mother_occupation} />
                                    <InfoRow label="Contact Numbers" value={family.contact_numbers} />
                                    <InfoRow label="Household Annual Income" value={months} />
                                    <div className="col-span-full">
                                        <InfoRow label="Address" value={family.address} />
                                    </div>
                                </dl>
                                {Array.isArray(family.siblings) && family.siblings.some((sibling) => sibling?.name) && (
                                    <div className="mt-5 overflow-x-auto">
                                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Siblings</p>
                                        <table className="data-table w-full text-sm">
                                            <thead>
                                                <tr className="bg-slate-50 text-xs text-slate-500">
                                                    <th className="px-3 py-2 text-left font-semibold">Name</th>
                                                    <th className="px-3 py-2 text-left font-semibold">Age</th>
                                                    <th className="px-3 py-2 text-left font-semibold">Grade &amp; School</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                                {family.siblings.filter((sibling) => sibling?.name).map((sibling, index) => (
                                                    <tr key={index}>
                                                        <td className="px-3 py-2 text-slate-700" data-label="Name">{sibling.name}</td>
                                                        <td className="px-3 py-2 text-slate-600" data-label="Age">{sibling.age ?? '—'}</td>
                                                        <td className="px-3 py-2 text-slate-600" data-label="Grade & School">{sibling.grade_school ?? sibling.occupation ?? '—'}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </SectionCard>
                        )}

                        {guardian && (
                            <SectionCard title="Parent's / Guardian's Information">
                                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                                    <InfoRow label="Name" value={guardian.name} />
                                    <InfoRow label="Relationship" value={guardian.relationship} />
                                    <InfoRow label="Occupation" value={guardian.occupation} />
                                    <InfoRow label="Signature" value={guardian.signature} />
                                    <InfoRow label="Contact No." value={guardian.contact_no} />
                                    <div className="col-span-full">
                                        <InfoRow label="Address" value={guardian.address} />
                                    </div>
                                </dl>
                            </SectionCard>
                        )}

                        {(application.service_obligation_willing !== null || application.service_obligation_choice) && (
                            <SectionCard title="Service Obligation">
                                <p className="text-sm text-slate-600">
                                    Willing to serve: <span className="font-semibold">{application.service_obligation_willing ? 'Yes' : 'No'}</span>
                                    {application.service_obligation_choice && ` — ${application.service_obligation_choice.replace(/_/g, ' ')}`}
                                </p>
                            </SectionCard>
                        )}

                        <SectionCard title="Applicant's Declaration">
                            {application.declaration_accepted ? (
                                <dl className="grid grid-cols-2 gap-4">
                                    <InfoRow label="Signed by" value={application.declaration_name} />
                                    <InfoRow label="Date Signed" value={formatDate(application.declaration_signed_at)} />
                                </dl>
                            ) : (
                                <p className="text-sm text-slate-400">Not yet signed by the applicant.</p>
                            )}
                        </SectionCard>
                    </div>

                    {/* RIGHT — verification, evaluation and status */}
                    <div className="space-y-5">
                        {application.status === 'submitted' && (
                            <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4">
                                <p className="text-sm font-bold text-blue-900">Awaiting acceptance</p>
                                <p className="text-xs text-blue-800/75 mt-0.5">Accept this application to begin requirements verification and eligibility evaluation.</p>
                            </div>
                        )}

                        <DocumentChecklist application={application} documents={documents} requiredTypes={requiredTypes} />

                        <EvaluationCard application={application} />

                        <RequestDocumentCard application={application} requiredTypes={requiredTypes} />

                        {requests.length > 0 && (
                            <SectionCard title={`Document Requests${openRequests.length ? ` (${openRequests.length} open)` : ''}`}>
                                <div className="space-y-3">
                                    {requests.map((request) => (
                                        <div key={request.id} className="rounded-lg border border-slate-200 p-3">
                                            <div className="flex items-start justify-between gap-2">
                                                <p className="text-xs font-bold text-slate-700">{documentLabel(request.document_type, application.application_type === 'renewal')}</p>
                                                <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${
                                                    request.status === 'requested'
                                                        ? 'bg-amber-100 text-amber-700'
                                                        : 'bg-green-100 text-green-700'
                                                }`}>
                                                    {request.status}
                                                </span>
                                            </div>
                                            {request.message && <p className="text-xs text-slate-500 mt-1 leading-relaxed">{request.message}</p>}
                                            <p className="text-[11px] text-slate-400 mt-1.5">
                                                Requested {formatDate(request.created_at)}
                                                {request.requester?.name ? ` by ${request.requester.name}` : ''}
                                            </p>
                                            {request.status === 'requested' && (
                                                <button
                                                    type="button"
                                                    onClick={() => router.patch(route('staff.document.request.resolve', request.id), {}, { preserveScroll: true })}
                                                    className="mt-2 text-[11px] font-bold text-[#0E254B] hover:underline"
                                                >
                                                    Mark resolved
                                                </button>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </SectionCard>
                        )}

                        <StatusUpdateCard application={application} />
                    </div>
                </div>
            </StaffLayout>
        </>
    );
}
