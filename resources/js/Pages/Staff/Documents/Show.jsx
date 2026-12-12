import { useState } from 'react';
import { Head, Link, useForm } from '@inertiajs/react';
import StaffLayout from '@/Layouts/StaffLayout';

const STATUS_STYLES = {
    submitted:          'bg-amber-50 text-amber-700 ring-amber-100',
    under_verification: 'bg-amber-50 text-amber-700 ring-amber-100',
    verified:           'bg-emerald-50 text-emerald-700 ring-emerald-100',
    for_correction:     'bg-orange-50 text-orange-700 ring-orange-100',
    rejected:           'bg-red-50 text-red-700 ring-red-100',
};

const SECURITY_STYLES = {
    secure_capture:                  'bg-emerald-50 text-emerald-700 ring-emerald-100',
    review_required:                 'bg-amber-50 text-amber-700 ring-amber-100',
    suspicious:                      'bg-red-50 text-red-700 ring-red-100',
    camera_verification_unavailable: 'bg-slate-100 text-slate-500 ring-slate-200',
};

const AUTHENTICITY_STYLES = {
    no_significant_indicators: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
    review_required:           'bg-amber-50 text-amber-700 ring-amber-100',
    possible_manipulation:     'bg-red-50 text-red-700 ring-red-100',
    assessment_unavailable:    'bg-slate-100 text-slate-500 ring-slate-200',
};

const VERSION_STATUS_STYLES = {
    submitted:     'bg-amber-50 text-amber-700',
    superseded:    'bg-slate-100 text-slate-500',
    verified:      'bg-emerald-50 text-emerald-700',
    for_correction:'bg-orange-50 text-orange-700',
    rejected:      'bg-red-50 text-red-700',
};

function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? value
        : date.toLocaleString('en-PH', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function formatBytes(bytes) {
    if (!bytes) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function Pill({ label, cls }) {
    return (
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold ring-1 ${cls}`}>
            <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
            {label}
        </span>
    );
}

function Section({ title, subtitle, children }) {
    return (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
                <h2 className="text-sm font-extrabold text-[#0E254B]">{title}</h2>
                {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
            </div>
            <div className="p-4 sm:p-5">{children}</div>
        </section>
    );
}

function MetaRow({ label, value, mono = false }) {
    return (
        <div className="flex flex-col sm:flex-row sm:items-start gap-0.5 sm:gap-3 py-1.5">
            <span className="w-40 shrink-0 text-[11px] font-bold uppercase tracking-wider text-slate-400 pt-0.5">{label}</span>
            <span className={`min-w-0 text-[13px] text-slate-700 break-words ${mono ? 'font-mono text-[12px]' : ''}`}>{value}</span>
        </div>
    );
}

const INDICATOR_LABELS = {
    low_brightness: 'Low brightness',
    overexposed: 'Overexposed / glare',
    low_contrast: 'Low contrast',
    possible_blur: 'Possible blur',
    duplicate_hash_match: 'Duplicate hash match',
    capture_session_too_old: 'Capture session exceeded the time limit',
    capture_device_info_missing: 'Device information missing',
};

const DECISION_OPTIONS = [
    { value: 'recapture', label: 'Request recapture', hint: 'Ask the student to capture the same document again.' },
    { value: 'new_document', label: 'Request a different document', hint: 'The submitted file is not the required document.' },
    { value: 'investigation', label: 'Flag for investigation', hint: 'Keep under verification while the case is reviewed.' },
    { value: 'reject', label: 'Reject document', hint: 'Reject this submission. The student must contact NEAP.' },
];

export default function DocumentShow({ document, duplicates = [], labels = {} }) {
    const [copied, setCopied] = useState(false);

    const verifyForm = useForm({ remarks: '' });
    const decisionForm = useForm({ decision: '', remarks: '' });

    const securityLabels = labels.security ?? {};
    const authenticityLabels = labels.authenticity ?? {};
    const verificationLabels = labels.verification ?? {};
    const qualityLabels = labels.quality ?? {};
    const duplicateLabels = labels.duplicate ?? {};

    const actionRequired = document.status === 'submitted' || document.status === 'under_verification';
    const assessment = document.assessment;
    const clientMetrics = document.capture_session?.integrity_check_results?.client_metrics;
    const device = document.capture_session?.device_information ?? {};

    function copyHash() {
        if (!document.sha256_hash) return;
        navigator.clipboard?.writeText(document.sha256_hash).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
        }).catch(() => {});
    }

    function submitVerify(e) {
        e.preventDefault();
        verifyForm.post(route('staff.documents.verify', document.id), { preserveScroll: true });
    }

    function submitDecision(e) {
        e.preventDefault();
        decisionForm.post(route('staff.documents.decision', document.id), { preserveScroll: true });
    }

    return (
        <>
            <Head title={`${document.document_label} – Document Review`} />
            <StaffLayout
                title="Document Review"
                subtitle="Verify the actual submitted file. Camera security, authenticity and staff verification are separate results."
                active="documents"
            >
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <Link href={route('staff.documents.index')} className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-[#0E254B]">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" />
                        </svg>
                        Back to document queue
                    </Link>
                    <span className="text-[11px] font-mono text-slate-400">DOC-{String(document.id).padStart(4, '0')}</span>
                </div>

                {/* Header summary */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0">
                            <h1 className="text-lg font-extrabold text-[#0E254B] leading-snug">{document.document_label}</h1>
                            <p className="text-sm text-slate-600 mt-0.5">{document.student?.name ?? 'Student'}</p>
                            <p className="text-xs text-slate-400 mt-0.5">
                                {[document.student?.student_id_no, document.student?.email].filter(Boolean).join(' · ')}
                            </p>
                            <p className="text-xs text-slate-400 mt-0.5">
                                {document.application?.reference_no ?? 'No reference'} · version {document.version} · submitted {formatDate(document.submitted_at)}
                            </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            <Pill label={securityLabels[document.camera_security_status] ?? 'CAMERA STATUS UNKNOWN'} cls={SECURITY_STYLES[document.camera_security_status] ?? 'bg-slate-100 text-slate-500 ring-slate-200'} />
                            <Pill label={authenticityLabels[document.authenticity_assessment] ?? 'ASSESSMENT UNAVAILABLE'} cls={AUTHENTICITY_STYLES[document.authenticity_assessment] ?? 'bg-slate-100 text-slate-500 ring-slate-200'} />
                            <Pill label={verificationLabels[document.status] ?? document.status} cls={STATUS_STYLES[document.status] ?? 'bg-slate-100 text-slate-500 ring-slate-200'} />
                        </div>
                    </div>

                    {document.remarks && (
                        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] text-amber-800 leading-relaxed">
                            <span className="font-bold">Latest remarks:</span> {document.remarks}
                        </div>
                    )}
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
                    <div className="xl:col-span-2 space-y-5">
                        <Section title="Submitted document" subtitle="Served privately through an authorized route. Do not download or share outside NEAP.">
                            {document.file_url ? (
                                <div className="space-y-3">
                                    <a href={document.file_url} target="_blank" rel="noreferrer" className="block rounded-xl bg-slate-100 p-2">
                                        <img src={document.file_url} alt={document.document_label} className="mx-auto max-h-[520px] w-auto max-w-full object-contain rounded-lg" />
                                    </a>
                                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                                        <span>Version {document.version}</span>
                                        <span>{document.file_type}</span>
                                        <span>{formatBytes(document.file_size)}</span>
                                        <a href={document.file_url} target="_blank" rel="noreferrer" className="font-bold text-[#0E254B] hover:underline">
                                            Open full size
                                        </a>
                                    </div>
                                </div>
                            ) : (
                                <p className="text-sm text-slate-400">No file is stored for this document.</p>
                            )}
                        </Section>

                        <Section title="Recorded checks" subtitle="Only what the server could actually verify is shown. No confidence scores are invented.">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="rounded-xl border border-slate-200 px-3.5 py-3">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Camera security</p>
                                    <div className="mt-1.5">
                                        <Pill label={securityLabels[document.camera_security_status] ?? 'UNKNOWN'} cls={SECURITY_STYLES[document.camera_security_status] ?? 'bg-slate-100 text-slate-500 ring-slate-200'} />
                                    </div>
                                </div>
                                <div className="rounded-xl border border-slate-200 px-3.5 py-3">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Document authenticity</p>
                                    <div className="mt-1.5">
                                        <Pill label={authenticityLabels[document.authenticity_assessment] ?? 'ASSESSMENT UNAVAILABLE'} cls={AUTHENTICITY_STYLES[document.authenticity_assessment] ?? 'bg-slate-100 text-slate-500 ring-slate-200'} />
                                    </div>
                                    <p className="text-[11px] text-slate-400 mt-2">No AI manipulation provider is configured in this deployment.</p>
                                </div>
                                <div className="rounded-xl border border-slate-200 px-3.5 py-3">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Image quality</p>
                                    <p className="text-sm font-semibold text-slate-700 mt-1">{qualityLabels[document.image_quality_status] ?? document.image_quality_status}</p>
                                    {clientMetrics?.status && (
                                        <p className="text-[11px] text-slate-400 mt-1">Device-side check: {clientMetrics.status === 'passed' ? 'passed' : 'needs attention'}</p>
                                    )}
                                </div>
                                <div className="rounded-xl border border-slate-200 px-3.5 py-3">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Duplicate hash check</p>
                                    <p className="text-sm font-semibold text-slate-700 mt-1">{duplicateLabels[document.duplicate_status] ?? document.duplicate_status}</p>
                                    <p className="text-[11px] text-slate-400 mt-1">SHA-256 compared across all student accounts</p>
                                </div>
                            </div>

                            {assessment && (
                                <div className="mt-4 space-y-2">
                                    <MetaRow label="Assessment method" value={assessment.assessment_method} mono />
                                    <MetaRow label="Assessed at" value={formatDate(assessment.assessment_date)} />
                                    <MetaRow label="OCR" value={assessment.ocr_status === 'unavailable' ? 'Unavailable — no OCR provider configured' : assessment.ocr_status} />
                                    <MetaRow label="Confidence score" value={assessment.confidence_score === null ? 'Not reported (no provider)' : assessment.confidence_score} />
                                </div>
                            )}

                            {assessment?.detected_indicators?.length > 0 && (
                                <div className="mt-4 rounded-xl bg-amber-50 border border-amber-100 px-3.5 py-3">
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Detected indicators</p>
                                    <ul className="mt-1.5 space-y-1 text-[12px] text-amber-800">
                                        {assessment.detected_indicators.map((key) => (
                                            <li key={key}>• {INDICATOR_LABELS[key] ?? key}</li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                        </Section>

                        <Section title="File fingerprint" subtitle="Calculated by the server after receiving the file. This is not the filename.">
                            <div className="rounded-xl bg-slate-900 px-3.5 py-3 flex items-start justify-between gap-3">
                                <code className="text-[11px] leading-relaxed text-emerald-300 break-all">{document.sha256_hash ?? 'No hash recorded'}</code>
                                {document.sha256_hash && (
                                    <button
                                        type="button"
                                        onClick={copyHash}
                                        className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-white/20 transition-colors"
                                    >
                                        {copied ? 'Copied' : 'Copy'}
                                    </button>
                                )}
                            </div>
                            <div className="mt-3 space-y-1">
                                <MetaRow label="Original filename" value={document.versions?.[0]?.original_filename ?? '—'} mono />
                                <MetaRow label="File type" value={document.file_type ?? '—'} />
                                <MetaRow label="File size" value={formatBytes(document.file_size)} />
                            </div>
                        </Section>

                        <Section title="Capture session" subtitle="Recorded when the student opened the live camera.">
                            {document.capture_session ? (
                                <div className="space-y-1">
                                    <MetaRow label="Session started" value={formatDate(document.capture_session.started_at)} />
                                    <MetaRow label="Submitted" value={formatDate(document.capture_session.submitted_at)} />
                                    <MetaRow label="IP address" value={document.capture_session.ip_address ?? '—'} mono />
                                    <MetaRow label="Session token" value={document.capture_session.token} mono />
                                    <MetaRow label="Device" value={[device.platform, device.user_agent].filter(Boolean).join(' · ') || 'Not recorded'} />
                                    <MetaRow label="Screen" value={device.screen ?? '—'} />

                                    {clientMetrics && (
                                        <div className="pt-2">
                                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">Device-side quality metrics</p>
                                            <div className="flex flex-wrap gap-2 text-[11px] text-slate-600">
                                                <span className="rounded-lg bg-slate-100 px-2 py-1">Brightness {clientMetrics.brightness ?? '—'}</span>
                                                <span className="rounded-lg bg-slate-100 px-2 py-1">Contrast {clientMetrics.contrast ?? '—'}</span>
                                                <span className="rounded-lg bg-slate-100 px-2 py-1">Sharpness {clientMetrics.sharpness ?? '—'}</span>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <p className="text-sm text-slate-400">No capture session is linked to this document.</p>
                            )}
                        </Section>

                        <Section title="Version history" subtitle="Previous captures are preserved when a student resubmits.">
                            {document.versions?.length ? (
                                <div className="space-y-2">
                                    {document.versions.map((version) => (
                                        <div key={version.id} className="rounded-xl border border-slate-200 px-3.5 py-3 flex flex-wrap items-center justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="text-sm font-semibold text-slate-700">Version {version.version_number}</p>
                                                <p className="text-[11px] text-slate-400 font-mono break-all">{version.sha256_hash}</p>
                                                <p className="text-[11px] text-slate-400">Uploaded {formatDate(version.uploaded_at)}</p>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold ${VERSION_STATUS_STYLES[version.status] ?? 'bg-slate-100 text-slate-500'}`}>
                                                    {version.status.replace('_', ' ')}
                                                </span>
                                                <a href={version.file_url} target="_blank" rel="noreferrer" className="text-[11px] font-bold text-[#0E254B] hover:underline">
                                                    View
                                                </a>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <p className="text-sm text-slate-400">No versions recorded.</p>
                            )}
                        </Section>

                        <Section title="Duplicate matches" subtitle="Identical SHA-256 hashes found on other student accounts.">
                            {duplicates.length === 0 ? (
                                <p className="text-sm text-slate-400">No identical file was found on another student account.</p>
                            ) : (
                                <div className="space-y-2">
                                    {duplicates.map((match, index) => (
                                        <div key={`${match.document_id}-${index}`} className="rounded-xl border border-red-200 bg-red-50/60 px-3.5 py-3">
                                            <p className="text-sm font-semibold text-red-800">{match.student_name ?? 'Another student'}</p>
                                            <p className="text-[11px] text-red-700/80">
                                                {match.reference_no ?? 'No reference'} · {match.document_type} · version {match.version}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </Section>

                        <Section title="Verification history" subtitle="Every staff decision is kept for audit.">
                            {document.verifications?.length ? (
                                <div className="space-y-2">
                                    {document.verifications.map((entry, index) => (
                                        <div key={index} className="rounded-xl border border-slate-200 px-3.5 py-3">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                                    {entry.status.replace('_', ' ')}
                                                </span>
                                                <span className="text-[11px] text-slate-400">{formatDate(entry.date)}</span>
                                            </div>
                                            {entry.remarks && <p className="text-[12px] text-slate-600 mt-1 leading-relaxed">{entry.remarks}</p>}
                                            <p className="text-[11px] text-slate-400 mt-1">By {entry.verifier ?? 'NEAP Staff'}</p>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <p className="text-sm text-slate-400">No staff verification recorded yet.</p>
                            )}
                        </Section>
                    </div>

                    {/* Actions */}
                    <div className="space-y-5 xl:sticky xl:top-24">
                        <Section title="Staff verification" subtitle="Confirm only after checking the actual file.">
                            {actionRequired ? (
                                <form onSubmit={submitVerify} className="space-y-3">
                                    <label className="block">
                                        <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Verification remarks (optional)</span>
                                        <textarea
                                            rows={3}
                                            value={verifyForm.data.remarks}
                                            onChange={(e) => verifyForm.setData('remarks', e.target.value)}
                                            placeholder="e.g. Text and seal are clear; matches the student's details."
                                            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                                        />
                                    </label>
                                    {verifyForm.errors.remarks && <p className="text-xs text-red-500">{verifyForm.errors.remarks}</p>}
                                    <button
                                        type="submit"
                                        disabled={verifyForm.processing}
                                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-60 transition-colors"
                                    >
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                        </svg>
                                        Mark as verified
                                    </button>
                                </form>
                            ) : (
                                <div className="space-y-2 text-[12px] text-slate-500">
                                    <Pill label={verificationLabels[document.status] ?? document.status} cls={STATUS_STYLES[document.status] ?? 'bg-slate-100 text-slate-500 ring-slate-200'} />
                                    <p>Verified {formatDate(document.verified_at)}.</p>
                                </div>
                            )}
                        </Section>

                        <Section title="Correction or rejection" subtitle="Remarks are required. Previous versions remain on record.">
                            <form onSubmit={submitDecision} className="space-y-3">
                                <div className="space-y-2">
                                    {DECISION_OPTIONS.map((option) => (
                                        <label key={option.value} className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 cursor-pointer transition-colors ${
                                            decisionForm.data.decision === option.value ? 'border-[#0E254B] bg-[#0E254B]/[0.04]' : 'border-slate-200 hover:border-slate-300'
                                        }`}>
                                            <input
                                                type="radio"
                                                name="decision"
                                                value={option.value}
                                                checked={decisionForm.data.decision === option.value}
                                                onChange={(e) => decisionForm.setData('decision', e.target.value)}
                                                className="mt-0.5 accent-[#0E254B]"
                                            />
                                            <span>
                                                <span className="block text-[12px] font-bold text-slate-700">{option.label}</span>
                                                <span className="block text-[11px] text-slate-400 leading-snug">{option.hint}</span>
                                            </span>
                                        </label>
                                    ))}
                                </div>

                                <label className="block">
                                    <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">Remarks for the student (required)</span>
                                    <textarea
                                        rows={4}
                                        value={decisionForm.data.remarks}
                                        onChange={(e) => decisionForm.setData('remarks', e.target.value)}
                                        placeholder="Explain exactly what the student must correct or resubmit."
                                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                                    />
                                </label>
                                {decisionForm.errors.decision && <p className="text-xs text-red-500">{decisionForm.errors.decision}</p>}
                                {decisionForm.errors.remarks && <p className="text-xs text-red-500">{decisionForm.errors.remarks}</p>}

                                <button
                                    type="submit"
                                    disabled={decisionForm.processing || !decisionForm.data.decision || decisionForm.data.remarks.trim().length === 0}
                                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#C92A2A] text-white text-sm font-bold hover:bg-[#a82222] disabled:opacity-50 transition-colors"
                                >
                                    Record decision
                                </button>
                            </form>
                        </Section>

                        <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-[11px] text-slate-500 leading-relaxed">
                            Camera security, document authenticity and staff verification are reported separately. Automated checks never
                            auto-reject a submission — every decision here is made by staff.
                        </div>
                    </div>
                </div>
            </StaffLayout>
        </>
    );
}
