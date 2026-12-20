import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import StaffLayout from '@/layouts/StaffLayout';
import { useAuth } from '@/context/AuthContext';
import {
    fetchApplicantsByUser,
    fetchCaptureSessions,
    fetchDocumentRows,
    fetchDocumentVersions,
    fetchStaffApplications,
    fetchVerifications,
    isFaceToFaceDocument,
    recordDocumentDecision,
    reopenDocument,
    rpcErrorMessage,
} from '@/lib/data';
import { visionFromSession } from '@/lib/documentVision';
import DocumentScreening, { screeningDefaults } from '@/components/DocumentScreening';
import { documentLabel } from '@/constants/scholarship';
import { DOCUMENT_STATUS, formatDateTime } from '@/lib/format';
import { useRouteSearch } from '@/lib/useRouteSearch';
import { Icon, ICONS } from '@/components/icons';
import { RecordCard } from '@/components/RecordCard';
import { EmptyState, StatusChip } from '@/components/ui';
import Modal from '@/components/Modal';
import { DocumentViewer } from '@/components/DocumentPreviewModal';
import PageSkeleton from '@/components/PageSkeleton';
import Pagination from '@/components/Pagination';
import { FormError, PrimaryButton, SecondaryButton, SuccessNote, Textarea } from '@/components/Form';
import { useStaffCapabilities } from './useCapabilities';

const PAGE_SIZE = 12;

function describeDocumentError(error, fallback) {
    let text = rpcErrorMessage(error, fallback);
    if (error?.details?.use === 'reopen_document') {
        text = `${text} Reopen the document before recording a new decision.`;
    }
    return text;
}

const STATUS_FILTERS = [
    { value: '', label: 'All' },
    { value: 'pending', label: 'Pending' },
    { value: 'verified', label: 'Verified' },
    { value: 'for_correction', label: 'For correction' },
    { value: 'rejected', label: 'Rejected' },
];

const DECISIONS = [
    { value: 'verified', label: 'Verified' },
    { value: 'for_correction', label: 'For correction' },
    { value: 'rejected', label: 'Rejected' },
];

const DECISION_HINTS = {
    verified: 'Accept the document. It is locked from student edits once verified.',
    for_correction: 'Return the document to the student with instructions on what to correct. Remarks are required.',
    rejected: 'Reject the document. State the reason clearly — remarks are required.',
};

const F2F_DECISION_HINTS = {
    verified: 'Accept the physical document on file and lock it.',
    for_correction: 'Ask the student to bring the corrected document to the NEAP Office. Remarks are required.',
    rejected: 'The physical document is invalid or does not meet the requirement. State the reason — remarks are required.',
};

const DECISION_TONES = {
    verified: {
        active: 'border-emerald-600 bg-emerald-600 text-white shadow-sm',
        idle: 'border-slate-200 bg-white text-slate-600 hover:border-emerald-400 hover:text-emerald-700',
    },
    for_correction: {
        active: 'border-orange-500 bg-orange-500 text-white shadow-sm',
        idle: 'border-slate-200 bg-white text-slate-600 hover:border-orange-400 hover:text-orange-700',
    },
    rejected: {
        active: 'border-red-600 bg-red-600 text-white shadow-sm',
        idle: 'border-slate-200 bg-white text-slate-600 hover:border-red-400 hover:text-red-700',
    },
};

const SUPERSEDED_CHIP = { label: 'Superseded', cls: 'bg-slate-100 text-slate-600 ring-slate-200' };

const VERIFICATION_CHIP = {
    verified: DOCUMENT_STATUS.verified,
    for_correction: DOCUMENT_STATUS.for_correction,
    rejected: DOCUMENT_STATUS.rejected,
    investigation: { label: 'Under investigation', cls: 'bg-blue-50 text-blue-700 ring-blue-200' },
};

function isPending(doc) {
    return doc.document_status === 'submitted' || doc.document_status === 'under_verification';
}

function decisionChip(doc) {
    if (isPending(doc)) return DOCUMENT_STATUS.submitted;
    return DOCUMENT_STATUS[doc.document_status] ?? DOCUMENT_STATUS.submitted;
}

/** Single status-appropriate row action for a document. */
function actionFor(doc, allowReview = true) {
    if (isPending(doc)) {
        return allowReview
            ? { mode: 'review', label: 'Review', primary: true }
            : { mode: 'details', label: 'View Details', primary: false };
    }
    if (doc.document_status === 'verified') return { mode: 'details', label: 'View Details', primary: false };
    if (doc.document_status === 'for_correction') return { mode: 'details', label: 'View Remarks', primary: false };
    if (doc.document_status === 'rejected') return { mode: 'details', label: 'View Decision', primary: false };
    return { mode: 'details', label: 'View Details', primary: false };
}

function decisionHint(decision, faceToFace) {
    return (faceToFace ? F2F_DECISION_HINTS : DECISION_HINTS)[decision] ?? '';
}

function statusLabel(status) {
    return VERIFICATION_CHIP[status]?.label ?? String(status ?? '').replace(/_/g, ' ');
}

/**
 * The guardian ID is captured as one three-step flow split over two document
 * rows: parent_id (front and back) and guardian_selfie (step 3).
 */
function guardianStepLabel(documentType) {
    if (documentType === 'parent_id') return 'Guardian ID · steps 1–2 (front and back)';
    if (documentType === 'guardian_selfie') return 'Guardian ID · step 3 selfie';
    return '';
}

function MetaItem({ label, value, mono = false }) {
    return (
        <div className="min-w-0">
            <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</dt>
            <dd className={`mt-0.5 truncate text-[12.5px] font-semibold text-slate-800 ${mono ? 'font-mono text-[12px]' : ''}`}>
                {value ?? '—'}
            </dd>
        </div>
    );
}

export default function StaffDocuments() {
    const { user } = useAuth();
    const { can, loading: capabilitiesLoading } = useStaffCapabilities();
    const canVerify = can('document.verify');
    const canReopen = can('document.reopen');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [documents, setDocuments] = useState([]);
    const [sessions, setSessions] = useState([]);
    const [applications, setApplications] = useState([]);
    const [applicants, setApplicants] = useState({});
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('');
    const [type, setType] = useState('');
    useRouteSearch((term) => setSearch(term));
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [page, setPage] = useState(1);

    const [modalDoc, setModalDoc] = useState(null);
    const [modalMode, setModalMode] = useState('review');
    const [reviewForm, setReviewForm] = useState({ decision: 'verified', remarks: '' });
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState('');
    const [actionError, setActionError] = useState('');
    const [versions, setVersions] = useState([]);
    const [history, setHistory] = useState([]);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [historyError, setHistoryError] = useState('');
    const [selectedVersionId, setSelectedVersionId] = useState(null);
    const [reopenReason, setReopenReason] = useState('');
    const [reopenError, setReopenError] = useState('');
    const [reopening, setReopening] = useState(false);
    const modalIdRef = useRef(null);

    async function loadQueue() {
        const [docs, apps] = await Promise.all([fetchDocumentRows(), fetchStaffApplications()]);
        // Documents of archived applications leave the verification queue.
        const activeApps = apps.filter((app) => !app.is_archived);
        const activeAppIds = new Set(activeApps.map((app) => app.id));
        const activeDocs = docs.filter((doc) => activeAppIds.has(doc.application_id));
        setDocuments(activeDocs);
        setApplications(activeApps);
        const userIds = [...new Set(activeApps.map((app) => app.user_id))];
        const [people, captureSessions] = await Promise.all([
            fetchApplicantsByUser(userIds),
            fetchCaptureSessions(activeDocs.map((doc) => doc.id)).catch(() => []),
        ]);
        setApplicants(people);
        setSessions(captureSessions);
    }

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                await loadQueue();
            } catch (loadError) {
                if (active) setError(loadError.message);
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, []);

    useEffect(
        () => () => {
            modalIdRef.current = null;
        },
        []
    );

    const appById = useMemo(() => Object.fromEntries(applications.map((app) => [app.id, app])), [applications]);

    const sessionMap = useMemo(() => {
        const map = {};
        [...sessions]
            .sort((a, b) => (b.id ?? 0) - (a.id ?? 0))
            .forEach((row) => {
                if (row.document_id && !map[row.document_id]) map[row.document_id] = row;
            });
        return map;
    }, [sessions]);

    const visionFor = (doc) => visionFromSession(doc ? sessionMap[doc.id] : null);

    const studentFor = (doc) => {
        const app = appById[doc.application_id];
        if (!app) return { name: '—', reference: '—', isRenewal: false };
        const applicant = applicants[app.user_id];
        const name = applicant
            ? `${applicant.last_name}, ${applicant.given_name}${applicant.middle_name ? ` ${applicant.middle_name}` : ''}`
            : app.student?.full_name ?? '—';
        return { name, reference: app.reference_no, isRenewal: app.application_type === 'renewal', application: app };
    };

    const counts = useMemo(() => {
        const base = { all: documents.length, pending: 0, verified: 0, for_correction: 0, rejected: 0 };
        documents.forEach((doc) => {
            if (isPending(doc)) base.pending += 1;
            else if (base[doc.document_status] !== undefined) base[doc.document_status] += 1;
        });
        return base;
    }, [documents]);

    const filtered = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return documents.filter((doc) => {
            if (status === 'pending' && !isPending(doc)) return false;
            if (status && status !== 'pending' && doc.document_status !== status) return false;
            const { name, reference, isRenewal } = studentFor(doc);
            if (type && (type === 'renewal') !== isRenewal) return false;
            if (!needle) return true;
            return (
                name.toLowerCase().includes(needle) ||
                (reference ?? '').toLowerCase().includes(needle) ||
                documentLabel(doc.document_type, isRenewal).toLowerCase().includes(needle)
            );
        });
    }, [documents, search, status, type, appById, applicants]);

    useEffect(() => {
        setPage(1);
    }, [search, status, type]);

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const paged = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    const activeVersion = useMemo(() => {
        if (!versions.length) return null;
        const currentNumber = modalDoc?.current_version ?? 1;
        return versions.find((version) => version.version_number === currentNumber) ?? versions[0];
    }, [versions, modalDoc]);

    const selectedVersion = useMemo(
        () => versions.find((version) => version.id === selectedVersionId) ?? activeVersion,
        [versions, selectedVersionId, activeVersion]
    );

    const orderedHistory = useMemo(() => [...history].reverse(), [history]);

    const activeFilters = [search, status, type].filter(Boolean).length;

    async function loadDocumentRecord(docId, seedDoc = null) {
        setHistoryLoading(true);
        setHistoryError('');
        try {
            const [versionRows, historyRows] = await Promise.all([
                fetchDocumentVersions([docId]).catch((versionError) => {
                    if (modalIdRef.current === docId) setHistoryError(versionError.message);
                    return [];
                }),
                fetchVerifications([docId]).catch((historyError) => {
                    if (modalIdRef.current === docId) setHistoryError(historyError.message);
                    return [];
                }),
            ]);
            if (modalIdRef.current !== docId) return;
            setVersions(versionRows);
            setHistory(historyRows);
            const currentNumber = seedDoc?.current_version ?? 1;
            const active = versionRows.find((version) => version.version_number === currentNumber) ?? versionRows[0];
            setSelectedVersionId(active?.id ?? null);
        } finally {
            if (modalIdRef.current === docId) setHistoryLoading(false);
        }
    }

    async function openDocument(doc, mode) {
        modalIdRef.current = doc.id;
        const safeMode = mode === 'review' && !canVerify ? 'details' : mode;
        setModalDoc(doc);
        setModalMode(safeMode);
        setActionError('');
        setReopenReason('');
        setReopenError('');
        setVersions([]);
        setHistory([]);
        setHistoryError('');
        setSelectedVersionId(null);
        setReviewForm({
            decision: isPending(doc)
                ? 'verified'
                : ['verified', 'for_correction', 'rejected'].includes(doc.document_status)
                  ? doc.document_status
                  : 'verified',
            remarks: doc.remarks ?? '',
        });
        await loadDocumentRecord(doc.id, doc);
    }

    function closeModal() {
        modalIdRef.current = null;
        setModalDoc(null);
        setActionError('');
        setReopenReason('');
        setReopenError('');
        setSelectedVersionId(null);
    }

    function startReverify() {
        if (!modalDoc) return;
        setModalMode('review');
        setActionError('');
        setSelectedVersionId(activeVersion?.id ?? null);
        setReviewForm({
            decision: ['verified', 'for_correction', 'rejected'].includes(modalDoc.document_status)
                ? modalDoc.document_status
                : 'verified',
            remarks: modalDoc.remarks ?? '',
        });
    }

    async function submitDecision(event) {
        event.preventDefault();
        if (!modalDoc || !user) return;
        if (!canVerify) {
            setActionError('You do not have permission to verify documents.');
            return;
        }
        const remarks = reviewForm.remarks.trim();
        if (reviewForm.decision === 'for_correction' && !remarks) {
            setActionError('Enter remarks explaining what the student must correct.');
            return;
        }
        if (reviewForm.decision === 'rejected' && !remarks) {
            setActionError('Enter the reason for rejecting this document.');
            return;
        }

        setSaving(true);
        setActionError('');
        const docId = modalDoc.id;
        try {
            const faceToFace = isFaceToFaceDocument(modalDoc);
            const defaults = faceToFace ? null : screeningDefaults(visionFor(modalDoc), modalDoc);
            const updated = await recordDocumentDecision({
                document: modalDoc,
                decision: reviewForm.decision,
                remarks,
                staffId: user.id,
                versionId: activeVersion?.id ?? null,
                cameraSecurityStatus: defaults?.camera ?? null,
                authenticityAssessment: defaults?.authenticity ?? null,
            });
            const merged = { ...modalDoc, ...updated };
            setDocuments((prev) => prev.map((doc) => (doc.id === merged.id ? { ...doc, ...merged } : doc)));
            if (modalIdRef.current === docId) {
                setModalDoc(merged);
                setModalMode('details');
                setMessage(
                    `${documentLabel(merged.document_type, studentFor(merged).isRenewal)} marked ${reviewForm.decision.replace(/_/g, ' ')}.`
                );
            }
            await loadDocumentRecord(docId, merged);
            await loadQueue().catch(() => {});
        } catch (saveError) {
            setActionError(describeDocumentError(saveError, 'Could not save the document decision.'));
            await loadQueue().catch(() => {});
            await loadDocumentRecord(docId, modalDoc).catch(() => {});
        } finally {
            setSaving(false);
        }
    }

    async function submitReopen() {
        if (!modalDoc || !canReopen) return;
        const reason = reopenReason.trim();
        if (!reason) {
            setReopenError('Enter a reason for reopening this document.');
            return;
        }
        setReopening(true);
        setReopenError('');
        const docId = modalDoc.id;
        try {
            const updated = await reopenDocument(docId, reason, 'under_verification');
            const merged = { ...modalDoc, ...(updated ?? {}), document_status: updated?.document_status ?? 'under_verification', locked_at: updated?.locked_at ?? null };
            setDocuments((prev) => prev.map((doc) => (doc.id === merged.id ? { ...doc, ...merged } : doc)));
            if (modalIdRef.current === docId) {
                const label = documentLabel(merged.document_type, studentFor(merged).isRenewal);
                setModalDoc(merged);
                setReopenReason('');
                setMessage(`${label} reopened for verification.`);
                setReviewForm({ decision: 'verified', remarks: '' });
                setActionError('');
                setModalMode('review');
            }
            await loadDocumentRecord(docId, merged);
            await loadQueue().catch(() => {});
        } catch (reopenFailure) {
            setReopenError(describeDocumentError(reopenFailure, 'Could not reopen the document.'));
            await loadQueue().catch(() => {});
        } finally {
            setReopening(false);
        }
    }

    if (loading) {
        return (
            <StaffLayout title="Document Verification" subtitle="Review documents captured by students.">
                <PageSkeleton rows={5} />
            </StaffLayout>
        );
    }

    const stats = [
        { label: 'Awaiting review', value: counts.pending, icon: ICONS.eye, iconCls: 'text-[#9A6A10]' },
        { label: 'Verified', value: counts.verified, icon: ICONS.check, iconCls: 'text-[#2F7D4F]' },
        { label: 'For correction', value: counts.for_correction, icon: ICONS.alert, iconCls: 'text-[#C2701E]' },
        { label: 'Rejected', value: counts.rejected, icon: ICONS.x, iconCls: 'text-[#B83A3A]' },
        { label: 'Total documents', value: counts.all, icon: ICONS.doc, iconCls: 'text-[#10294F]' },
    ];

    const modalStudent = modalDoc ? studentFor(modalDoc) : null;
    const modalLabel = modalDoc ? documentLabel(modalDoc.document_type, modalStudent.isRenewal) : '';
    const modalFaceToFace = modalDoc ? isFaceToFaceDocument(modalDoc) : false;
    const latestRecorded = orderedHistory[0] ?? null;
    const remarksRequired = reviewForm.decision !== 'verified';
    const modalNeedsReopen = Boolean(modalDoc) && (modalDoc.document_status === 'verified' || Boolean(modalDoc.locked_at));

    const versionChipFor = (version) => {
        if (!version) return { ...SUPERSEDED_CHIP, active: false };
        if (version.id === activeVersion?.id) {
            const chip = decisionChip(modalDoc);
            return { label: chip.label, cls: chip.cls, active: true };
        }
        const matched = orderedHistory.find((row) => row.version_id === version.id);
        if (matched && VERIFICATION_CHIP[matched.verification_status]) {
            return { ...VERIFICATION_CHIP[matched.verification_status], active: false };
        }
        if (version.version_status && version.version_status !== 'submitted' && VERIFICATION_CHIP[version.version_status]) {
            return { ...VERIFICATION_CHIP[version.version_status], active: false };
        }
        return { ...SUPERSEDED_CHIP, active: false };
    };

    const versionNumberFor = (versionRowId) => {
        if (!versionRowId) return null;
        return versions.find((version) => version.id === versionRowId)?.version_number ?? null;
    };

    const rowActionClass = (primary) =>
        primary
            ? 'inline-flex items-center justify-center rounded-lg bg-[#0E254B] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#143D73]'
            : 'inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]';

    return (
        <StaffLayout
            title="Document Verification"
            subtitle="Document-only queue: verify each camera-captured requirement here. Accept, evaluate or approve a whole application in Applications."
        >
            <div className="panel-table-page w-full space-y-4">
                <FormError>{error}</FormError>
                {message && <SuccessNote>{message}</SuccessNote>}
                {!capabilitiesLoading && !canVerify && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[12px] leading-relaxed text-slate-600">
                        <Icon path={ICONS.eye} className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        <span>
                            You have read-only access to the document queue. Recording verification decisions requires the
                            document-verify capability{canReopen ? '' : ', and reopening verified documents requires the reopen capability'} —
                            ask an administrator if you need to take action.
                        </span>
                    </div>
                )}

                {/* Same plain metric cards as the Staff Dashboard: flat white, hairline border, navy value, quiet icon. */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                    {stats.map((stat) => (
                        <div
                            key={stat.label}
                            className="flex min-h-[88px] flex-col justify-between rounded-xl border border-[#DDE3EC] bg-white px-4 py-3.5 shadow-[0_1px_2px_rgba(16,41,79,0.04)] sm:min-h-[96px]"
                        >
                            <div className="flex items-start justify-between gap-2">
                                <p className="text-[11.5px] font-semibold leading-snug text-[#718096]">{stat.label}</p>
                                <Icon path={stat.icon} className={`mt-0.5 h-4 w-4 shrink-0 ${stat.iconCls}`} />
                            </div>
                            <p className="mt-2 text-[22px] font-bold leading-none tracking-tight text-[#10294F] tabular-nums sm:text-[24px]">
                                {stat.value}
                            </p>
                        </div>
                    ))}
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                    <div className="flex items-center gap-2">
                        <div className="relative min-w-0 flex-1">
                            <Icon path={ICONS.search} className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Search student, reference no, document…"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-700 focus:border-[#0E254B] focus:outline-none focus:ring-2 focus:ring-[#0E254B]/20"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={() => setFiltersOpen((open) => !open)}
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                                activeFilters > 1 || filtersOpen
                                    ? 'border-[#0E254B] bg-[#0E254B] text-white'
                                    : 'border-slate-200 text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                            }`}
                        >
                            <Icon path={ICONS.filter} className="h-4 w-4" />
                            Filters
                            {activeFilters > 1 && (
                                <span className="rounded-full bg-white/20 px-1.5 text-[10px]">{activeFilters - 1}</span>
                            )}
                        </button>
                    </div>

                    {filtersOpen && (
                        <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                            <div className="flex flex-wrap gap-2">
                                {STATUS_FILTERS.map((filter) => (
                                    <button
                                        key={filter.value}
                                        type="button"
                                        onClick={() => setStatus(filter.value)}
                                        className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                                            status === filter.value
                                                ? 'bg-[#0E254B] text-white'
                                                : 'border border-slate-200 bg-white text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                                        }`}
                                    >
                                        {filter.label}
                                    </button>
                                ))}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <select
                                    value={type}
                                    onChange={(event) => setType(event.target.value)}
                                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600 focus:border-[#0E254B] focus:outline-none focus:ring-2 focus:ring-[#0E254B]/20"
                                >
                                    <option value="">All application types</option>
                                    <option value="new">New applications</option>
                                    <option value="renewal">Renewals</option>
                                </select>
                                {activeFilters > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSearch('');
                                            setStatus('');
                                            setType('');
                                        }}
                                        className="text-xs font-semibold text-slate-500 underline-offset-2 hover:text-[#0E254B] hover:underline"
                                    >
                                        Clear filters
                                    </button>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                {filtered.length === 0 ? (
                    <EmptyState
                        title="No documents match"
                        message="Once students capture their requirements, their documents appear here for verification."
                        icon={<Icon path={ICONS.shield} className="h-5 w-5" />}
                    />
                ) : (
                    <>
                        <div className="space-y-3 md:hidden">
                            {paged.map((doc) => {
                                const student = studentFor(doc);
                                const chip = decisionChip(doc);
                                const faceToFace = isFaceToFaceDocument(doc);
                                const action = actionFor(doc, canVerify);
                                const versionCount = doc.current_version ?? 1;
                                return (
                                    <RecordCard
                                        key={doc.id}
                                        code={student.reference}
                                        codeIcon="document"
                                        status={chip.label}
                                        statusClass={chip.cls}
                                        title={documentLabel(doc.document_type, student.isRenewal)}
                                        subtitle={`${student.name}${student.isRenewal ? ' · Renewal' : ''}`}
                                        meta={[
                                            faceToFace
                                                ? { icon: 'calendar', text: doc.received_at ? `Received in person ${formatDateTime(doc.received_at)}` : 'Received in person (F2F)' }
                                                : { icon: 'calendar', text: doc.submitted_at ? `Submitted ${formatDateTime(doc.submitted_at)}` : 'Not yet submitted' },
                                            !faceToFace && versionCount
                                                ? { icon: 'clock', text: versionCount > 1 ? `Version ${versionCount} · ${versionCount - 1} earlier version${versionCount - 1 === 1 ? '' : 's'} on file` : 'Version 1' }
                                                : null,
                                            faceToFace ? { icon: 'document', text: 'Face-to-face · no camera screening' } : null,
                                            guardianStepLabel(doc.document_type) ? { icon: 'document', text: guardianStepLabel(doc.document_type) } : null,
                                            doc.document_status === 'for_correction' && doc.remarks
                                                ? { icon: 'document', text: `Remarks: ${doc.remarks}` }
                                                : null,
                                            doc.document_status === 'rejected' && doc.remarks
                                                ? { icon: 'document', text: `Reason: ${doc.remarks}` }
                                                : null,
                                        ]}
                                        actions={
                                            <button
                                                type="button"
                                                onClick={() => openDocument(doc, action.mode)}
                                                className={`w-full ${rowActionClass(action.primary)}`}
                                            >
                                                {action.label}
                                            </button>
                                        }
                                    />
                                );
                            })}
                        </div>

                        <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
                            <div className="overflow-x-auto">
                                <table className="data-table w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 bg-slate-50">
                                            {['Document', 'Student', 'Reference', 'Version', 'Submitted', 'Status', 'Actions'].map((heading) => (
                                                <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">{heading}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {paged.map((doc) => {
                                            const student = studentFor(doc);
                                            const chip = decisionChip(doc);
                                            const faceToFace = isFaceToFaceDocument(doc);
                                            const action = actionFor(doc, canVerify);
                                            const versionCount = doc.current_version ?? 1;
                                            return (
                                                <tr key={doc.id} className="transition-colors hover:bg-slate-50">
                                                    <td data-label="Document" className="px-5 py-3">
                                                        <p className="font-semibold text-slate-800">{documentLabel(doc.document_type, student.isRenewal)}</p>
                                                        <p className="text-[11px] text-slate-400">
                                                            {[guardianStepLabel(doc.document_type), faceToFace ? 'Received in person (F2F)' : null, student.isRenewal ? 'Semester renewal' : 'New application'].filter(Boolean).join(' · ')}
                                                        </p>
                                                    </td>
                                                    <td data-label="Student" className="px-5 py-3 font-medium text-slate-700">{student.name}</td>
                                                    <td data-label="Reference" className="px-5 py-3 font-mono text-xs text-slate-600">{student.reference}</td>
                                                    <td data-label="Version" className="px-5 py-3 text-xs text-slate-500">
                                                        {faceToFace ? (
                                                            'F2F'
                                                        ) : (
                                                            <div>
                                                                <span className="font-semibold text-slate-700">v{versionCount}</span>
                                                                {versionCount > 1 && (
                                                                    <span className="mt-0.5 block text-[11px] text-slate-400">
                                                                        {versionCount - 1} earlier version{versionCount - 1 === 1 ? '' : 's'}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td data-label="Submitted" className="px-5 py-3 text-xs text-slate-500">{formatDateTime(faceToFace ? doc.received_at ?? doc.submitted_at : doc.submitted_at)}</td>
                                                    <td data-label="Status" className="px-5 py-3">
                                                        <div className="flex flex-col items-start gap-1">
                                                            <StatusChip label={chip.label} cls={chip.cls} />
                                                            {['for_correction', 'rejected'].includes(doc.document_status) && doc.remarks && (
                                                                <p className="line-clamp-2 max-w-[210px] text-[11px] leading-snug text-slate-500" title={doc.remarks}>
                                                                    {doc.document_status === 'rejected' ? 'Reason: ' : 'Remarks: '}
                                                                    {doc.remarks}
                                                                </p>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td data-label="Actions" className="px-5 py-3">
                                                        <button
                                                            type="button"
                                                            onClick={() => openDocument(doc, action.mode)}
                                                            className={rowActionClass(action.primary)}
                                                        >
                                                            {action.label}
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                            <Pagination
                                page={currentPage}
                                pageSize={PAGE_SIZE}
                                total={filtered.length}
                                onPageChange={setPage}
                                noun="document"
                                extra={`${counts.pending} pending · ${counts.verified} verified`}
                            />
                        </div>
                    </>
                )}
            </div>

            <Modal
                open={Boolean(modalDoc)}
                onClose={closeModal}
                title={modalMode === 'review' ? 'Review document' : 'Document details'}
                subtitle={modalDoc ? `${modalLabel} · ${modalStudent.name}` : ''}
                maxWidth="max-w-5xl"
            >
                {modalDoc && (
                    <div className="space-y-4">
                        <dl className="grid gap-x-4 gap-y-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 sm:grid-cols-2 lg:grid-cols-4">
                            <MetaItem label="Document" value={modalLabel} />
                            <MetaItem label="Student" value={modalStudent.name} />
                            <MetaItem label="Application reference" value={modalStudent.reference} mono />
                            <MetaItem
                                label="Upload version"
                                value={
                                    modalFaceToFace
                                        ? 'Physical document (F2F)'
                                        : `Version ${modalDoc.current_version ?? 1}${versions.length > 1 ? ` of ${versions.length}` : ''}`
                                }
                            />
                        </dl>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[11px] leading-relaxed text-slate-400">
                                Every decision is recorded in the verification history and the audit log.
                            </p>
                            <Link
                                to={`/staff/applications/${modalDoc.application_id}`}
                                className="text-xs font-bold text-[#0E254B] hover:underline"
                            >
                                Open full application →
                            </Link>
                        </div>

                        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
                            <div className="min-w-0 space-y-2">
                                {modalFaceToFace ? (
                                    <div className="rounded-xl border border-blue-100 bg-blue-50 px-3.5 py-3 text-[12px] font-medium leading-relaxed text-blue-800">
                                        Physical document received in person at the NEAP Office
                                        {modalDoc.received_at ? ` on ${formatDateTime(modalDoc.received_at)}` : ''}. Check the paper
                                        copy on file before deciding — camera screening and file versions do not apply.
                                    </div>
                                ) : (
                                    <>
                                        <DocumentViewer
                                            filePath={selectedVersion?.file_path ?? modalDoc.file_path}
                                            fileType={selectedVersion?.file_type ?? modalDoc.file_type}
                                            fileName={selectedVersion?.original_filename ?? modalDoc.original_filename ?? modalDoc.file_name}
                                            title={modalLabel}
                                            heightClass="h-[38dvh] min-h-[240px] sm:h-[46dvh]"
                                            emptyLabel="No file was captured for this document."
                                        />
                                        {activeVersion && selectedVersion && selectedVersion.id !== activeVersion.id && (
                                            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold leading-snug text-amber-800">
                                                Viewing version {selectedVersion.version_number}, which is no longer the active
                                                version. The student's active file is version {activeVersion.version_number}.
                                            </p>
                                        )}
                                    </>
                                )}
                                {guardianStepLabel(modalDoc.document_type) && (
                                    <p className="rounded-xl border border-blue-100 bg-blue-50 px-3 py-2 text-[11px] font-medium leading-relaxed text-blue-800">
                                        {modalDoc.document_type === 'parent_id'
                                            ? 'Guardian ID steps 1–2: this one file holds the front and back of the same card. The step 3 selfie is verified as a separate document.'
                                            : 'Guardian ID step 3: the parent or guardian holding the same ID. Compare the face and ID details with the front-and-back capture.'}
                                    </p>
                                )}
                            </div>

                            <div className="min-w-0 space-y-3">
                                <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <p className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">Current status</p>
                                        <StatusChip label={decisionChip(modalDoc).label} cls={decisionChip(modalDoc).cls} />
                                    </div>
                                    {latestRecorded ? (
                                        <div className="mt-2 space-y-1.5 text-[11.5px] leading-relaxed text-slate-600">
                                            <p>
                                                Recorded by{' '}
                                                <strong className="text-slate-800">
                                                    {latestRecorded.verifier?.full_name ?? (latestRecorded.verified_by ? 'NEAP Staff' : 'Unrecorded')}
                                                </strong>{' '}
                                                · {formatDateTime(latestRecorded.verification_date ?? latestRecorded.created_at)}
                                            </p>
                                            {latestRecorded.verification_remarks ? (
                                                <p className="rounded-lg bg-slate-50 px-2.5 py-2 text-slate-700">{latestRecorded.verification_remarks}</p>
                                            ) : null}
                                            {modalDoc.document_status === 'verified' && modalDoc.locked_at && (
                                                <p className="text-[11px] font-semibold text-emerald-700">
                                                    Protected from student modification since {formatDateTime(modalDoc.locked_at)}.
                                                </p>
                                            )}
                                        </div>
                                    ) : (
                                        <p className="mt-2 text-[11.5px] leading-relaxed text-slate-500">
                                            No decision recorded yet. Waiting for staff verification.
                                        </p>
                                    )}
                                </div>

                                {!modalFaceToFace && (
                                    <DocumentScreening
                                        vision={visionFor(modalDoc)}
                                        emptyLabel="No automatic screening was recorded for this capture. Review the file manually."
                                    />
                                )}

                                {modalMode === 'review' && canVerify ? (
                                    <form onSubmit={submitDecision} className="space-y-3">
                                        <div>
                                            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                                Verification decision <span className="text-red-500">*</span>
                                            </p>
                                            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Decision">
                                                {DECISIONS.map((option) => {
                                                    const selected = reviewForm.decision === option.value;
                                                    const tone = DECISION_TONES[option.value];
                                                    return (
                                                        <button
                                                            key={option.value}
                                                            type="button"
                                                            role="radio"
                                                            aria-checked={selected}
                                                            onClick={() => {
                                                                setReviewForm((prev) => ({ ...prev, decision: option.value }));
                                                                setActionError('');
                                                            }}
                                                            className={`min-w-[100px] flex-1 rounded-xl border px-3 py-2.5 text-sm font-bold transition-colors ${selected ? tone.active : tone.idle}`}
                                                        >
                                                            {option.label}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                            <p className="mt-2 text-[11.5px] leading-relaxed text-slate-500">
                                                {decisionHint(reviewForm.decision, modalFaceToFace)}
                                            </p>
                                        </div>

                                        <label className="block">
                                            <span className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                                Remarks
                                                {remarksRequired ? (
                                                    <span className="text-red-500">* required</span>
                                                ) : (
                                                    <span className="font-medium normal-case tracking-normal text-slate-400">(visible to the student)</span>
                                                )}
                                            </span>
                                            <Textarea
                                                value={reviewForm.remarks}
                                                onChange={(event) => {
                                                    setReviewForm((prev) => ({ ...prev, remarks: event.target.value }));
                                                    if (actionError) setActionError('');
                                                }}
                                                rows={3}
                                                aria-required={remarksRequired}
                                                placeholder={
                                                    reviewForm.decision === 'for_correction'
                                                        ? modalFaceToFace
                                                            ? 'State what the student must bring or correct at the NEAP Office…'
                                                            : 'State clearly what the student must correct or recapture…'
                                                        : reviewForm.decision === 'rejected'
                                                          ? 'State the reason this document is rejected…'
                                                          : modalFaceToFace
                                                            ? 'Optional note about the physical document on file…'
                                                            : 'Optional note about this capture…'
                                                }
                                            />
                                        </label>

                                        <FormError>{actionError}</FormError>

                                        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                                            <SecondaryButton type="button" onClick={closeModal}>Cancel</SecondaryButton>
                                            <PrimaryButton type="submit" disabled={saving}>
                                                {saving ? 'Saving…' : 'Save decision'}
                                            </PrimaryButton>
                                        </div>
                                    </form>
                                ) : modalNeedsReopen ? (
                                    <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-3">
                                        <p className="text-[11.5px] leading-relaxed text-slate-500">
                                            This document is locked after verification. To record a different decision,
                                            reopen it first — the reopen and every later decision stay in the verification history.
                                        </p>
                                        {canReopen ? (
                                            <>
                                                <label className="block">
                                                    <span className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                                        Reason for reopening
                                                        <span className="text-red-500">* required</span>
                                                    </span>
                                                    <Textarea
                                                        value={reopenReason}
                                                        onChange={(event) => {
                                                            setReopenReason(event.target.value);
                                                            if (reopenError) setReopenError('');
                                                        }}
                                                        rows={3}
                                                        aria-required="true"
                                                        placeholder="State why this verified document needs to be reopened…"
                                                    />
                                                </label>
                                                <FormError>{reopenError}</FormError>
                                                <button
                                                    type="button"
                                                    onClick={submitReopen}
                                                    disabled={reopening}
                                                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#0E254B] px-3.5 py-2 text-[12px] font-bold text-white transition-colors hover:bg-[#143D73] disabled:cursor-not-allowed disabled:opacity-60"
                                                >
                                                    <Icon path={ICONS.refresh} className="h-4 w-4" />
                                                    {reopening ? 'Reopening…' : 'Reopen document'}
                                                </button>
                                            </>
                                        ) : (
                                            <p className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] leading-relaxed text-slate-500">
                                                Reopening a verified document requires the reopen-document capability. Ask a
                                                staff member or administrator who holds it.
                                            </p>
                                        )}
                                    </div>
                                ) : canVerify ? (
                                    <div className="space-y-2 rounded-xl border border-slate-200 bg-white px-3.5 py-3">
                                        <p className="text-[11.5px] leading-relaxed text-slate-500">
                                            Re-verification records a new decision for the active version. The previous decision
                                            stays in the verification history.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={startReverify}
                                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#0E254B] px-3.5 py-2 text-[12px] font-bold text-white transition-colors hover:bg-[#143D73]"
                                        >
                                            <Icon path={ICONS.refresh} className="h-4 w-4" /> Re-verify document
                                        </button>
                                    </div>
                                ) : (
                                    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
                                        <p className="text-[11.5px] leading-relaxed text-slate-500">
                                            You have read-only access. Recording a verification decision requires the
                                            document-verify capability.
                                        </p>
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="grid gap-4 lg:grid-cols-2">
                            <section className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
                                <div className="flex items-center justify-between gap-2">
                                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Document versions</h3>
                                    <span className="text-[11px] text-slate-400">
                                        {modalFaceToFace ? 'Physical document' : `${versions.length} uploaded`}
                                    </span>
                                </div>
                                {historyLoading ? (
                                    <p className="mt-2 animate-pulse text-[11.5px] font-semibold text-slate-400">Loading versions…</p>
                                ) : modalFaceToFace ? (
                                    <p className="mt-2 text-[11.5px] leading-relaxed text-slate-500">
                                        This physical document was received at the NEAP Office, so no uploaded file versions exist.
                                    </p>
                                ) : versions.length === 0 ? (
                                    <p className="mt-2 text-[11.5px] leading-relaxed text-slate-500">
                                        No version records were found for this document. The file shown above is the current upload.
                                    </p>
                                ) : (
                                    <ul className="mt-2 space-y-2">
                                        {versions.map((version) => {
                                            const chip = versionChipFor(version);
                                            const viewing = selectedVersion?.id === version.id;
                                            const isActive = version.id === activeVersion?.id;
                                            return (
                                                <li key={version.id}>
                                                    <button
                                                        type="button"
                                                        onClick={() => setSelectedVersionId(version.id)}
                                                        aria-pressed={viewing}
                                                        className={`w-full rounded-lg border px-3 py-2 text-left transition-colors ${
                                                            viewing
                                                                ? 'border-[#0E254B] bg-[#0E254B]/[0.04]'
                                                                : 'border-slate-200 bg-white hover:border-[#0E254B]/40'
                                                        }`}
                                                    >
                                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                                            <span className="text-[12px] font-bold text-slate-800">Version {version.version_number}</span>
                                                            <span className="flex flex-wrap items-center gap-1.5">
                                                                {isActive && (
                                                                    <span className="rounded-full bg-[#0E254B] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                                                                        Active version
                                                                    </span>
                                                                )}
                                                                <StatusChip label={chip.label} cls={chip.cls} dot={false} />
                                                            </span>
                                                        </div>
                                                        <p className="mt-0.5 text-[11px] text-slate-500">
                                                            Uploaded {formatDateTime(version.uploaded_at ?? version.created_at)}
                                                            {version.original_filename ? ` · ${version.original_filename}` : ''}
                                                        </p>
                                                        {viewing && (
                                                            <p className="mt-1 text-[10.5px] font-bold text-[#0E254B]">
                                                                {modalFaceToFace ? '' : 'Viewing this version in the preview above'}
                                                            </p>
                                                        )}
                                                    </button>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                                {historyError && (
                                    <p className="mt-2 text-[11px] leading-relaxed text-amber-700">{historyError}</p>
                                )}
                            </section>

                            <section className="rounded-xl border border-slate-200 bg-white px-3.5 py-3">
                                <div className="flex items-center justify-between gap-2">
                                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Verification history</h3>
                                    <span className="text-[11px] text-slate-400">{history.length} recorded</span>
                                </div>
                                {historyLoading ? (
                                    <p className="mt-2 animate-pulse text-[11.5px] font-semibold text-slate-400">Loading verification history…</p>
                                ) : orderedHistory.length === 0 ? (
                                    <p className="mt-2 text-[11.5px] leading-relaxed text-slate-500">
                                        No decisions recorded yet for this document.
                                    </p>
                                ) : (
                                    <ol className="mt-2 space-y-3">
                                        {orderedHistory.map((row, index) => {
                                            const previousRow = orderedHistory[index + 1] ?? null;
                                            const previousStatus = previousRow ? statusLabel(previousRow.verification_status) : 'Pending verification';
                                            const chip = VERIFICATION_CHIP[row.verification_status] ?? {
                                                label: statusLabel(row.verification_status),
                                                cls: 'bg-slate-100 text-slate-600 ring-slate-200',
                                            };
                                            const versionNumber = versionNumberFor(row.version_id);
                                            const staffName = row.verifier?.full_name ?? (row.verified_by ? 'NEAP Staff' : 'Unrecorded');
                                            return (
                                                <li key={row.id} className="relative border-l-2 border-slate-200 pl-3.5 last:border-l-2">
                                                    <span className="absolute -left-[5px] top-1.5 h-2 w-2 rounded-full bg-[#0E254B]" aria-hidden="true" />
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <StatusChip label={chip.label} cls={chip.cls} dot={false} />
                                                            <span className="text-[11px] text-slate-500">
                                                                from {previousStatus}
                                                            </span>
                                                        </div>
                                                        <span className="text-[11px] font-semibold text-slate-500">
                                                            {versionNumber ? `Version ${versionNumber}` : 'Version not recorded'}
                                                        </span>
                                                    </div>
                                                    <p className="mt-1 text-[11.5px] text-slate-600">
                                                        <strong className="font-semibold text-slate-800">{staffName}</strong> ·{' '}
                                                        {formatDateTime(row.verification_date ?? row.created_at)}
                                                    </p>
                                                    {row.verification_remarks ? (
                                                        <p className="mt-1 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-slate-700">
                                                            {row.verification_remarks}
                                                        </p>
                                                    ) : (
                                                        <p className="mt-1 text-[11px] italic text-slate-400">No remarks recorded.</p>
                                                    )}
                                                </li>
                                            );
                                        })}
                                    </ol>
                                )}
                            </section>
                        </div>
                    </div>
                )}
            </Modal>
        </StaffLayout>
    );
}
