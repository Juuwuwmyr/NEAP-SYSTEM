import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import { fetchDocumentRequests, fetchDocuments, fetchLatestApplication, fetchVerifications, rpcErrorMessage, submitGalleryUpload } from '@/lib/data';
import { ONLINE_REQUIREMENTS, PHYSICAL_REQUIREMENTS, onlineKeysFor } from '@/constants/scholarship';
import { formatDate } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { StatusChip } from '@/components/ui';
import PageSkeleton from '@/components/PageSkeleton';
import CameraCaptureModal from '@/components/CameraCaptureModal';
import DocumentPreviewModal from '@/components/DocumentPreviewModal';
import { FormError } from '@/components/Form';

/*
 * Student-facing statuses. Internal review fields (camera security, document
 * authenticity, automatic screening) are staff-side only and are never shown
 * on this page — the staff portal keeps all of that detail.
 */
const STUDENT_STATUS = {
    not_submitted: { label: 'Not submitted', cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
    processing: { label: 'Processing', cls: 'bg-blue-50 text-blue-700 ring-blue-200' },
    submitted: { label: 'Submitted for review', cls: 'bg-sky-50 text-sky-700 ring-sky-200' },
    under_verification: { label: 'Under review', cls: 'bg-indigo-50 text-indigo-700 ring-indigo-200' },
    verified: { label: 'Verified', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    for_correction: { label: 'Action required', cls: 'bg-orange-50 text-orange-700 ring-orange-200' },
    rejected: { label: 'Rejected', cls: 'bg-red-50 text-red-700 ring-red-200' },
};

const NEEDS_ACTION = new Set(['for_correction', 'rejected']);

const BTN_PRIMARY = 'inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0E254B] px-3.5 py-2 text-[12px] font-bold text-white transition-colors hover:bg-[#143D73] disabled:opacity-60';
const BTN_SECONDARY = 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 text-[12px] font-semibold text-slate-600 transition-colors hover:bg-slate-50';
const BTN_GHOST = 'inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[11.5px] font-semibold text-slate-500 transition-colors hover:bg-slate-50 hover:text-[#0E254B]';

function statusKey(doc) {
    if (!doc) return 'not_submitted';
    if (doc.document_status === 'verified') return 'verified';
    if (doc.document_status === 'under_verification') return 'under_verification';
    if (doc.document_status === 'for_correction') return 'for_correction';
    if (doc.document_status === 'rejected') return 'rejected';
    return 'submitted';
}

/** Status for the combined guardian requirement (ID front/back + step-3 selfie). */
function guardianStatusKey(idDoc, selfieDoc) {
    if (!idDoc) return 'not_submitted';
    if (idDoc.document_status === 'rejected' || selfieDoc?.document_status === 'rejected') return 'rejected';
    if (idDoc.document_status === 'for_correction' || selfieDoc?.document_status === 'for_correction') return 'for_correction';
    if (!selfieDoc) return 'processing';
    if (idDoc.document_status === 'verified' && selfieDoc.document_status === 'verified') return 'verified';
    if (idDoc.document_status === 'under_verification' || selfieDoc.document_status === 'under_verification') return 'under_verification';
    return 'submitted';
}

function physicalMeta(doc) {
    if (!doc) {
        return { label: 'Pending physical submission', cls: 'bg-slate-100 text-slate-600 ring-slate-200', key: 'not_submitted' };
    }
    if (doc.document_status === 'verified') return { ...STUDENT_STATUS.verified, key: 'verified' };
    if (doc.document_status === 'for_correction') return { ...STUDENT_STATUS.for_correction, key: 'for_correction' };
    if (doc.document_status === 'rejected') return { ...STUDENT_STATUS.rejected, key: 'rejected' };
    if (doc.document_status === 'under_verification') return { ...STUDENT_STATUS.under_verification, key: 'under_verification' };
    const received = Boolean(doc.received_at) || doc.submission_type === 'f2f';
    return {
        label: received ? 'Received by NEAP' : 'Submitted for review',
        cls: STUDENT_STATUS.submitted.cls,
        key: 'submitted',
    };
}

function correctionGuidance(method) {
    if (method === 'gallery') {
        return 'Take a new screenshot showing your LandBank account name and number, then upload it here. Your previous submission stays on record as an earlier version.';
    }
    if (method === 'in_person') {
        return 'Bring the corrected copy to the NEAP Office. Your previous record stays on file.';
    }
    return 'Capture the document again with the camera. Your previous submission stays on record as an earlier version.';
}

function latestRemark(history, doc) {
    const withRemark = [...(history ?? [])].reverse().find((row) => row.verification_remarks);
    return withRemark?.verification_remarks ?? doc?.remarks ?? '';
}

function SummaryTile({ label, value, tone }) {
    const tones = {
        slate: 'text-slate-700',
        sky: 'text-sky-700',
        emerald: 'text-emerald-700',
        orange: 'text-orange-700',
    };
    return (
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2">
            <p className="text-[10.5px] font-semibold leading-tight text-slate-500">{label}</p>
            <p className={`mt-1 text-lg font-extrabold leading-none tabular-nums ${tones[tone] ?? tones.slate}`}>{value}</p>
        </div>
    );
}

function MethodCard({ icon, title, text }) {
    return (
        <div className="flex items-start gap-2.5 rounded-xl border border-slate-200/80 bg-white px-3 py-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0E254B]/[0.06] text-[#0E254B]">
                <Icon path={icon} className="h-4 w-4" />
            </span>
            <div className="min-w-0">
                <p className="text-[12px] font-bold text-slate-800">{title}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{text}</p>
            </div>
        </div>
    );
}

export default function Requirements() {
    const { user } = useAuth();
    const [loading, setLoading] = useState(true);
    const [application, setApplication] = useState(null);
    const [documents, setDocuments] = useState([]);
    const [verifications, setVerifications] = useState([]);
    const [requests, setRequests] = useState([]);
    const [error, setError] = useState('');
    const [captureFor, setCaptureFor] = useState(null);
    const [previewDoc, setPreviewDoc] = useState(null);
    const [uploadingKey, setUploadingKey] = useState('');
    const [expanded, setExpanded] = useState({});
    const uploadInputRef = useRef(null);
    const pendingUploadKey = useRef(null);
    const chainSelfieRef = useRef(false);

    const load = async () => {
        if (!user) return;
        const app = await fetchLatestApplication(user.id);
        setApplication(app);
        if (app) {
            const docs = await fetchDocuments(app.id);
            const [history, openRequests] = await Promise.all([
                fetchVerifications(docs.map((doc) => doc.id)),
                fetchDocumentRequests(app.id),
            ]);
            setDocuments(docs);
            setVerifications(history);
            setRequests(openRequests);
        } else {
            setDocuments([]);
            setVerifications([]);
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
    const isWaitlisted = application?.status === 'waitlisted';
    const canSubmit = Boolean(application) && !isWaitlisted;
    const onlineKeys = onlineKeysFor(isRenewal);
    const onlineCards = onlineKeys.filter((key) => key !== 'guardian_selfie');
    const documentMap = useMemo(() => Object.fromEntries(documents.map((doc) => [doc.document_type, doc])), [documents]);
    const verificationMap = useMemo(() => {
        const map = {};
        verifications.forEach((row) => {
            map[row.document_id] = map[row.document_id] ?? [];
            map[row.document_id].push(row);
        });
        return map;
    }, [verifications]);

    const requiredTotal = onlineKeys.length + PHYSICAL_REQUIREMENTS.length;
    const requiredDocs = [...onlineKeys, ...PHYSICAL_REQUIREMENTS.map((item) => item.key)]
        .map((key) => documentMap[key])
        .filter(Boolean);
    const submittedCount = requiredDocs.length;
    const verifiedCount = requiredDocs.filter((doc) => doc.document_status === 'verified').length;
    const actionCount = requiredDocs.filter((doc) => NEEDS_ACTION.has(doc.document_status)).length;
    const notSubmittedCount = Math.max(0, requiredTotal - submittedCount);
    const progressPct = requiredTotal ? Math.round((verifiedCount / requiredTotal) * 100) : 0;
    const onlineVerified = onlineKeys.filter((key) => documentMap[key]?.document_status === 'verified').length;
    const physicalReceivedCount = PHYSICAL_REQUIREMENTS.filter((item) => {
        const doc = documentMap[item.key];
        return Boolean(doc && (doc.received_at || doc.submission_type === 'f2f'));
    }).length;
    const openRequests = requests.filter((request) => request.status === 'requested');

    const toggleDetails = (key) => setExpanded((previous) => ({ ...previous, [key]: !previous[key] }));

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
            setError(rpcErrorMessage(uploadError, 'The image could not be uploaded. Please try again.'));
        } finally {
            setUploadingKey('');
        }
    };

    if (loading) {
        return (
            <StudentLayout title="My Requirements" subtitle="Submit and track your documentary requirements.">
                <PageSkeleton rows={3} />
            </StudentLayout>
        );
    }

    const renderStatusChip = (key) => {
        const meta = STUDENT_STATUS[key] ?? STUDENT_STATUS.not_submitted;
        return <StatusChip label={meta.label} cls={meta.cls} />;
    };

    return (
        <StudentLayout
            title="My Requirements"
            subtitle="Submit and track your documentary requirements."
        >
            <div className="w-full space-y-4 sm:space-y-5">
                <FormError>{error}</FormError>

                {isWaitlisted && (
                    <div className="rounded-2xl border border-violet-200 bg-violet-50 p-4 text-[13px] leading-relaxed text-violet-800">
                        Your application is on the waitlist. Your submitted requirements are read-only while NEAP reviews slot availability — no further submission is needed right now.
                    </div>
                )}

                {!application && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-[13px] leading-relaxed text-amber-800">
                        Start your scholarship application first, then submit your requirements. <Link to="/apply" className="font-bold underline">Start application</Link>
                    </div>
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <MethodCard icon={ICONS.camera} title="Live camera" text="Most documents are captured in the app with simple photo guidance." />
                    <MethodCard icon={ICONS.upload} title="Gallery upload" text="Only the LandBank account screenshot is uploaded from your gallery." />
                    <MethodCard icon={ICONS.location} title="In person" text="Application form, affidavit and ID picture are handed in at the NEAP Office." />
                </div>

                {openRequests.length > 0 && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                        <p className="text-sm font-bold text-amber-900">
                            {openRequests.length} document {openRequests.length === 1 ? 'request' : 'requests'} from the NEAP Office
                        </p>
                        <div className="mt-2.5 space-y-2">
                            {openRequests.map((request) => (
                                <div key={request.id} className="rounded-xl border border-amber-200 bg-white px-3.5 py-2.5">
                                    <p className="text-[13px] font-bold text-slate-800">{ONLINE_REQUIREMENTS[request.document_type]?.label ?? request.document_type}</p>
                                    <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500">{request.message || 'Please submit this requirement.'}</p>
                                    <p className="mt-1 text-[11px] text-slate-400">Requested {formatDate(request.created_at)}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* Progress */}
                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Requirements progress</p>
                            <p className="mt-1 text-lg font-extrabold text-[#0E254B]">
                                {verifiedCount}<span className="text-sm font-medium text-slate-400"> of {requiredTotal} verified</span>
                            </p>
                        </div>
                        {application?.reference_no && (
                            <div className="text-left sm:text-right">
                                <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-slate-400">Reference No.</p>
                                <p className="mt-0.5 break-all text-[13px] font-extrabold tracking-[0.06em] text-[#0E254B]">{application.reference_no}</p>
                            </div>
                        )}
                    </div>
                    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-gradient-to-r from-[#0E254B] to-[#2C6BA8] transition-all" style={{ width: `${progressPct}%` }} />
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <SummaryTile label="Submitted" value={submittedCount} tone="sky" />
                        <SummaryTile label="Verified" value={verifiedCount} tone="emerald" />
                        <SummaryTile label="Action required" value={actionCount} tone={actionCount > 0 ? 'orange' : 'slate'} />
                        <SummaryTile label="Not yet submitted" value={notSubmittedCount} tone="slate" />
                    </div>
                </div>

                {/* Online requirements */}
                <section className="space-y-2.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h2 className="text-sm font-extrabold text-[#0E254B]">Online requirements</h2>
                        <span className="text-[11.5px] text-slate-400">{onlineVerified} of {onlineKeys.length} verified</span>
                    </div>

                    {onlineCards.map((key, index) => {
                        const meta = ONLINE_REQUIREMENTS[key];
                        const isUpload = meta.via === 'gallery';
                        const doc = documentMap[key];
                        const isGuardianId = key === 'parent_id';
                        const selfieDoc = isGuardianId ? documentMap.guardian_selfie : null;

                        const stateKey = isGuardianId
                            ? guardianStatusKey(doc, selfieDoc)
                            : statusKey(doc);
                        const selfieStateKey = isGuardianId ? statusKey(selfieDoc) : '';
                        const needsAction = NEEDS_ACTION.has(doc?.document_status);
                        const selfieNeedsAction = Boolean(selfieDoc) && NEEDS_ACTION.has(selfieDoc.document_status);
                        const isLocked = doc?.document_status === 'verified' || Boolean(doc?.locked_at);
                        const selfieLocked = selfieDoc?.document_status === 'verified' || Boolean(selfieDoc?.locked_at);
                        const isDetailsOpen = Boolean(expanded[key]);

                        const remark = needsAction ? latestRemark(verificationMap[doc?.id], doc) : '';
                        const selfieRemark = selfieNeedsAction ? latestRemark(verificationMap[selfieDoc?.id], selfieDoc) : '';
                        const note = !needsAction && doc && !isLocked ? latestRemark(verificationMap[doc.id], doc) : '';

                        const circleCls =
                            stateKey === 'verified'
                                ? 'bg-emerald-500 text-white'
                                : stateKey === 'for_correction' || stateKey === 'rejected'
                                    ? 'bg-orange-500 text-white'
                                    : doc
                                        ? 'bg-[#0E254B] text-white'
                                        : 'bg-slate-100 text-slate-500';

                        const subtitleLine = doc
                            ? `${statusKey(doc) === 'verified' && doc.verified_at ? `Verified ${formatDate(doc.verified_at)}` : `Submitted ${formatDate(doc.submitted_at)}`} · Version ${doc.current_version}`
                            : '';

                        const openParentCapture = () => setCaptureFor({ key, ...meta });
                        const openSelfieCapture = () => setCaptureFor({ key: 'guardian_selfie', ...ONLINE_REQUIREMENTS.guardian_selfie });

                        return (
                            <article
                                key={key}
                                className={`rounded-2xl border bg-white shadow-sm ${needsAction || selfieNeedsAction
                                    ? 'border-orange-300 ring-1 ring-orange-100'
                                    : 'border-slate-200/80'}`}
                            >
                                <div className="p-3.5 sm:p-4">
                                    <div className="flex items-start gap-3">
                                        <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${circleCls}`}>
                                            {stateKey === 'verified' ? (
                                                <Icon path={ICONS.check} className="h-4 w-4" strokeWidth={3} />
                                            ) : stateKey === 'for_correction' || stateKey === 'rejected' ? (
                                                <Icon path={ICONS.alert} className="h-4 w-4" />
                                            ) : (
                                                index + 1
                                            )}
                                        </span>

                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <h3 className="text-[14.5px] font-extrabold leading-snug text-slate-900">{meta.label}</h3>
                                                    <p className="mt-0.5 text-[12px] leading-snug text-slate-500">{meta.description}</p>
                                                </div>
                                                {isGuardianId && doc && !selfieDoc && !needsAction
                                                    ? <StatusChip label="Step 3 pending" cls="bg-amber-50 text-amber-700 ring-amber-200" />
                                                    : renderStatusChip(stateKey)}
                                            </div>

                                            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                                                <span className="inline-flex items-center gap-1 font-semibold text-slate-500">
                                                    <Icon path={isUpload ? ICONS.upload : ICONS.camera} className="h-3.5 w-3.5" />
                                                    {isUpload ? 'Gallery upload' : isGuardianId ? 'Live camera · 3 steps' : 'Live camera'}
                                                </span>
                                                {doc && <span>{subtitleLine}</span>}
                                                {isGuardianId && doc && selfieDoc && (
                                                    <span>
                                                        Selfie {statusKey(selfieDoc) === 'verified' && selfieDoc.verified_at
                                                            ? `verified ${formatDate(selfieDoc.verified_at)}`
                                                            : `submitted ${formatDate(selfieDoc.submitted_at)}`} · Version {selfieDoc.current_version}
                                                    </span>
                                                )}
                                            </div>

                                            {!doc && (
                                                <p className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-slate-500">{meta.instructions}</p>
                                            )}

                                            {!isGuardianId && stateKey === 'processing' && (
                                                <p className="mt-2 text-[12px] leading-relaxed text-blue-700">Finishing your submission — this usually takes a moment.</p>
                                            )}

                                            {/* Correction block for the main document */}
                                            {needsAction && (
                                                <div className="mt-2.5 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2.5">
                                                    <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-orange-700">
                                                        {doc.document_status === 'rejected' ? 'Submission not accepted' : 'Correction requested'}
                                                    </p>
                                                    {remark && (
                                                        <p className="mt-1 text-[12.5px] leading-relaxed text-orange-900">
                                                            “{remark}” <span className="block text-[11px] font-semibold text-orange-700">— NEAP Staff</span>
                                                        </p>
                                                    )}
                                                    <p className="mt-1 text-[12px] leading-relaxed text-orange-800">
                                                        {remark ? '' : 'NEAP Staff asked for a new submission. '}
                                                        {correctionGuidance(isUpload ? 'gallery' : 'camera')}
                                                    </p>
                                                </div>
                                            )}

                                            {!needsAction && note && (
                                                <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11.5px] leading-relaxed text-slate-600">
                                                    <span className="font-bold">NEAP Staff note:</span> {note}
                                                </p>
                                            )}

                                            {/* Guardian ID: steps 1-2 and step 3 in one card */}
                                            {isGuardianId && (
                                                <div className="mt-2.5 space-y-2">
                                                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
                                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                                            <p className="text-[12px] font-semibold text-slate-700">Steps 1–2 · ID front and back</p>
                                                            {renderStatusChip(statusKey(doc))}
                                                        </div>
                                                        {doc && (
                                                            <p className="mt-1 text-[11px] text-slate-400">
                                                                {statusKey(doc) === 'verified' && doc.verified_at ? `Verified ${formatDate(doc.verified_at)}` : `Submitted ${formatDate(doc.submitted_at)}`} · Version {doc.current_version}
                                                            </p>
                                                        )}
                                                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                                            {canSubmit && !doc && (
                                                                <button type="button" onClick={openParentCapture} className={BTN_PRIMARY}>
                                                                    <Icon path={ICONS.camera} className="h-4 w-4" />
                                                                    Capture ID (3 steps)
                                                                </button>
                                                            )}
                                                            {canSubmit && doc && needsAction && (
                                                                <button type="button" onClick={openParentCapture} className={BTN_PRIMARY}>
                                                                    <Icon path={ICONS.camera} className="h-4 w-4" />
                                                                    Resubmit ID (3 steps)
                                                                </button>
                                                            )}
                                                            {doc?.file_path && (
                                                                <button type="button" onClick={() => openFile(doc)} className={BTN_SECONDARY}>
                                                                    <Icon path={ICONS.eye} className="h-4 w-4" />
                                                                    Preview ID
                                                                </button>
                                                            )}
                                                            {canSubmit && doc && !isLocked && !needsAction && (
                                                                <button type="button" onClick={openParentCapture} className={BTN_GHOST}>
                                                                    Replace ID
                                                                </button>
                                                            )}
                                                        </div>
                                                        {doc && !isLocked && !needsAction && (
                                                            <p className="mt-1 text-[11px] leading-snug text-slate-400">Wrong photo? You can replace it until NEAP Staff verifies it.</p>
                                                        )}
                                                    </div>

                                                    <div className={`rounded-xl border px-3 py-2.5 ${selfieNeedsAction ? 'border-orange-200 bg-orange-50' : 'border-slate-200 bg-slate-50/70'}`}>
                                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                                            <p className="text-[12px] font-semibold text-slate-700">Step 3 · Selfie of parent/guardian holding the ID</p>
                                                            {renderStatusChip(selfieStateKey)}
                                                        </div>
                                                        {selfieDoc && (
                                                            <p className="mt-1 text-[11px] text-slate-400">
                                                                {statusKey(selfieDoc) === 'verified' && selfieDoc.verified_at ? `Verified ${formatDate(selfieDoc.verified_at)}` : `Submitted ${formatDate(selfieDoc.submitted_at)}`} · Version {selfieDoc.current_version}
                                                            </p>
                                                        )}
                                                        {selfieNeedsAction && (
                                                            <div className="mt-1.5 text-[12px] leading-relaxed text-orange-800">
                                                                {selfieRemark && (
                                                                    <p className="text-orange-900">“{selfieRemark}” <span className="block text-[11px] font-semibold text-orange-700">— NEAP Staff</span></p>
                                                                )}
                                                                <p>{selfieRemark ? '' : 'NEAP Staff asked for a new selfie. '}Retake the selfie with the camera — your previous photo stays on record.</p>
                                                            </div>
                                                        )}
                                                        {doc && !selfieDoc && (
                                                            <p className="mt-1.5 text-[12px] leading-relaxed text-blue-700">
                                                                Steps 1–2 are saved. Finish step 3: have your parent or guardian hold the front of the ID beside their face.
                                                            </p>
                                                        )}
                                                        {!doc && (
                                                            <p className="mt-1.5 text-[12px] leading-relaxed text-slate-500">
                                                                Capture the ID first — the app will continue to the selfie automatically.
                                                            </p>
                                                        )}
                                                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                                            {canSubmit && doc && (!selfieDoc || selfieNeedsAction) && !selfieLocked && (
                                                                <button type="button" onClick={openSelfieCapture} className={BTN_PRIMARY}>
                                                                    <Icon path={ICONS.camera} className="h-4 w-4" />
                                                                    {selfieNeedsAction ? 'Resubmit selfie (step 3)' : 'Capture selfie (step 3)'}
                                                                </button>
                                                            )}
                                                            {selfieDoc?.file_path && (
                                                                <button type="button" onClick={() => openFile(selfieDoc)} className={BTN_SECONDARY}>
                                                                    <Icon path={ICONS.eye} className="h-4 w-4" />
                                                                    Preview selfie
                                                                </button>
                                                            )}
                                                            {canSubmit && doc && selfieDoc && !selfieLocked && !selfieNeedsAction && (
                                                                <button type="button" onClick={openSelfieCapture} className={BTN_GHOST}>
                                                                    Replace selfie
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            )}

                                            {/* Action buttons for single-document requirements */}
                                            {!isGuardianId && (
                                                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                                                    {canSubmit && !doc && (
                                                        isUpload ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => chooseFromGallery(key)}
                                                                disabled={uploadingKey === key}
                                                                className={BTN_PRIMARY}
                                                            >
                                                                <Icon path={ICONS.upload} className="h-4 w-4" />
                                                                {uploadingKey === key ? 'Uploading…' : 'Upload from gallery'}
                                                            </button>
                                                        ) : (
                                                            <button type="button" onClick={openParentCapture} className={BTN_PRIMARY}>
                                                                <Icon path={ICONS.camera} className="h-4 w-4" />
                                                                Capture with camera
                                                            </button>
                                                        )
                                                    )}
                                                    {canSubmit && doc && needsAction && (
                                                        isUpload ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => chooseFromGallery(key)}
                                                                disabled={uploadingKey === key}
                                                                className={BTN_PRIMARY}
                                                            >
                                                                <Icon path={ICONS.upload} className="h-4 w-4" />
                                                                {uploadingKey === key ? 'Uploading…' : 'Upload new image'}
                                                            </button>
                                                        ) : (
                                                            <button type="button" onClick={openParentCapture} className={BTN_PRIMARY}>
                                                                <Icon path={ICONS.camera} className="h-4 w-4" />
                                                                Resubmit with camera
                                                            </button>
                                                        )
                                                    )}
                                                    {doc?.file_path && (
                                                        <button type="button" onClick={() => openFile(doc)} className={BTN_SECONDARY}>
                                                            <Icon path={ICONS.eye} className="h-4 w-4" />
                                                            Preview file
                                                        </button>
                                                    )}
                                                    {canSubmit && doc && !isLocked && !needsAction && (
                                                        isUpload ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => chooseFromGallery(key)}
                                                                disabled={uploadingKey === key}
                                                                className={BTN_GHOST}
                                                            >
                                                                {uploadingKey === key ? 'Uploading…' : 'Replace image'}
                                                            </button>
                                                        ) : (
                                                            <button type="button" onClick={openParentCapture} className={BTN_GHOST}>
                                                                Replace
                                                            </button>
                                                        )
                                                    )}
                                                </div>
                                            )}

                                            {isGuardianId && selfieLocked && (
                                                <p className="mt-2 text-[11px] leading-snug text-slate-400">The selfie is verified and locked. Visit the NEAP Office if it needs to be replaced.</p>
                                            )}

                                            {/* Student-safe details */}
                                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                                                <button
                                                    type="button"
                                                    onClick={() => toggleDetails(key)}
                                                    className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-slate-500 transition-colors hover:text-[#0E254B]"
                                                    aria-expanded={isDetailsOpen}
                                                >
                                                    {isDetailsOpen ? 'Hide details' : 'Details'}
                                                    <Icon path={isDetailsOpen ? ICONS.chevronDown : ICONS.chevronRight} className="h-3.5 w-3.5" />
                                                </button>
                                                {doc && !isLocked && !needsAction && !isGuardianId && (
                                                    <span className="text-[11px] text-slate-400">You can replace this file until NEAP Staff verifies it.</span>
                                                )}
                                                {isGuardianId && doc && !isLocked && !needsAction && (
                                                    <span className="text-[11px] text-slate-400">You can replace the ID until NEAP Staff verifies it.</span>
                                                )}
                                            </div>

                                            {isDetailsOpen && (
                                                <div className="mt-2 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11.5px] leading-relaxed text-slate-500">
                                                    <p><span className="font-bold text-slate-600">How to prepare:</span> {meta.instructions}</p>
                                                    {isGuardianId && (
                                                        <p>Two records make up this requirement: the ID front and back (steps 1–2) and the selfie holding the ID (step 3). NEAP Staff verify both.</p>
                                                    )}
                                                    {doc?.current_version > 1 && (
                                                        <p>Version {doc.current_version} is your current submission. Earlier versions are kept on record.</p>
                                                    )}
                                                    {isLocked && (
                                                        <p>This document is verified and locked. Visit the NEAP Office if it needs to be replaced.</p>
                                                    )}
                                                    {isUpload && (
                                                        <p>Accepted: one clear screenshot showing your LandBank account name and account number. Other documents cannot be uploaded from the gallery.</p>
                                                    )}
                                                    {doc?.document_status === 'under_verification' && (
                                                        <p>NEAP Staff are reviewing this submission. The status updates here once a decision is recorded.</p>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </article>
                        );
                    })}
                </section>

                {/* In-person requirements */}
                <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
                    <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
                        <div className="min-w-0">
                            <h2 className="text-sm font-extrabold text-[#0E254B]">In person at the NEAP Office</h2>
                            <p className="mt-0.5 text-[11.5px] leading-snug text-slate-400">
                                Not submitted online. Bring the originals and photocopies; NEAP Staff record each one when received.
                            </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-[#0E254B]/[0.06] px-2.5 py-1 text-[11px] font-bold text-[#0E254B]">
                            {physicalReceivedCount} of {PHYSICAL_REQUIREMENTS.length} received
                        </span>
                    </div>
                    <div className="divide-y divide-slate-100">
                        {PHYSICAL_REQUIREMENTS.map((item, index) => {
                            const doc = documentMap[item.key];
                            const meta = physicalMeta(doc);
                            const needsAction = NEEDS_ACTION.has(doc?.document_status);
                            const history = doc ? verificationMap[doc.id] : [];
                            const remark = needsAction ? latestRemark(history, doc) : '';
                            const isVerified = doc?.document_status === 'verified';
                            return (
                                <div key={item.key} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                                    <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                                        isVerified ? 'bg-emerald-500 text-white' : needsAction ? 'bg-orange-500 text-white' : doc ? 'bg-[#0E254B] text-white' : 'bg-slate-100 text-slate-500'
                                    }`}>
                                        {isVerified ? (
                                            <Icon path={ICONS.check} className="h-3.5 w-3.5" strokeWidth={3} />
                                        ) : needsAction ? (
                                            <Icon path={ICONS.alert} className="h-3.5 w-3.5" />
                                        ) : (
                                            index + 1
                                        )}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                            <p className="text-[13px] font-semibold leading-snug text-slate-800">{item.label}</p>
                                            <StatusChip label={meta.label} cls={meta.cls} />
                                        </div>
                                        {doc && (
                                            <p className="mt-1 text-[11px] text-slate-400">
                                                {isVerified && doc.verified_at
                                                    ? `Verified ${formatDate(doc.verified_at)}`
                                                    : doc.received_at
                                                        ? `Received at NEAP Office ${formatDate(doc.received_at)}`
                                                        : `Recorded ${formatDate(doc.submitted_at)}`}
                                            </p>
                                        )}
                                        {needsAction && (
                                            <div className="mt-1.5 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-2 text-[12px] leading-relaxed text-orange-800">
                                                {remark && (
                                                    <p className="text-orange-900">“{remark}” <span className="block text-[11px] font-semibold text-orange-700">— NEAP Staff</span></p>
                                                )}
                                                <p>{correctionGuidance('in_person')}</p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </section>

                <p className="flex items-start gap-1.5 px-1 text-[11.5px] leading-relaxed text-slate-400">
                    <Icon path={ICONS.location} className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    NEAP Office, Municipal Hall, Santiago, Naujan · Monday–Friday, 8:00 AM–5:00 PM. NEAP Staff verify every submission before it is marked Verified.
                </p>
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
                        ) : !isWaitlisted && ONLINE_REQUIREMENTS[previewDoc.document_type] ? (
                            <div className="flex flex-col items-center gap-1 sm:items-end">
                                {ONLINE_REQUIREMENTS[previewDoc.document_type].via === 'gallery' ? (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const key = previewDoc.document_type;
                                            setPreviewDoc(null);
                                            chooseFromGallery(key);
                                        }}
                                        className={BTN_PRIMARY}
                                    >
                                        <Icon path={ICONS.upload} className="h-4 w-4" />
                                        Replace image
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const target = previewDoc;
                                            setPreviewDoc(null);
                                            setCaptureFor({ key: target.document_type, ...ONLINE_REQUIREMENTS[target.document_type] });
                                        }}
                                        className={BTN_PRIMARY}
                                    >
                                        <Icon path={ICONS.camera} className="h-4 w-4" />
                                        Retake with camera
                                    </button>
                                )}
                                <span className="text-[10.5px] font-semibold text-slate-400">You can replace it until NEAP Staff verifies it.</span>
                            </div>
                        ) : null
                    }
                />
            )}
        </StudentLayout>
    );
}
