import { useState } from 'react';
import { router } from '@inertiajs/react';
import StudentLayout from '@/Layouts/StudentLayout';
import { RecordCard } from '@/Components/RecordCard';
import CameraCaptureModal from '@/Components/CameraCaptureModal';

const CAMERA_STATUS = {
    secure_capture:                  { label: 'Secure capture',                  cls: 'bg-emerald-50 text-emerald-700 ring-emerald-100' },
    review_required:                 { label: 'Review required',                  cls: 'bg-amber-50 text-amber-700 ring-amber-100' },
    suspicious:                      { label: 'Suspicious capture',               cls: 'bg-red-50 text-red-700 ring-red-100' },
    camera_verification_unavailable: { label: 'Camera verification unavailable',  cls: 'bg-slate-100 text-slate-500 ring-slate-200' },
};

const AUTHENTICITY_STATUS = {
    no_significant_indicators_detected: { label: 'No significant indicators detected', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-100' },
    review_required:                    { label: 'Review required',                     cls: 'bg-amber-50 text-amber-700 ring-amber-100' },
    possible_manipulation_detected:     { label: 'Possible manipulation detected',      cls: 'bg-red-50 text-red-700 ring-red-100' },
    assessment_unavailable:             { label: 'Assessment unavailable',              cls: 'bg-slate-100 text-slate-500 ring-slate-200' },
};

const STAFF_STATUS = {
    submitted:         { label: 'Pending verification', cls: 'bg-amber-50 text-amber-700 ring-amber-100', tone: 'amber' },
    under_verification:{ label: 'Pending verification', cls: 'bg-amber-50 text-amber-700 ring-amber-100', tone: 'amber' },
    verified:          { label: 'Verified by NEAP Staff', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-100', tone: 'green' },
    for_correction:    { label: 'For correction',       cls: 'bg-orange-50 text-orange-700 ring-orange-100', tone: 'orange' },
    rejected:          { label: 'Rejected',             cls: 'bg-red-50 text-red-700 ring-red-100', tone: 'red' },
};

const QUALITY_INDICATORS = {
    low_brightness: 'The capture may be too dark.',
    overexposed: 'The capture may be too bright or glaring.',
    low_contrast: 'The capture may have low contrast.',
    possible_blur: 'The capture may be blurry.',
    duplicate_hash_match: 'The same file was detected on another submission and will be reviewed by staff.',
    capture_session_too_old: 'The capture session took longer than expected.',
    capture_device_info_missing: 'Device information was not recorded for this capture.',
};

function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' });
}

function Chip({ label, cls }) {
    return (
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${cls}`}>
            <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
            {label}
        </span>
    );
}

function StatusGroup({ title, chip }) {
    return (
        <div className="min-w-0">
            <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-400 mb-1">{title}</p>
            {chip}
        </div>
    );
}

function RequirementCard({ requirement, index, onCapture }) {
    const doc = requirement.document;
    const staff = STAFF_STATUS[doc?.status] ?? null;
    const camera = doc?.camera_security_status ? CAMERA_STATUS[doc.camera_security_status] : null;
    const authenticity = doc?.authenticity_assessment ? AUTHENTICITY_STATUS[doc.authenticity_assessment] : null;
    const indicators = (doc?.assessment?.detected_indicators ?? []).filter((key) => QUALITY_INDICATORS[key]);
    const latestVerification = doc?.verifications?.[doc.verifications.length - 1];
    const needsCorrection = doc?.status === 'for_correction' || doc?.status === 'rejected';

    const headline = doc
        ? staff?.label ?? 'Submitted'
        : 'Not captured yet';
    const headlineCls = doc
        ? staff?.cls ?? 'bg-slate-100 text-slate-500 ring-slate-200'
        : 'bg-slate-100 text-slate-500 ring-slate-200';

    return (
        <article className={`rounded-2xl border bg-white shadow-[0_2px_10px_-6px_rgba(15,23,42,0.18)] ${needsCorrection ? 'border-orange-300 ring-1 ring-orange-200/60' : 'border-slate-200/90'}`}>
            <div className="p-4 sm:p-5">
                <div className="flex items-start gap-3">
                    <span className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                        doc?.status === 'verified' ? 'bg-emerald-500 text-white' : doc ? 'bg-[#0E254B] text-white' : 'bg-slate-100 text-slate-500'
                    }`}>
                        {doc?.status === 'verified' ? (
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                            </svg>
                        ) : index + 1}
                    </span>

                    <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                                <h3 className="text-[15px] font-extrabold text-slate-900 leading-snug">{requirement.label}</h3>
                                <p className="text-[12px] text-slate-500 leading-snug mt-0.5">{requirement.description}</p>
                            </div>
                            <Chip label={headline} cls={headlineCls} />
                        </div>

                        {!doc && (
                            <div className="mt-3 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5">
                                <p className="text-[12px] text-slate-500 leading-relaxed">{requirement.instructions}</p>
                            </div>
                        )}

                        {doc && (
                            <>
                                <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                    <StatusGroup title="Camera security" chip={<Chip label={camera?.label ?? '—'} cls={camera?.cls ?? 'bg-slate-100 text-slate-500 ring-slate-200'} />} />
                                    <StatusGroup title="Document authenticity" chip={<Chip label={authenticity?.label ?? 'Assessment unavailable'} cls={authenticity?.cls ?? 'bg-slate-100 text-slate-500 ring-slate-200'} />} />
                                    <StatusGroup title="Staff verification" chip={<Chip label={staff?.label ?? 'Pending verification'} cls={staff?.cls ?? 'bg-amber-50 text-amber-700 ring-amber-100'} />} />
                                </div>

                                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                                    <span>Version {doc.current_version}{doc.version_count > 1 ? ` of ${doc.version_count}` : ''}</span>
                                    <span>Submitted {formatDate(doc.submitted_at)}</span>
                                    {doc.verified_at && <span className="text-emerald-600 font-semibold">Verified {formatDate(doc.verified_at)}</span>}
                                    {doc.locked && <span className="inline-flex items-center gap-1 text-slate-400">Locked after submission</span>}
                                </div>

                                {indicators.length > 0 && (
                                    <div className="mt-2.5 rounded-lg bg-amber-50 border border-amber-100 px-2.5 py-2 text-[11px] text-amber-800 leading-relaxed">
                                        {indicators.map((key) => <p key={key}>• {QUALITY_INDICATORS[key]}</p>)}
                                    </div>
                                )}

                                {latestVerification?.remarks && (
                                    <div className={`mt-2.5 rounded-lg px-2.5 py-2 text-[11px] leading-relaxed ${
                                        needsCorrection ? 'bg-orange-50 border border-orange-100 text-orange-800' : 'bg-slate-50 border border-slate-200 text-slate-600'
                                    }`}>
                                        <span className="font-bold">NEAP Staff remarks:</span> {latestVerification.remarks}
                                    </div>
                                )}

                                {needsCorrection && (
                                    <p className="mt-2.5 text-[12px] text-orange-800 bg-orange-50 border border-orange-100 rounded-lg px-2.5 py-2 leading-relaxed">
                                        <span className="font-bold">Action needed:</span> Capture this document again using the camera. Your previous version stays on record.
                                    </p>
                                )}
                            </>
                        )}

                        <div className="mt-3.5 flex flex-wrap items-center gap-2">
                            {(!doc || requirement.document?.can_submit) && (
                                <button
                                    type="button"
                                    onClick={() => onCapture(requirement)}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0E254B] text-white text-[12px] font-bold hover:bg-[#143D73] transition-colors"
                                >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z" />
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z" />
                                    </svg>
                                    {needsCorrection ? 'Capture new version' : doc ? 'Retake' : 'Capture with camera'}
                                </button>
                            )}

                            {doc?.file_url && (
                                <a
                                    href={doc.file_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 text-slate-600 text-[12px] font-semibold hover:bg-slate-50 transition-colors"
                                >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                                    </svg>
                                    View submitted file
                                </a>
                            )}

                            {doc?.locked && (
                                <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-50 text-slate-400 text-[11px] font-semibold border border-slate-200">
                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                                    </svg>
                                    Awaiting staff verification
                                </span>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </article>
    );
}

export default function Requirements({ application, requirements = [], physical = [], requests = [], progress = { total: 0, submitted: 0, verified: 0 }, auth }) {
    const [captureFor, setCaptureFor] = useState(null);
    const isRenewal = application?.application_type === 'renewal';

    const openRequests = requests.filter((request) => request.status === 'requested');
    const requirementMap = Object.fromEntries(requirements.map((item) => [item.key, item.label]));
    const physicalMap = Object.fromEntries(physical.map((item) => [item.key, item.label]));
    const labelFor = (type) => requirementMap[type] ?? physicalMap[type] ?? type;

    const submittedPct = Math.round((progress.submitted / Math.max(progress.total, 1)) * 100);
    const verifiedPct = Math.round((progress.verified / Math.max(progress.total, 1)) * 100);

    return (
        <StudentLayout
            title="My Requirements"
            subtitle={isRenewal
                ? 'Capture your renewal requirements with the camera. NEAP Staff verify every submission.'
                : 'Capture your scholarship requirements with the camera. Physical forms are submitted at the NEAP Office.'}
            auth={auth}
        >
            <div className="w-full space-y-5">

                {/* Info banner */}
                <div className="bg-blue-50 border border-blue-200 rounded-2xl p-5 flex items-start gap-4">
                    <span className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z" />
                        </svg>
                    </span>
                    <div>
                        <p className="font-bold text-blue-800 text-sm mb-1">Camera capture is now required for these documents</p>
                        <p className="text-sm text-blue-700 leading-relaxed">
                            Capture each document with your device camera — gallery and file uploads are not accepted.
                            Your files are stored privately and every submission is verified by NEAP Staff. If your camera
                            is unavailable, visit the NEAP Office for staff-assisted capture.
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
                                            subtitle={request.message || 'Please submit this requirement.'}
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
                    {application?.reference_no ? (
                        <div className="sm:col-span-2 bg-white rounded-2xl px-5 py-4 shadow-sm border border-slate-200/70 flex items-center justify-between gap-4">
                            <div className="min-w-0">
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
                    ) : null}
                    <div className={`bg-white rounded-2xl px-5 py-4 shadow-sm border border-slate-200/70 ${application?.reference_no ? '' : 'sm:col-span-3'}`}>
                        <p className="text-[11px] text-slate-400 font-bold uppercase tracking-[0.12em]">Progress</p>
                        <p className="font-extrabold text-[#0E254B] text-lg mt-0.5">
                            {progress.verified}<span className="text-slate-400 font-medium text-sm"> of {progress.total} verified</span>
                        </p>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 mt-2 overflow-hidden">
                            <div className="h-full rounded-full bg-gradient-to-r from-[#0E254B] to-[#2C6BA8]" style={{ width: `${verifiedPct}%` }} />
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1.5">{progress.submitted} submitted · awaiting verification as needed</p>
                    </div>
                </div>

                {/* Online camera documents */}
                <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                        <div>
                            <h2 className="text-sm font-extrabold text-[#0E254B]">Camera-submitted documents</h2>
                            <p className="text-xs text-slate-400 mt-0.5">Capture each document from your device. {submittedPct}% submitted.</p>
                        </div>
                    </div>
                    {requirements.map((requirement, index) => (
                        <RequirementCard key={requirement.key} requirement={requirement} index={index} onCapture={setCaptureFor} />
                    ))}
                </div>

                {/* Physical documents */}
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200/70 overflow-hidden">
                    <div className="px-5 sm:px-6 py-4 border-b border-slate-100">
                        <p className="font-bold text-[#0E254B]">Submitted in person at the NEAP Office</p>
                        <p className="text-xs text-slate-400 mt-0.5">These documents are not captured online. Bring the originals and photocopies.</p>
                    </div>
                    <div className="p-3 md:p-0 md:divide-y md:divide-slate-100 space-y-2 md:space-y-0">
                        {physical.map((item, index) => (
                            <div key={item.key} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 md:border-0 md:rounded-none md:px-6 md:py-4">
                                <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-500 text-[11px] font-bold flex items-center justify-center shrink-0">
                                    {index + 1}
                                </span>
                                <p className="flex-1 min-w-0 text-sm text-slate-700 leading-snug">{item.label}</p>
                                <span className="shrink-0 inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-500">
                                    Submit in person
                                </span>
                            </div>
                        ))}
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
                        Automated authenticity and OCR checks are <strong>not available</strong> in this deployment, so those results
                        show as unavailable. Camera security and image checks are recorded, and NEAP Staff verify the actual file
                        before marking a document verified. Submissions are locked while under review.
                    </p>
                </div>

            </div>

            {captureFor && (
                <CameraCaptureModal
                    key={captureFor.key}
                    requirement={captureFor}
                    onClose={() => setCaptureFor(null)}
                    onSubmitted={() => router.reload({ preserveScroll: true })}
                />
            )}
        </StudentLayout>
    );
}
