import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import { fetchCaptureSessions, fetchDocumentRequests, fetchDocuments, fetchLatestApplication, fetchSecurityAssessments, fetchVerifications, submitGalleryUpload } from '@/lib/data';
import { visionFromSession } from '@/lib/documentVision';
import { ONLINE_REQUIREMENTS, PHYSICAL_REQUIREMENTS, onlineKeysFor } from '@/constants/scholarship';
import { formatDate } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { StatusChip } from '@/components/ui';
import PageSkeleton from '@/components/PageSkeleton';
import CameraCaptureModal from '@/components/CameraCaptureModal';
import DocumentPreviewModal from '@/components/DocumentPreviewModal';
import DocumentScreening, { visionChip } from '@/components/DocumentScreening';
import { FormError } from '@/components/Form';

const QUALITY_MESSAGES = {
    low_brightness: 'The capture may be too dark.',
    overexposed: 'The capture may be too bright or glaring.',
    low_contrast: 'The capture may have low contrast.',
    possible_blur: 'The capture may be blurry.',
    duplicate_hash_match: 'The same file was detected on another submission and will be reviewed by staff.',
    capture_session_too_old: 'The capture session took longer than expected.',
    capture_device_info_missing: 'Device information was not recorded for this capture.',
};

const STAFF_STATUS = {
    submitted: { label: 'Pending verification', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
    under_verification: { label: 'Pending verification', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
    verified: { label: 'Verified by NEAP Staff', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    for_correction: { label: 'For correction', cls: 'bg-orange-50 text-orange-700 ring-orange-200' },
    rejected: { label: 'Rejected', cls: 'bg-red-50 text-red-700 ring-red-200' },
};

const CAMERA_STATUS = {
    secure_capture: { label: 'Secure capture', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    review_required: { label: 'Review required', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
    suspicious: { label: 'Suspicious capture', cls: 'bg-red-50 text-red-700 ring-red-200' },
    camera_verification_unavailable: { label: 'Awaiting staff review', cls: 'bg-slate-100 text-slate-500 ring-slate-200' },
};

const AUTHENTICITY_STATUS = {
    no_significant_indicators_detected: { label: 'No significant indicators', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    no_significant_indicators: { label: 'No significant indicators', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    review_required: { label: 'Review required', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
    possible_manipulation_detected: { label: 'Possible manipulation', cls: 'bg-red-50 text-red-700 ring-red-200' },
    possible_manipulation: { label: 'Possible manipulation', cls: 'bg-red-50 text-red-700 ring-red-200' },
    assessment_unavailable: { label: 'Awaiting staff review', cls: 'bg-slate-100 text-slate-500 ring-slate-200' },
};

function StatusGroup({ title, chip }) {
    return (
        <div className="min-w-0">
            <p className="mb-1 text-[9px] font-bold uppercase tracking-[0.12em] text-slate-400">{title}</p>
            {chip}
        </div>
    );
}

export default function Requirements() {
    const { user } = useAuth();
    const [loading, setLoading] = useState(true);
    const [application, setApplication] = useState(null);
    const [documents, setDocuments] = useState([]);
    const [verifications, setVerifications] = useState([]);
    const [assessments, setAssessments] = useState([]);
    const [sessions, setSessions] = useState([]);
    const [requests, setRequests] = useState([]);
    const [error, setError] = useState('');
    const [captureFor, setCaptureFor] = useState(null);
    const [previewDoc, setPreviewDoc] = useState(null);
    const [uploadingKey, setUploadingKey] = useState('');
    const uploadInputRef = useRef(null);
    const pendingUploadKey = useRef(null);
    const chainSelfieRef = useRef(false);

    const load = async () => {
        if (!user) return;
        const app = await fetchLatestApplication(user.id);
        setApplication(app);
        if (app) {
            const docs = await fetchDocuments(app.id);
            const [history, assessmentsHistory, captureSessions, openRequests] = await Promise.all([
                fetchVerifications(docs.map((doc) => doc.id)),
                fetchSecurityAssessments(docs.map((doc) => doc.id)).catch(() => []),
                fetchCaptureSessions(docs.map((doc) => doc.id)).catch(() => []),
                fetchDocumentRequests(app.id),
            ]);
            setDocuments(docs);
            setVerifications(history);
            setAssessments(assessmentsHistory);
            setSessions(captureSessions);
            setRequests(openRequests);
        } else {
            setDocuments([]);
            setVerifications([]);
            setAssessments([]);
            setSessions([]);
            setRequests([]);
        }
    };

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                await load();
            } catch (loadError) {
                if (active) setError(loadError.message);
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user]);

    const isRenewal = application?.application_type === 'renewal';
    const onlineKeys = onlineKeysFor(isRenewal);
    const documentMap = useMemo(() => Object.fromEntries(documents.map((doc) => [doc.document_type, doc])), [documents]);
    const verificationMap = useMemo(() => {
        const map = {};
        verifications.forEach((row) => {
            map[row.document_id] = map[row.document_id] ?? [];
            map[row.document_id].push(row);
        });
        return map;
    }, [verifications]);
    const assessmentMap = useMemo(() => {
        const map = {};
        assessments.forEach((row) => {
            map[row.document_id] = row;
        });
        return map;
    }, [assessments]);
    const sessionMap = useMemo(() => {
        const map = {};
        [...sessions]
            .sort((a, b) => (b.id ?? 0) - (a.id ?? 0))
            .forEach((row) => {
                if (row.document_id && !map[row.document_id]) map[row.document_id] = row;
            });
        return map;
    }, [sessions]);

    const verifiedCount = documents.filter((doc) => doc.document_status === 'verified').length;
    const submittedCount = documents.length;
    const openRequests = requests.filter((request) => request.status === 'requested');

    const openFile = (doc) => {
        setError('');
        setPreviewDoc(doc);
    };

    /** LandBank screenshots are picked from the gallery instead of captured. */
    const chooseFromGallery = (key) => {
        setError('');
        pendingUploadKey.current = key;
        uploadInputRef.current?.click();
    };

    const handleGalleryFile = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        const key = pendingUploadKey.current;
        pendingUploadKey.current = null;
        if (!file || !key || !application) return;

        setUploadingKey(key);
        setError('');
        try {
            await submitGalleryUpload({
                user,
                application,
                requirement: { key, ...ONLINE_REQUIREMENTS[key] },
                file,
            });
            await load();
        } catch (uploadError) {
            setError(uploadError.message);
        } finally {
            setUploadingKey('');
        }
    };

    if (loading) {
        return (
            <StudentLayout title="My Requirements" subtitle="Capture and track your documentary requirements.">
                <PageSkeleton rows={3} />
            </StudentLayout>
        );
    }

    return (
        <StudentLayout
            title="My Requirements"
            subtitle={isRenewal
                ? 'Capture your renewal requirements with the camera. NEAP Staff verify every submission.'
                : 'Capture most documents with the camera and upload the LandBank screenshot from your gallery. Physical forms are submitted at the NEAP Office.'}
        >
            <div className="w-full space-y-5">
                <FormError>{error}</FormError>

                {!application && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-[13px] leading-relaxed text-amber-800">
                        Start your scholarship application first, then capture your requirements. <Link to="/apply" className="font-bold underline">Start application</Link>
                    </div>
                )}

                <div className="flex items-start gap-4 rounded-2xl border border-blue-200 bg-blue-50 p-4 sm:p-5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
                        <Icon path={ICONS.camera} className="h-5 w-5" />
                    </span>
                    <div>
                        <p className="mb-1 text-sm font-bold text-blue-800">Most documents are captured live; the LandBank screenshot is uploaded</p>
                        <p className="text-[13px] leading-relaxed text-blue-700">
                            Birth certificate, residency, enrollment, good moral and the guardian ID are captured with your device camera —
                            gallery files are not accepted for those. Printed or photocopied paper documents are okay; just photograph the
                            physical paper clearly so the automatic check can confirm it is a document and catch screenshots or AI images.
                            The guardian ID runs in three steps: front, back, then a selfie of your
                            parent or guardian holding the ID. The LandBank account screenshot is chosen from your gallery instead.
                            Not every file is submitted online: the application form, affidavit and ID photo are handed in at the NEAP Office.
                        </p>
                    </div>
                </div>

                {openRequests.length > 0 && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-5">
                        <p className="text-sm font-bold text-amber-900">
                            {openRequests.length} document {openRequests.length === 1 ? 'request' : 'requests'} from the NEAP Office
                        </p>
                        <div className="mt-3 space-y-2">
                            {openRequests.map((request) => (
                                <div key={request.id} className="rounded-xl border border-amber-200 bg-white px-3.5 py-3">
                                    <p className="text-[13px] font-bold text-slate-800">{ONLINE_REQUIREMENTS[request.document_type]?.label ?? request.document_type}</p>
                                    <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500">{request.message || 'Please submit this requirement.'}</p>
                                    <p className="mt-1.5 text-[11px] text-slate-400">Requested {formatDate(request.created_at)}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
                    {application?.reference_no && (
                        <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200/70 bg-white px-5 py-4 shadow-sm sm:col-span-2">
                            <div className="min-w-0">
                                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Reference No.</p>
                                <p className="mt-0.5 break-all text-lg font-extrabold tracking-[0.08em] text-[#0E254B]">{application.reference_no}</p>
                                <p className="mt-1 text-[11px] text-slate-400">{isRenewal ? 'Semester renewal application' : 'New scholarship application'}</p>
                            </div>
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0E254B]/[0.06] text-[#0E254B]">
                                <Icon path={ICONS.clipboard} className="h-5 w-5" />
                            </span>
                        </div>
                    )}
                    <div className={`rounded-2xl border border-slate-200/70 bg-white px-5 py-4 shadow-sm ${application?.reference_no ? '' : 'sm:col-span-3'}`}>
                        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Progress</p>
                        <p className="mt-0.5 text-lg font-extrabold text-[#0E254B]">
                            {verifiedCount}<span className="text-sm font-medium text-slate-400"> of {onlineKeys.length} verified</span>
                        </p>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div className="h-full rounded-full bg-gradient-to-r from-[#0E254B] to-[#2C6BA8]" style={{ width: `${Math.round((verifiedCount / onlineKeys.length) * 100)}%` }} />
                        </div>
                        <p className="mt-1.5 text-[11px] text-slate-400">{submittedCount} submitted · awaiting verification as needed</p>
                    </div>
                </div>

                <div className="space-y-3">
                    <h2 className="text-sm font-extrabold text-[#0E254B]">Submitted online</h2>
                    {onlineKeys.filter((key) => key !== 'guardian_selfie').map((key, index) => {
                        const meta = ONLINE_REQUIREMENTS[key];
                        const isUpload = meta.via === 'gallery';
                        const doc = documentMap[key];
                        const staff = STAFF_STATUS[doc?.document_status];
                        const camera = doc?.camera_security_status ? CAMERA_STATUS[doc.camera_security_status] : null;
                        const authenticity = doc?.authenticity_assessment ? AUTHENTICITY_STATUS[doc.authenticity_assessment] : null;
                        const history = verificationMap[doc?.id] ?? [];
                        const latest = history[history.length - 1];
                        const vision = doc ? visionFromSession(sessionMap[doc.id]) : null;
                        const screening = vision ? visionChip(vision) : { label: 'Not screened', cls: 'bg-slate-100 text-slate-500 ring-slate-200' };
                        const indicators = (doc ? assessmentMap[doc.id]?.detected_indicators ?? [] : []).filter((item) => QUALITY_MESSAGES[item]);
                        const needsCorrection = doc && ['for_correction', 'rejected'].includes(doc.document_status);
                        const isLocked = doc?.document_status === 'verified' || Boolean(doc?.locked_at);

                        // The guardian ID and its selfie share one card: front and
                        // back are steps 1-2, the selfie is step 3.
                        const isGuardianId = key === 'parent_id';
                        const selfieDoc = isGuardianId ? documentMap.guardian_selfie : null;
                        const selfieStaff = STAFF_STATUS[selfieDoc?.document_status];
                        const selfieNeedsCorrection = Boolean(selfieDoc) && ['for_correction', 'rejected'].includes(selfieDoc.document_status);
                        const selfieLocked = selfieDoc?.document_status === 'verified' || Boolean(selfieDoc?.locked_at);

                        return (
                            <article key={key} className={`rounded-2xl border bg-white shadow-[0_2px_10px_-6px_rgba(15,23,42,0.18)] ${needsCorrection ? 'border-orange-300 ring-1 ring-orange-200/60' : 'border-slate-200/90'}`}>
                                <div className="p-4 sm:p-5">
                                    <div className="flex items-start gap-3">
                                        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${doc?.document_status === 'verified' ? 'bg-emerald-500 text-white' : doc ? 'bg-[#0E254B] text-white' : 'bg-slate-100 text-slate-500'}`}>
                                            {doc?.document_status === 'verified' ? <Icon path={ICONS.check} className="h-4 w-4" strokeWidth={3} /> : index + 1}
                                        </span>

                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <h3 className="text-[15px] font-extrabold leading-snug text-slate-900">{meta.label}</h3>
                                                    <p className="mt-0.5 text-[12px] leading-snug text-slate-500">{meta.description}</p>
                                                </div>
                                                <StatusChip
                                                    label={
                                                        isGuardianId && doc && (!selfieDoc || selfieNeedsCorrection)
                                                            ? 'Step 3 pending'
                                                            : doc ? (staff?.label ?? 'Submitted') : isUpload ? 'Not uploaded yet' : 'Not captured yet'
                                                    }
                                                    cls={
                                                        isGuardianId && doc && (!selfieDoc || selfieNeedsCorrection)
                                                            ? 'bg-amber-50 text-amber-700 ring-amber-200'
                                                            : doc ? (staff?.cls ?? 'bg-slate-100 text-slate-500 ring-slate-200') : 'bg-slate-100 text-slate-500 ring-slate-200'
                                                    }
                                                />
                                            </div>

                                            {!doc && (
                                                <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                                                    <p className="text-[12px] leading-relaxed text-slate-500">{meta.instructions}</p>
                                                </div>
                                            )}

                                            {isGuardianId && (
                                                <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                                                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Capture order</p>
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <span className={`text-[12px] font-semibold ${doc ? 'text-slate-700' : 'text-slate-500'}`}>Steps 1–2 · ID front and back</span>
                                                        <StatusChip label={doc ? (staff?.label ?? 'Submitted') : 'Not captured yet'} cls={doc ? (staff?.cls ?? 'bg-slate-100 text-slate-500 ring-slate-200') : 'bg-slate-100 text-slate-500 ring-slate-200'} />
                                                    </div>
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <span className={`text-[12px] font-semibold ${selfieDoc ? 'text-slate-700' : 'text-slate-500'}`}>Step 3 · Selfie holding the ID</span>
                                                        <StatusChip label={selfieDoc ? (selfieStaff?.label ?? 'Submitted') : 'Not captured yet'} cls={selfieDoc ? (selfieStaff?.cls ?? 'bg-slate-100 text-slate-500 ring-slate-200') : 'bg-slate-100 text-slate-500 ring-slate-200'} />
                                                    </div>
                                                </div>
                                            )}

                                            {doc && (
                                                <>
                                                    <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                                        {isUpload ? (
                                                            <StatusGroup title="Submission method" chip={<StatusChip label="Gallery upload" cls="bg-slate-100 text-slate-600 ring-slate-200" />} />
                                                        ) : (
                                                            <>
                                                                <StatusGroup title="Camera security" chip={<StatusChip label={camera?.label ?? 'Awaiting staff review'} cls={camera?.cls} />} />
                                                                <StatusGroup title="Document authenticity" chip={<StatusChip label={authenticity?.label ?? 'Awaiting staff review'} cls={authenticity?.cls} />} />
                                                                <StatusGroup title="Capture screening" chip={<StatusChip label={screening.label} cls={screening.cls} />} />
                                                            </>
                                                        )}
                                                        <StatusGroup title="Staff verification" chip={<StatusChip label={staff?.label ?? 'Pending verification'} cls={staff?.cls} />} />
                                                    </div>

                                                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
                                                        <span>Version {doc.current_version}</span>
                                                        <span>Submitted {formatDate(doc.submitted_at)}</span>
                                                        {doc.verified_at && <span className="font-semibold text-emerald-600">Verified {formatDate(doc.verified_at)}</span>}
                                                        {isLocked && <span>Locked after verification</span>}
                                                    </div>

                                                    {indicators.length > 0 && (
                                                        <div className="mt-2.5 rounded-lg border border-amber-100 bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-800">
                                                            {indicators.map((item) => <p key={item}>• {QUALITY_MESSAGES[item]}</p>)}
                                                        </div>
                                                    )}

                                                    {vision && <DocumentScreening vision={vision} compact className="mt-2.5" />}

                                                    {latest?.verification_remarks && (
                                                        <div className={`mt-2.5 rounded-lg px-2.5 py-2 text-[11px] leading-relaxed ${needsCorrection ? 'border border-orange-100 bg-orange-50 text-orange-800' : 'border border-slate-200 bg-slate-50 text-slate-600'}`}>
                                                            <span className="font-bold">NEAP Staff remarks:</span> {latest.verification_remarks}
                                                        </div>
                                                    )}

                                                    {needsCorrection && (
                                                        <p className="mt-2.5 rounded-lg border border-orange-100 bg-orange-50 px-2.5 py-2 text-[12px] leading-relaxed text-orange-800">
                                                            <span className="font-bold">Action needed:</span> {isUpload
                                                                ? 'Upload a new screenshot from your gallery. Your previous version stays on record.'
                                                                : 'Capture this document again using the camera. Your previous version stays on record.'}
                                                        </p>
                                                    )}
                                                </>
                                            )}

                                            <div className="mt-3.5 flex flex-wrap items-center gap-2">
                                                {(!doc || needsCorrection) && application && (
                                                    isUpload ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => chooseFromGallery(key)}
                                                            disabled={uploadingKey === key}
                                                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E254B] px-3.5 py-2 text-[12px] font-bold text-white transition-colors hover:bg-[#143D73] disabled:opacity-60"
                                                        >
                                                            <Icon path={ICONS.upload} className="h-4 w-4" />
                                                            {uploadingKey === key ? 'Uploading…' : needsCorrection ? 'Upload new image' : doc ? 'Replace image' : 'Choose from gallery'}
                                                        </button>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => setCaptureFor({ key, ...meta })}
                                                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E254B] px-3.5 py-2 text-[12px] font-bold text-white transition-colors hover:bg-[#143D73]"
                                                        >
                                                            <Icon path={ICONS.camera} className="h-4 w-4" />
                                                            {isGuardianId
                                                                ? (needsCorrection ? 'Capture ID again (3 steps)' : doc ? 'Retake ID (3 steps)' : 'Capture ID (3 steps)')
                                                                : (needsCorrection ? 'Capture new version' : doc ? 'Retake' : 'Capture with camera')}
                                                        </button>
                                                    )
                                                )}

                                                {isGuardianId && doc && (!selfieDoc || selfieNeedsCorrection) && application && !selfieLocked && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setCaptureFor({ key: 'guardian_selfie', ...ONLINE_REQUIREMENTS.guardian_selfie })}
                                                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E254B] px-3.5 py-2 text-[12px] font-bold text-white transition-colors hover:bg-[#143D73]"
                                                    >
                                                        <Icon path={ICONS.camera} className="h-4 w-4" />
                                                        {selfieNeedsCorrection ? 'Retake selfie (step 3)' : 'Capture selfie (step 3)'}
                                                    </button>
                                                )}

                                                {doc?.file_path && (
                                                    <button
                                                        type="button"
                                                        onClick={() => openFile(doc)}
                                                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-[12px] font-semibold text-slate-600 transition-colors hover:bg-slate-50"
                                                    >
                                                        <Icon path={ICONS.eye} className="h-4 w-4" />
                                                        {isGuardianId ? 'Preview ID' : 'Preview file'}
                                                    </button>
                                                )}

                                                {isGuardianId && selfieDoc?.file_path && (
                                                    <button
                                                        type="button"
                                                        onClick={() => openFile(selfieDoc)}
                                                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-[12px] font-semibold text-slate-600 transition-colors hover:bg-slate-50"
                                                    >
                                                        <Icon path={ICONS.eye} className="h-4 w-4" />
                                                        Preview selfie
                                                    </button>
                                                )}

                                                {doc && !isLocked && (
                                                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-400">
                                                        <Icon path={ICONS.lock} className="h-3.5 w-3.5" />
                                                        Awaiting staff verification
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </article>
                        );
                    })}
                </div>

                <div className="overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-sm">
                    <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
                        <p className="font-bold text-[#0E254B]">Submitted in person at the NEAP Office</p>
                        <p className="mt-0.5 text-xs text-slate-400">These documents are not captured online. Bring the originals and photocopies.</p>
                    </div>
                    <div className="space-y-2 p-3 md:space-y-0 md:divide-y md:divide-slate-100 md:p-0">
                        {PHYSICAL_REQUIREMENTS.map((item, index) => (
                            <div key={item.key} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 md:rounded-none md:border-0 md:px-6 md:py-4">
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-500">{index + 1}</span>
                                <p className="min-w-0 flex-1 text-sm leading-snug text-slate-700">{item.label}</p>
                                <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-500">Submit in person</span>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            <input ref={uploadInputRef} type="file" accept="image/*" className="hidden" onChange={handleGalleryFile} />

            {captureFor && (
                <CameraCaptureModal
                    key={captureFor.key}
                    requirement={captureFor}
                    application={application}
                    onClose={() => {
                        // After the ID front and back are saved, continue
                        // straight to step 3 — the guardian selfie.
                        const chainSelfie = chainSelfieRef.current;
                        chainSelfieRef.current = false;
                        setCaptureFor(null);
                        if (chainSelfie) {
                            setCaptureFor({ key: 'guardian_selfie', ...ONLINE_REQUIREMENTS.guardian_selfie });
                        }
                    }}
                    onSubmitted={async (submitted) => {
                        const selfieLockedForEdit = documentMap.guardian_selfie?.document_status === 'verified'
                            || Boolean(documentMap.guardian_selfie?.locked_at);
                        if (submitted?.document_type === 'parent_id' && !selfieLockedForEdit) {
                            chainSelfieRef.current = true;
                        }
                        try {
                            await load();
                        } catch (refreshError) {
                            setError(refreshError.message);
                        }
                    }}
                />
            )}

            {previewDoc && (
                <DocumentPreviewModal
                    open={Boolean(previewDoc)}
                    onClose={() => setPreviewDoc(null)}
                    document={previewDoc}
                    title={ONLINE_REQUIREMENTS[previewDoc.document_type]?.label ?? 'Document preview'}
                    subtitle={`Version ${previewDoc.current_version} · submitted ${formatDate(previewDoc.submitted_at)}`}
                    actions={
                        previewDoc.document_status === 'verified' || previewDoc.locked_at ? (
                            <p className="max-w-[220px] text-center text-[11px] leading-relaxed text-slate-400 sm:text-right">
                                This document is verified and locked. Visit the NEAP Office if it needs to be replaced.
                            </p>
                        ) : ONLINE_REQUIREMENTS[previewDoc.document_type] ? (
                            <div className="flex flex-col items-center gap-1 sm:items-end">
                                {ONLINE_REQUIREMENTS[previewDoc.document_type].via === 'gallery' ? (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const key = previewDoc.document_type;
                                            setPreviewDoc(null);
                                            chooseFromGallery(key);
                                        }}
                                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0E254B] px-4 py-2 text-[12px] font-bold text-white transition-colors hover:bg-[#143D73]"
                                    >
                                        <Icon path={ICONS.upload} className="h-4 w-4" />
                                        Upload new image
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const target = previewDoc;
                                            setPreviewDoc(null);
                                            setCaptureFor({ key: target.document_type, ...ONLINE_REQUIREMENTS[target.document_type] });
                                        }}
                                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0E254B] px-4 py-2 text-[12px] font-bold text-white transition-colors hover:bg-[#143D73]"
                                    >
                                        <Icon path={ICONS.camera} className="h-4 w-4" />
                                        Retake with camera
                                    </button>
                                )}
                                <span className="text-[10.5px] font-semibold text-slate-400">Wrong file? Replace it before staff verifies.</span>
                            </div>
                        ) : null
                    }
                />
            )}
        </StudentLayout>
    );
}
