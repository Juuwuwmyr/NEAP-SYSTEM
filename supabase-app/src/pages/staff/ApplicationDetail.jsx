import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import StaffLayout from '@/layouts/StaffLayout';
import { useAuth } from '@/context/AuthContext';
import { useStaffCapabilities } from './useCapabilities';
import {
    acceptApplication,
    assignApplication,
    closeWaitlistedApplication,
    endorseApplication,
    fetchApplicationById,
    fetchApplicationDecisions,
    fetchApplicationEvaluations,
    fetchCapableStaff,
    fetchCaptureSessions,
    fetchDocumentRequests,
    fetchDocuments,
    fetchEligibilityCriteria,
    fetchFullApplication,
    fetchVerifications,
    getNextWaitlistRank,
    isFaceToFaceDocument,
    promoteWaitlistedApplication,
    recordApplicationDecision,
    recordDocumentDecision,
    recordDocumentReceived,
    reopenDocument,
    requestDocument,
    resolveDocumentRequest,
    returnApplicationForCorrection,
    rpcErrorMessage,
    saveApplicationEvaluation,
} from '@/lib/data';
import { visionFromSession } from '@/lib/documentVision';
import DocumentScreening, { screeningDefaults } from '@/components/DocumentScreening';
import { documentLabel, onlineKeysFor, PHYSICAL_REQUIREMENTS } from '@/constants/scholarship';
import { APPLICATION_STATUS, DOCUMENT_STATUS, ELIGIBILITY_STATUS, formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { EmptyState, SectionCard, StatusChip } from '@/components/ui';
import Modal from '@/components/Modal';
import DocumentPreviewModal from '@/components/DocumentPreviewModal';
import PageSkeleton from '@/components/PageSkeleton';
import { Field, FormError, PrimaryButton, SecondaryButton, Select, Textarea, TextInput } from '@/components/Form';

function InfoRow({ label, value }) {
    return (
        <div className="flex flex-col gap-0.5 border-b border-slate-100 py-2 last:border-0 sm:flex-row sm:items-baseline sm:gap-3">
            <span className="shrink-0 text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-400 sm:w-36">{label}</span>
            <span className="text-[12.5px] font-medium text-slate-700">{value || <span className="italic text-slate-300">Not provided</span>}</span>
        </div>
    );
}

/**
 * The guardian ID is one three-step capture split over two document rows:
 * parent_id holds the front and back, guardian_selfie holds step 3.
 */
function guardianStepNote(key) {
    if (key === 'parent_id') return 'Steps 1–2 · ID front and back in one file';
    if (key === 'guardian_selfie') return 'Step 3 · parent/guardian holding the same ID';
    return '';
}

function isDocPending(doc) {
    return Boolean(doc) && (doc.document_status === 'submitted' || doc.document_status === 'under_verification');
}

function rpcCodeOf(error) {
    return String(error?.code ?? error?.rpcCode ?? '').replace(/^NEAP_/, '');
}

/** rpcErrorMessage plus inline hints for waitlist conflicts and locked documents. */
function describeRpcError(error, fallback) {
    const message = rpcErrorMessage(error, fallback);
    const details = error?.details && typeof error.details === 'object' ? error.details : null;
    const extras = [];
    if (details && details.next_rank !== undefined && details.next_rank !== null) {
        extras.push(`The next free waitlist rank is ${details.next_rank}.`);
    }
    if (details && details.use === 'reopen_document') {
        extras.push('Reopen the document first if a correction is needed.');
    }
    return extras.length ? `${message} ${extras.join(' ')}` : message;
}

const DECISIONS = [
    { value: 'verified', label: 'Verified', hint: 'Accept the document and lock it from student edits.' },
    { value: 'for_correction', label: 'For correction', hint: 'Ask the student to correct the document. Remarks are required.' },
    { value: 'rejected', label: 'Rejected', hint: 'The document is invalid or does not meet the requirement. State the reason in remarks.' },
    { value: 'investigation', label: 'Under investigation', hint: 'Hold the document while the case is checked. Remarks are required.' },
];

const REMARKS_REQUIRED_DECISIONS = ['for_correction', 'rejected', 'investigation'];

const F2F_DECISION_HINTS = {
    verified: 'Accept the physical document on file and lock it.',
    for_correction: 'Ask the student to bring the corrected document to the NEAP Office. Remarks are required.',
    rejected: 'The physical document is invalid or does not meet the requirement. State the reason in remarks.',
    investigation: 'Hold the document while the case is checked. Remarks are required.',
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
    investigation: {
        active: 'border-blue-600 bg-blue-600 text-white shadow-sm',
        idle: 'border-slate-200 bg-white text-slate-600 hover:border-blue-400 hover:text-blue-700',
    },
};

/** Real-world evaluation outcomes: the form stores eligibility + recommendation,
 *  but staff choose the outcome in plain language. */
const EVALUATION_OUTCOMES = [
    {
        key: 'eligible_recommend',
        label: 'Qualified — recommend for approval',
        hint: 'Meets the eligibility and documentary requirements. Can be endorsed to the NEAP Head.',
        eligibility: 'eligible',
        recommended: true,
        active: 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-600/20',
        idle: 'border-slate-200 bg-white hover:border-emerald-400',
    },
    {
        key: 'eligible_hold',
        label: 'Qualified — not yet endorsed',
        hint: 'Meets eligibility, but is not recommended for approval yet. Findings are required.',
        eligibility: 'eligible',
        recommended: false,
        active: 'border-blue-600 bg-blue-50 ring-2 ring-blue-600/20',
        idle: 'border-slate-200 bg-white hover:border-blue-400',
    },
    {
        key: 'ineligible',
        label: 'Not qualified',
        hint: 'Does not meet the eligibility criteria. State the basis in the findings.',
        eligibility: 'ineligible',
        recommended: false,
        active: 'border-red-600 bg-red-50 ring-2 ring-red-600/20',
        idle: 'border-slate-200 bg-white hover:border-red-400',
    },
];

const DECISION_OPTIONS = [
    {
        value: 'approved',
        label: 'Approve application',
        hint: 'Approves the scholarship. Eligibility is recorded as Eligible and the applicant becomes an active scholar.',
        active: 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-600/20',
        idle: 'border-slate-200 bg-white hover:border-emerald-400',
        dot: 'bg-emerald-600',
    },
    {
        value: 'rejected',
        label: 'Disapprove application',
        hint: 'Closes the application as not qualified. Remarks are required and shown to the applicant.',
        active: 'border-red-600 bg-red-50 ring-2 ring-red-600/20',
        idle: 'border-slate-200 bg-white hover:border-red-400',
        dot: 'bg-red-600',
    },
    {
        value: 'waitlisted',
        label: 'Waitlist application',
        hint: 'Places the applicant on the waitlist with a rank for this period. They may be promoted to approved if a slot opens.',
        active: 'border-violet-600 bg-violet-50 ring-2 ring-violet-600/20',
        idle: 'border-slate-200 bg-white hover:border-violet-400',
        dot: 'bg-violet-600',
    },
];

const WORKFLOW_STYLES = {
    done: {
        box: 'border-emerald-200 bg-emerald-50/70',
        dot: 'bg-emerald-600 text-white',
        title: 'text-emerald-900',
        note: 'Completed',
        noteColor: 'text-emerald-700',
    },
    current: {
        box: 'border-[#0E254B] bg-[#0E254B]/[0.04]',
        dot: 'bg-[#0E254B] text-white',
        title: 'text-[#0E254B]',
        note: 'Current step',
        noteColor: 'text-[#0E254B]',
    },
    pending: {
        box: 'border-slate-200 bg-slate-50/60',
        dot: 'bg-slate-200 text-slate-500',
        title: 'text-slate-500',
        note: 'Waiting',
        noteColor: 'text-slate-400',
    },
    skipped: {
        box: 'border-slate-200 bg-slate-50/60',
        dot: 'bg-slate-200 text-slate-500',
        title: 'text-slate-500',
        note: 'Not required',
        noteColor: 'text-slate-400',
    },
    returned: {
        box: 'border-amber-300 bg-amber-50',
        dot: 'bg-amber-500 text-white',
        title: 'text-amber-900',
        note: 'Returned for compliance',
        noteColor: 'text-amber-700',
    },
};

const NEXT_ACTION_TONES = {
    navy: 'border-[#0E254B]/20 bg-[#0E254B]/[0.035]',
    green: 'border-emerald-200 bg-emerald-50',
    amber: 'border-amber-200 bg-amber-50',
    red: 'border-red-200 bg-red-50',
};

function isPhysicalKey(key) {
    return PHYSICAL_REQUIREMENTS.some((item) => item.key === key);
}

export default function ApplicationDetail() {
    const { id } = useParams();
    const { user } = useAuth();
    const { can, canAny, loading: capabilitiesLoading } = useStaffCapabilities();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [application, setApplication] = useState(null);
    const [details, setDetails] = useState({});
    const [documents, setDocuments] = useState([]);
    const [sessions, setSessions] = useState([]);
    const [verifications, setVerifications] = useState([]);
    const [requests, setRequests] = useState([]);
    const [evaluations, setEvaluations] = useState([]);
    const [criteria, setCriteria] = useState([]);
    const [decisionRows, setDecisionRows] = useState([]);
    const [reviewers, setReviewers] = useState([]);

    const [decision, setDecision] = useState(null); // { document }
    const [previewDoc, setPreviewDoc] = useState(null);
    const [decisionForm, setDecisionForm] = useState({
        status: 'verified',
        remarks: '',
    });
    const [savingDecision, setSavingDecision] = useState(false);
    const [decisionError, setDecisionError] = useState('');
    const [reopenReason, setReopenReason] = useState('');
    const [reopenError, setReopenError] = useState('');
    const [reopening, setReopening] = useState(false);
    const [verifyingId, setVerifyingId] = useState(null);
    const [receivingKey, setReceivingKey] = useState(null);

    const [evaluationOpen, setEvaluationOpen] = useState(false);
    const [evaluationForm, setEvaluationForm] = useState({ eligibility: 'pending', evaluation_remarks: '', recommended_for_approval: false });
    const [criteriaMarks, setCriteriaMarks] = useState({});
    const [evaluationError, setEvaluationError] = useState('');
    const [evaluationBusy, setEvaluationBusy] = useState(false);

    const [statusOpen, setStatusOpen] = useState(false);
    const [statusForm, setStatusForm] = useState({ decision: '', remarks: '', waitlistRank: '' });
    const [statusError, setStatusError] = useState('');
    const [statusBusy, setStatusBusy] = useState(false);
    const [rankLoading, setRankLoading] = useState(false);

    const [returnOpen, setReturnOpen] = useState(false);
    const [returnForm, setReturnForm] = useState({ remarks: '' });
    const [returnError, setReturnError] = useState('');
    const [returnBusy, setReturnBusy] = useState(false);

    const [assignOpen, setAssignOpen] = useState(false);
    const [assignForm, setAssignForm] = useState({ assignee: '', remarks: '' });
    const [assignError, setAssignError] = useState('');
    const [assignBusy, setAssignBusy] = useState(false);

    const [waitlistAction, setWaitlistAction] = useState(null); // 'promote' | 'close'
    const [waitlistForm, setWaitlistForm] = useState({ remarks: '' });
    const [waitlistError, setWaitlistError] = useState('');
    const [waitlistBusy, setWaitlistBusy] = useState(false);

    const [accepting, setAccepting] = useState(false);
    const [acceptAssignee, setAcceptAssignee] = useState('');
    const [forwardBusy, setForwardBusy] = useState(false);

    const [requestOpen, setRequestOpen] = useState(false);
    const [requestForm, setRequestForm] = useState({ document_type: 'birth_certificate', message: '' });
    const [requestError, setRequestError] = useState('');
    const [workflowStepKey, setWorkflowStepKey] = useState(null);

    const load = useCallback(async () => {
        const app = await fetchApplicationById(id);
        if (!app) throw new Error('This application could not be found.');
        const [full, docs, docRequests, evaluationRows, criteriaRows, decisionRecords, reviewerRows] = await Promise.all([
            fetchFullApplication(app.user_id),
            fetchDocuments(app.id),
            fetchDocumentRequests(app.id),
            fetchApplicationEvaluations(app.id).catch(() => []),
            fetchEligibilityCriteria(app.period_id).catch(() => []),
            fetchApplicationDecisions(app.id).catch(() => []),
            fetchCapableStaff('application.review'),
        ]);
        const [history, captureSessions] = await Promise.all([
            fetchVerifications(docs.map((doc) => doc.id)).catch(() => []),
            fetchCaptureSessions(docs.map((doc) => doc.id)).catch(() => []),
        ]);
        setApplication(app);
        setDetails(full);
        setDocuments(docs);
        setSessions(captureSessions);
        setVerifications(history);
        setRequests(docRequests);
        setEvaluations(evaluationRows ?? []);
        setCriteria(criteriaRows ?? []);
        setDecisionRows(decisionRecords ?? []);
        setReviewers(reviewerRows ?? []);
        setEvaluationForm({
            eligibility: app.eligibility ?? 'pending',
            evaluation_remarks: app.evaluation_remarks ?? '',
            recommended_for_approval: Boolean(app.recommended_for_approval),
        });
    }, [id]);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                await load();
            } catch (loadError) {
                if (active) setError(rpcErrorMessage(loadError, 'Could not load the application.'));
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, [load]);

    const isRenewal = application?.application_type === 'renewal';
    const requiredKeys = useMemo(() => (isRenewal ? [...onlineKeysFor(true), 'application_form'] : [...onlineKeysFor(false), ...PHYSICAL_REQUIREMENTS.map((item) => item.key)]), [isRenewal]);
    const byType = useMemo(() => Object.fromEntries(documents.map((doc) => [doc.document_type, doc])), [documents]);
    const verifiedCount = documents.filter((doc) => doc.document_status === 'verified').length;
    const openRequests = requests.filter((request) => request.status === 'requested');
    const latestByDoc = useMemo(() => {
        const map = {};
        verifications.forEach((row) => {
            map[row.document_id] = row;
        });
        return map;
    }, [verifications]);

    const latestEvaluation = evaluations[0] ?? null;
    const latestRecommendApproval = useMemo(
        () => evaluations.find((row) => row.recommendation === 'recommend_approval') ?? null,
        [evaluations]
    );
    const latestDecision = decisionRows[0] ?? null;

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

    const applicant = details.applicant;
    const studentName = applicant
        ? `${applicant.last_name}, ${applicant.given_name}${applicant.middle_name ? ` ${applicant.middle_name}` : ''}`
        : application?.student?.full_name ?? '—';

    /** Record a physical document handed in at the NEAP Office (F2F). */
    const receivePhysical = async (documentType) => {
        if (!application || !user) return;
        setReceivingKey(documentType);
        setError('');
        try {
            await recordDocumentReceived({
                application,
                documentType,
                staffId: user.id,
            });
            setMessage(`${documentLabel(documentType, isRenewal)} recorded as received at the NEAP Office.`);
            await load();
        } catch (receiveError) {
            setError(describeRpcError(receiveError, 'Could not record the document as received.'));
            await load().catch(() => {});
        } finally {
            setReceivingKey(null);
        }
    };

    /** One-click verify: accepts the document with the screening defaults. */
    const quickVerify = async (doc) => {
        if (!doc || !user) return;
        setVerifyingId(doc.id);
        setError('');
        try {
            const faceToFace = isFaceToFaceDocument(doc);
            const defaults = faceToFace ? null : screeningDefaults(visionFor(doc), doc);
            await recordDocumentDecision({
                document: doc,
                decision: 'verified',
                remarks: '',
                staffId: user.id,
                versionId: null,
                cameraSecurityStatus: defaults?.camera ?? null,
                authenticityAssessment: defaults?.authenticity ?? null,
            });
            setMessage(`${documentLabel(doc.document_type, isRenewal)} verified.`);
            await load();
        } catch (verifyError) {
            setError(describeRpcError(verifyError, 'Could not verify the document.'));
            await load().catch(() => {});
        } finally {
            setVerifyingId(null);
        }
    };

    const saveDecision = async () => {
        if (!decision || !user) return;
        setDecisionError('');
        if (!can('document.verify')) {
            setDecisionError('Your account cannot record document verification decisions.');
            return;
        }
        if (decisionForm.status === 'for_correction' && !decisionForm.remarks.trim()) {
            setDecisionError('Enter remarks explaining what the student must correct.');
            return;
        }
        if (decisionForm.status === 'rejected' && !decisionForm.remarks.trim()) {
            setDecisionError('Enter the reason for rejecting this document.');
            return;
        }
        if (decisionForm.status === 'investigation' && !decisionForm.remarks.trim()) {
            setDecisionError('Enter remarks describing what is being investigated.');
            return;
        }
        setSavingDecision(true);
        setError('');
        try {
            const faceToFace = isFaceToFaceDocument(decision.document);
            const defaults = faceToFace ? null : screeningDefaults(visionFor(decision.document), decision.document);
            await recordDocumentDecision({
                document: decision.document,
                decision: decisionForm.status,
                remarks: decisionForm.remarks.trim(),
                staffId: user.id,
                versionId: null,
                cameraSecurityStatus: defaults?.camera ?? null,
                authenticityAssessment: defaults?.authenticity ?? null,
            });
            setDecision(null);
            setMessage('Document decision saved.');
            await load();
        } catch (saveError) {
            setDecisionError(describeRpcError(saveError, 'Could not save the document decision.'));
            if (['INVALID_STATE', 'CONFLICT', 'DOC_LOCKED', 'NOT_FOUND'].includes(rpcCodeOf(saveError))) {
                await load().catch(() => {});
            }
        } finally {
            setSavingDecision(false);
        }
    };

    const reopenFromModal = async () => {
        if (!decision || !can('document.reopen')) return;
        setReopenError('');
        if (!reopenReason.trim()) {
            setReopenError('Enter the reason for reopening this verified document.');
            return;
        }
        setReopening(true);
        setError('');
        try {
            await reopenDocument(decision.document.id, reopenReason.trim(), 'under_verification');
            setDecision(null);
            setMessage(`${documentLabel(decision.document.document_type, isRenewal)} reopened for verification.`);
            await load();
        } catch (reopenFailure) {
            setReopenError(describeRpcError(reopenFailure, 'Could not reopen the document.'));
            if (['INVALID_STATE', 'CONFLICT', 'DOC_LOCKED', 'NOT_FOUND'].includes(rpcCodeOf(reopenFailure))) {
                await load().catch(() => {});
            }
        } finally {
            setReopening(false);
        }
    };

    const openEvaluationModal = () => {
        if (!application) return;
        setEvaluationError('');
        setEvaluationForm({
            eligibility: application.eligibility ?? 'pending',
            evaluation_remarks: application.evaluation_remarks ?? '',
            recommended_for_approval: Boolean(application.recommended_for_approval),
        });
        const saved = latestEvaluation?.criteria && typeof latestEvaluation.criteria === 'object' ? latestEvaluation.criteria : {};
        const marks = {};
        criteria.forEach((criterion) => {
            if (saved[criterion.code] === 'pass' || saved[criterion.code] === 'fail') marks[criterion.code] = saved[criterion.code];
        });
        setCriteriaMarks(marks);
        setEvaluationOpen(true);
    };

    const saveEvaluation = async () => {
        setEvaluationError('');
        if (!can('application.review')) {
            setEvaluationError('Your account cannot evaluate applications.');
            return;
        }
        if (evaluationForm.eligibility === 'pending') {
            setEvaluationError('Select an evaluation outcome before saving.');
            return;
        }
        const recommendation = evaluationForm.recommended_for_approval ? 'recommend_approval' : 'recommend_disapproval';
        const findingsRequired = evaluationForm.eligibility === 'ineligible' || recommendation === 'recommend_disapproval';
        if (findingsRequired && !evaluationForm.evaluation_remarks.trim()) {
            setEvaluationError(
                evaluationForm.eligibility === 'ineligible'
                    ? 'State the basis for disqualification in the evaluation findings.'
                    : 'Explain in the findings why approval is not recommended.'
            );
            return;
        }
        const criteriaPayload = {};
        criteria.forEach((criterion) => {
            const mark = criteriaMarks[criterion.code];
            if (mark === 'pass' || mark === 'fail') criteriaPayload[criterion.code] = mark;
        });
        setEvaluationBusy(true);
        setError('');
        try {
            await saveApplicationEvaluation(application.id, {
                eligibility: evaluationForm.eligibility,
                recommendation,
                findings: evaluationForm.evaluation_remarks.trim() || null,
                criteria: criteria.length ? criteriaPayload : {},
            });
            setEvaluationOpen(false);
            setMessage('Evaluation report saved.');
            await load();
        } catch (saveError) {
            const described = describeRpcError(saveError, 'Could not save the evaluation report.');
            if (rpcCodeOf(saveError) === 'INVALID_STATE') {
                setEvaluationOpen(false);
                setError(described);
            } else {
                setEvaluationError(described);
            }
            await load().catch(() => {});
        } finally {
            setEvaluationBusy(false);
        }
    };

    const openDecisionModal = () => {
        if (!application) return;
        setStatusError('');
        setStatusForm({ decision: '', remarks: '', waitlistRank: '' });
        setStatusOpen(true);
    };

    const selectDecision = async (value) => {
        setStatusForm((prev) => ({ ...prev, decision: value }));
        setStatusError('');
        if (value === 'waitlisted' && statusForm.waitlistRank === '') {
            setRankLoading(true);
            try {
                const nextRank = await getNextWaitlistRank(application.period_id);
                setStatusForm((prev) =>
                    prev.decision === 'waitlisted' && prev.waitlistRank === '' ? { ...prev, waitlistRank: String(nextRank) } : prev
                );
            } catch {
                // The rank input stays editable so staff can enter it manually.
            } finally {
                setRankLoading(false);
            }
        }
    };

    const saveStatus = async () => {
        setStatusError('');
        if (!can('application.decide')) {
            setStatusError('Your account cannot record final decisions.');
            return;
        }
        const decisionValue = statusForm.decision;
        if (!['approved', 'rejected', 'waitlisted'].includes(decisionValue)) {
            setStatusError('Select a decision before saving.');
            return;
        }
        if (decisionValue === 'rejected' && !statusForm.remarks.trim()) {
            setStatusError('Enter the reason for disapproval so it can be issued to the applicant.');
            return;
        }
        let waitlistRank = null;
        if (decisionValue === 'waitlisted') {
            const parsedRank = Number(statusForm.waitlistRank);
            if (!Number.isInteger(parsedRank) || parsedRank < 1) {
                setStatusError('Enter a positive whole number for the waitlist rank.');
                return;
            }
            waitlistRank = parsedRank;
        }
        setStatusBusy(true);
        setError('');
        try {
            await recordApplicationDecision(application.id, {
                decision: decisionValue,
                remarks: statusForm.remarks.trim() || null,
                waitlistRank,
                evaluationId: latestEvaluation?.id ?? null,
            });
            setStatusOpen(false);
            setMessage(
                decisionValue === 'approved'
                    ? 'Application approved. The applicant has been marked as an active scholar.'
                    : decisionValue === 'rejected'
                      ? 'Application disapproved. The remarks are now visible to the applicant.'
                      : `Application waitlisted at rank ${waitlistRank}.`
            );
            await load();
        } catch (saveError) {
            const described = describeRpcError(saveError, 'Could not record the application decision.');
            const code = rpcCodeOf(saveError);
            if (code === 'INVALID_STATE') {
                setStatusOpen(false);
                setError(described);
            } else {
                setStatusError(described);
            }
            if (['INVALID_STATE', 'CONFLICT', 'FORBIDDEN', 'NOT_FOUND', 'NOT_ELIGIBLE', 'EVALUATION_MISSING', 'ENDORSEMENT_MISSING', 'DOCUMENTS_NOT_VERIFIED'].includes(code)) {
                await load().catch(() => {});
            }
        } finally {
            setStatusBusy(false);
        }
    };

    const openReturnModal = () => {
        if (!application) return;
        setReturnError('');
        setReturnForm({ remarks: '' });
        setReturnOpen(true);
    };

    const submitReturn = async () => {
        setReturnError('');
        if (!can('application.review')) {
            setReturnError('Your account cannot return applications for correction.');
            return;
        }
        if (!returnForm.remarks.trim()) {
            setReturnError('Enter the requirements or corrections the applicant must comply with.');
            return;
        }
        setReturnBusy(true);
        setError('');
        try {
            await returnApplicationForCorrection(application.id, returnForm.remarks.trim(), null);
            setReturnOpen(false);
            setMessage('Application returned for compliance. The applicant can now complete the requirements.');
            await load();
        } catch (returnFailure) {
            setReturnError(describeRpcError(returnFailure, 'Could not return the application for correction.'));
            if (['INVALID_STATE', 'CONFLICT', 'FORBIDDEN', 'NOT_FOUND'].includes(rpcCodeOf(returnFailure))) {
                await load().catch(() => {});
            }
        } finally {
            setReturnBusy(false);
        }
    };

    const accept = async () => {
        if (!application || accepting) return;
        if (!can('application.review')) {
            setError('Your account cannot accept applications for review.');
            return;
        }
        setAccepting(true);
        setError('');
        try {
            await acceptApplication(application.id, acceptAssignee || null);
            setAcceptAssignee('');
            setMessage('Application accepted for evaluation.');
            await load();
        } catch (acceptError) {
            setError(describeRpcError(acceptError, 'Could not accept the application.'));
            await load().catch(() => {});
        } finally {
            setAccepting(false);
        }
    };

    const forward = async () => {
        if (!application || forwardBusy) return;
        if (!can('application.endorse')) {
            setError('Your account cannot endorse applications.');
            return;
        }
        if (!latestRecommendApproval) {
            setError('No saved evaluation recommending approval was found. Save an evaluation report recommending approval before endorsing.');
            return;
        }
        setForwardBusy(true);
        setError('');
        try {
            await endorseApplication(application.id, latestRecommendApproval.id, null);
            setMessage('Application endorsed to the NEAP Head.');
            await load();
        } catch (forwardError) {
            setError(describeRpcError(forwardError, 'Could not endorse the application.'));
            await load().catch(() => {});
        } finally {
            setForwardBusy(false);
        }
    };

    const openAssignModal = () => {
        if (!application) return;
        setAssignError('');
        setAssignForm({ assignee: application.assigned_to ?? '', remarks: '' });
        setAssignOpen(true);
    };

    const saveAssign = async () => {
        setAssignError('');
        if (!can('application.assign')) {
            setAssignError('Your account cannot assign reviewers.');
            return;
        }
        if (!assignForm.assignee) {
            setAssignError('Select a staff reviewer.');
            return;
        }
        setAssignBusy(true);
        setError('');
        try {
            await assignApplication(application.id, assignForm.assignee, assignForm.remarks.trim() || null);
            setAssignOpen(false);
            setMessage('Application assigned.');
            await load();
        } catch (assignFailure) {
            setAssignError(describeRpcError(assignFailure, 'Could not assign the application.'));
            if (['INVALID_STATE', 'CONFLICT', 'NOT_FOUND'].includes(rpcCodeOf(assignFailure))) {
                await load().catch(() => {});
            }
        } finally {
            setAssignBusy(false);
        }
    };

    const openWaitlistAction = (type) => {
        setWaitlistError('');
        setWaitlistForm({ remarks: '' });
        setWaitlistAction(type);
    };

    const submitWaitlistAction = async () => {
        if (!waitlistAction) return;
        setWaitlistError('');
        if (!can('application.decide')) {
            setWaitlistError('Your account cannot record final decisions.');
            return;
        }
        const remarks = waitlistForm.remarks.trim();
        if (waitlistAction === 'close' && !remarks) {
            setWaitlistError('Enter the reason for closing this waitlisted application.');
            return;
        }
        setWaitlistBusy(true);
        setError('');
        try {
            if (waitlistAction === 'promote') {
                await promoteWaitlistedApplication(application.id, remarks || null);
                setMessage('Waitlisted application promoted to approved.');
            } else {
                await closeWaitlistedApplication(application.id, remarks, 'rejected');
                setMessage('Waitlisted application closed as rejected.');
            }
            setWaitlistAction(null);
            await load();
        } catch (waitlistFailure) {
            setWaitlistError(
                describeRpcError(
                    waitlistFailure,
                    waitlistAction === 'promote'
                        ? 'Could not promote the waitlisted application.'
                        : 'Could not close the waitlisted application.'
                )
            );
            if (['INVALID_STATE', 'CONFLICT', 'NOT_FOUND'].includes(rpcCodeOf(waitlistFailure))) {
                await load().catch(() => {});
            }
        } finally {
            setWaitlistBusy(false);
        }
    };

    const sendRequest = async () => {
        if (!can('document.request')) {
            setRequestError('Your account cannot request documents.');
            return;
        }
        setRequestError('');
        setError('');
        try {
            await requestDocument(application.id, requestForm.document_type, requestForm.message);
            setRequestOpen(false);
            setRequestForm((prev) => ({ ...prev, message: '' }));
            setMessage('Document request sent.');
            await load();
        } catch (requestError) {
            setRequestError(describeRpcError(requestError, 'Could not send the document request.'));
        }
    };

    const resolveRequest = async (request) => {
        setError('');
        try {
            await resolveDocumentRequest(request.id);
            await load();
        } catch (resolveError) {
            setError(describeRpcError(resolveError, 'Could not resolve the document request.'));
            await load().catch(() => {});
        }
    };

    if (loading) {
        return (
            <StaffLayout title="Application Detail" subtitle="Loading application…">
                <PageSkeleton rows={4} />
            </StaffLayout>
        );
    }

    if (!application) {
        return (
            <StaffLayout title="Application Detail" subtitle="Application not found">
                <EmptyState title="Application not found" message={error || 'This application does not exist or you cannot access it.'} />
            </StaffLayout>
        );
    }

    const statusValue = application.status;
    const status = APPLICATION_STATUS[statusValue] ?? APPLICATION_STATUS.draft;
    const eligibility = ELIGIBILITY_STATUS[application.eligibility] ?? ELIGIBILITY_STATUS.pending;

    const canReview = can('application.review');
    const canEndorse = can('application.endorse');
    const canDecide = can('application.decide');
    const canAssign = can('application.assign');
    const canVerify = can('document.verify');
    const canReopen = can('document.reopen');
    const canReceiveF2f = can('document.receive_f2f');
    const canRequest = can('document.request');
    const canResolveRequest = canAny('document.request', 'document.verify');
    const canAct = canAny(
        'application.review',
        'application.endorse',
        'application.decide',
        'application.assign',
        'document.verify',
        'document.reopen',
        'document.receive_f2f',
        'document.request'
    );

    // ---- Processing workflow: where the application is, and what to do next ----
    const isDraft = statusValue === 'draft';
    const submitted = statusValue === 'submitted';
    const underReview = statusValue === 'under_review';
    const waitlisted = statusValue === 'waitlisted';
    const closedDecision = statusValue === 'approved' || statusValue === 'rejected';
    const decided = closedDecision || waitlisted;
    const returned = statusValue === 'incomplete';
    const awaitingReceipt = submitted || isDraft;
    const evaluationDone =
        application.eligibility !== 'pending' || Boolean(application.evaluation_remarks) || evaluations.length > 0;
    const ineligible = application.eligibility === 'ineligible';
    const endorsed = Boolean(application.forwarded_to_head);
    const recommended = Boolean(application.recommended_for_approval);
    const evaluationOutcomeKey =
        evaluationForm.eligibility === 'ineligible'
            ? 'ineligible'
            : evaluationForm.eligibility === 'eligible'
              ? evaluationForm.recommended_for_approval
                  ? 'eligible_recommend'
                  : 'eligible_hold'
              : '';
    const findingsRequired =
        evaluationForm.eligibility === 'ineligible' ||
        (evaluationForm.eligibility === 'eligible' && !evaluationForm.recommended_for_approval);

    const criterionLabel = (code) => criteria.find((criterion) => criterion.code === code)?.label ?? String(code).replace(/_/g, ' ');

    const workflow = [
        {
            key: 'received',
            label: 'Received',
            shortLabel: 'Received',
            state: awaitingReceipt ? 'current' : 'done',
            note: awaitingReceipt
                ? submitted
                    ? `Submitted ${formatDate(application.submitted_at)}`
                    : 'Not yet submitted'
                : 'Application on file',
        },
        {
            key: 'evaluation',
            label: 'Evaluation',
            shortLabel: 'Evaluation',
            state: awaitingReceipt ? 'pending' : evaluationDone ? 'done' : 'current',
            note: awaitingReceipt
                ? 'Starts after receipt'
                : evaluationDone
                  ? eligibility.label
                  : `${verifiedCount} of ${documents.length} documents verified`,
        },
        {
            key: 'endorsement',
            label: 'Endorsement',
            shortLabel: 'Endorsement',
            state: ineligible
                ? 'skipped'
                : endorsed
                  ? 'done'
                  : decided || returned
                    ? 'skipped'
                    : evaluationDone && recommended
                      ? 'current'
                      : evaluationDone
                        ? 'skipped'
                        : 'pending',
            note: ineligible
                ? 'Not applicable'
                : endorsed
                  ? `Forwarded ${formatDate(application.forwarded_at)}`
                  : decided || returned
                    ? waitlisted
                        ? 'On waitlist'
                        : 'Closed without endorsement'
                    : evaluationDone && recommended
                      ? 'Ready to forward to the NEAP Head'
                      : evaluationDone
                        ? 'Not recommended for approval'
                        : 'If recommended',
        },
        {
            key: 'decision',
            label: 'Final decision',
            shortLabel: 'Decision',
            state: returned
                ? 'returned'
                : decided
                  ? 'done'
                  : awaitingReceipt
                    ? 'pending'
                    : evaluationDone && (ineligible || endorsed || !recommended)
                      ? 'current'
                      : 'pending',
            note: returned
                ? 'Returned for compliance'
                : decided
                  ? waitlisted && application.waitlist_rank
                      ? `Waitlisted · Rank ${application.waitlist_rank}`
                      : status.label
                  : ineligible
                    ? 'Ready for disapproval'
                    : endorsed
                      ? 'Awaiting NEAP Head action'
                      : evaluationDone && !recommended
                        ? 'Ready to decide'
                        : 'After endorsement',
        },
    ];

    const nextAction = (() => {
        if (isDraft) {
            return {
                tone: 'navy',
                title: 'Draft application',
                helper: 'The applicant has not submitted this application yet. Workflow actions become available once it is submitted.',
                primary: null,
            };
        }
        if (closedDecision) {
            return {
                tone: statusValue === 'approved' ? 'green' : 'red',
                title: statusValue === 'approved' ? 'Application approved' : 'Application disapproved',
                helper: `Final decision recorded${application.reviewed_at ? ` on ${formatDateTime(application.reviewed_at)}` : ''}. The applicant can view the remarks in their portal.`,
                primary: null,
            };
        }
        if (waitlisted) {
            return {
                tone: 'navy',
                title: `Application on the waitlist${application.waitlist_rank ? ` — rank ${application.waitlist_rank}` : ''}`,
                helper: 'The applicant is waitlisted for this period. Promote to approved when a slot opens, or close the waitlist entry as rejected.',
                primary: canDecide ? { label: 'Promote to approved', onClick: () => openWaitlistAction('promote') } : null,
            };
        }
        if (returned) {
            return {
                tone: 'amber',
                title: 'Returned for compliance',
                helper: 'The applicant has been asked to complete or correct the requirements. Wait for the resubmission, then continue the evaluation.',
                primary: null,
            };
        }
        if (submitted) {
            return {
                tone: 'navy',
                title: 'New application received',
                helper: `Check the submitted requirements, then accept the application to begin the evaluation. ${verifiedCount} of ${documents.length} documents are verified.`,
                primary: canReview ? { label: 'Accept for evaluation', onClick: accept, busy: accepting } : null,
            };
        }
        if (underReview) {
            if (!evaluationDone) {
                return {
                    tone: 'navy',
                    title: 'Evaluate the application',
                    helper: `Review the requirements and record the evaluation report. ${verifiedCount} of ${documents.length} documents are verified.`,
                    primary: canReview ? { label: 'Record evaluation report', onClick: openEvaluationModal } : null,
                };
            }
            if (ineligible) {
                return {
                    tone: 'red',
                    title: 'Evaluation: not qualified',
                    helper: 'The evaluation found the applicant ineligible. Record the final decision to close the application.',
                    primary: canDecide ? { label: 'Record final decision', onClick: openDecisionModal, danger: true } : null,
                };
            }
            if (!endorsed && (recommended || latestRecommendApproval)) {
                return {
                    tone: 'navy',
                    title: 'Evaluation complete — ready for endorsement',
                    helper: latestRecommendApproval
                        ? 'The evaluator recommends approval. Endorse the application to the NEAP Head, or record the final decision if authorized.'
                        : 'The application is marked recommended for approval, but no saved evaluation recommending approval was found. Save an updated evaluation report before endorsing.',
                    primary: canEndorse ? { label: 'Endorse to NEAP Head', onClick: forward, busy: forwardBusy } : null,
                };
            }
            if (endorsed) {
                return {
                    tone: 'green',
                    title: 'Endorsed to the NEAP Head',
                    helper: `Forwarded${application.forwarded_at ? ` on ${formatDate(application.forwarded_at)}` : ''}. Record the final decision once the NEAP Head has acted on it.`,
                    primary: canDecide ? { label: 'Record final decision', onClick: openDecisionModal } : null,
                };
            }
            return {
                tone: 'navy',
                title: 'Evaluation complete',
                helper: 'The applicant is qualified but not recommended for approval yet. Update the evaluation or record a final decision.',
                primary: canDecide ? { label: 'Record final decision', onClick: openDecisionModal } : null,
            };
        }
        return {
            tone: 'navy',
            title: 'Application on file',
            helper: `Current status: ${status.label}. No workflow actions are available for this status.`,
            primary: null,
        };
    })();

    const primaryLabel = nextAction.primary?.label ?? '';
    const defaultStepKey = (
        workflow.find((step) => step.state === 'current') ??
        [...workflow].reverse().find((step) => step.state === 'done') ??
        workflow[0]
    ).key;
    const selectedStep = workflow.find((step) => step.key === workflowStepKey) ?? workflow.find((step) => step.key === defaultStepKey) ?? workflow[0];
    const selectedStepStyle = WORKFLOW_STYLES[selectedStep.state] ?? WORKFLOW_STYLES.pending;
    const stepMarker = (step, index) =>
        step.state === 'done' ? (
            <Icon path={ICONS.check} className="h-3.5 w-3.5" />
        ) : step.state === 'returned' ? (
            '!'
        ) : step.state === 'skipped' ? (
            '–'
        ) : (
            index + 1
        );
    const toolButtonClass =
        'inline-flex min-h-[36px] items-center justify-center rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-center text-[11.5px] font-bold leading-tight text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60 sm:min-h-0 sm:px-3';
    const tools = [];
    if ((submitted || underReview) && canReview) {
        if (underReview && primaryLabel !== 'Record evaluation report') {
            tools.push({
                key: 'evaluation',
                label: evaluationDone ? 'Update evaluation report' : 'Evaluation report',
                onClick: openEvaluationModal,
            });
        }
        tools.push({ key: 'return', label: 'Return for correction', onClick: openReturnModal });
    }
    if (underReview && canEndorse && !endorsed && primaryLabel !== 'Endorse to NEAP Head') {
        tools.push({ key: 'forward', label: 'Endorse to NEAP Head', onClick: forward });
    }
    if (underReview && canDecide && primaryLabel !== 'Record final decision') {
        tools.push({ key: 'decision', label: 'Record final decision', onClick: openDecisionModal });
    }
    if ((submitted || underReview) && canAssign && reviewers.length > 0) {
        tools.push({ key: 'assign', label: 'Assign reviewer', onClick: openAssignModal });
    }
    if (waitlisted && canDecide) {
        tools.push({ key: 'waitlist-close', label: 'Close waitlist entry', onClick: () => openWaitlistAction('close') });
    }
    if (canRequest && ['submitted', 'under_review', 'incomplete'].includes(statusValue)) {
        tools.push({
            key: 'request',
            label: 'Request missing requirement',
            onClick: () => {
                setRequestError('');
                setRequestOpen(true);
            },
        });
    }

    const decisionLocked =
        Boolean(decision) && (decision.document.document_status === 'verified' || Boolean(decision.document.locked_at));

    return (
        <StaffLayout
            title="Application Detail"
            subtitle={`${application.reference_no} · ${isRenewal ? 'Semester renewal' : 'New application'}`}
        >
            <div className="w-full space-y-5">
                <Link to="/staff/applications" className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-slate-500 hover:text-[#0E254B]">
                    <Icon path={ICONS.arrowLeft} className="h-4 w-4" />
                    Back to applications
                </Link>

                <FormError>{error}</FormError>
                {message && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</div>
                )}

                <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
                    <div className="min-w-0">
                        <h2 className="truncate text-lg font-extrabold text-[#0E254B]">{studentName}</h2>
                        <p className="mt-1 font-mono text-xs text-slate-500">{application.reference_no}</p>
                        <p className="mt-0.5 text-[13px] text-slate-600">
                            {applicant?.barangay ? `Brgy. ${applicant.barangay}` : 'Naujan'} · {application.student?.email}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-400">
                            LRN <span className="font-mono font-semibold text-slate-500">{application.student?.student_id_no ?? 'Not provided'}</span>
                            {' · '}
                            {verifiedCount}/{documents.length} documents verified
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <StatusChip label={status.label} cls={status.cls} />
                        <StatusChip label={eligibility.label} cls={eligibility.cls} />
                    </div>
                </div>

                <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h2 className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Application processing</h2>
                        <span className="hidden text-[11px] font-semibold text-slate-400 sm:inline">Reference {application.reference_no}</span>
                    </div>

                    {/* Mobile: compact 4-step tracker; tap a step to read its status. */}
                    <div className="sm:hidden">
                        <ol className="mt-3 grid grid-cols-4 gap-1.5">
                            {workflow.map((step, index) => {
                                const style = WORKFLOW_STYLES[step.state] ?? WORKFLOW_STYLES.pending;
                                const selected = selectedStep.key === step.key;
                                return (
                                    <li key={step.key} className="min-w-0">
                                        <button
                                            type="button"
                                            onClick={() => setWorkflowStepKey(step.key)}
                                            aria-pressed={selected}
                                            className={`flex w-full flex-col items-center gap-1 rounded-lg border px-1 py-1.5 transition-shadow ${style.box} ${
                                                selected ? 'ring-2 ring-[#0E254B]/35' : ''
                                            }`}
                                        >
                                            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${style.dot}`}>
                                                {stepMarker(step, index)}
                                            </span>
                                            <span className={`w-full truncate text-[10.5px] font-bold leading-tight ${style.title}`}>{step.shortLabel}</span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ol>
                        <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-[11.5px] leading-snug text-slate-600">
                            <span className={`font-bold uppercase tracking-[0.06em] ${selectedStepStyle.noteColor}`}>{selectedStepStyle.note}</span>
                            <span className="text-slate-300"> · </span>
                            <span className="font-semibold text-[#0E254B]">{selectedStep.label}:</span> {selectedStep.note}
                        </p>
                    </div>

                    <ol className="mt-4 hidden gap-2 sm:grid sm:grid-cols-2 xl:grid-cols-4">
                        {workflow.map((step, index) => {
                            const style = WORKFLOW_STYLES[step.state] ?? WORKFLOW_STYLES.pending;
                            return (
                                <li key={step.key} className={`rounded-xl border px-3.5 py-3 ${style.box}`}>
                                    <div className="flex items-center gap-2">
                                        <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${style.dot}`}>
                                            {stepMarker(step, index)}
                                        </span>
                                        <p className={`text-[12.5px] font-bold ${style.title}`}>{step.label}</p>
                                    </div>
                                    <p className={`mt-2 text-[10.5px] font-bold uppercase tracking-[0.06em] ${style.noteColor}`}>{style.note}</p>
                                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">{step.note}</p>
                                </li>
                            );
                        })}
                    </ol>

                    {!capabilitiesLoading && !canAct ? (
                        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[12px] leading-relaxed text-slate-600 sm:mt-4">
                            <p className="font-bold text-[#0E254B]">Read-only access</p>
                            <p className="mt-0.5">
                                Your account has no application review, endorsement, decision or document verification capabilities,
                                so workflow actions are hidden. All details remain available to view. Ask an administrator to grant
                                the capabilities you need.
                            </p>
                        </div>
                    ) : (
                        <>
                            <div className={`mt-3 flex flex-col gap-3 rounded-xl border px-3.5 py-3 sm:mt-4 sm:flex-row sm:items-center sm:justify-between sm:px-4 sm:py-3.5 ${NEXT_ACTION_TONES[nextAction.tone] ?? NEXT_ACTION_TONES.navy}`}>
                                <div className="min-w-0">
                                    <p className="text-[13px] font-bold text-[#0E254B]">{nextAction.title}</p>
                                    <p className="mt-0.5 text-[11.5px] leading-snug text-slate-600 sm:text-[12px] sm:leading-relaxed">{nextAction.helper}</p>
                                </div>
                                <div className="flex shrink-0 flex-wrap items-center gap-2">
                                    {submitted && canReview && canAssign && reviewers.length > 0 && (
                                        <label className="block w-full sm:w-auto">
                                            <span className="sr-only">Assign to reviewer</span>
                                            <select
                                                value={acceptAssignee}
                                                onChange={(event) => setAcceptAssignee(event.target.value)}
                                                className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-[11.5px] font-semibold text-slate-600 focus:border-[#0E254B] focus:outline-none focus:ring-2 focus:ring-[#0E254B]/20 sm:w-auto"
                                            >
                                                <option value="">Assign to myself (default)</option>
                                                {reviewers.map((person) => (
                                                    <option key={person.id} value={person.id}>{person.full_name}</option>
                                                ))}
                                            </select>
                                        </label>
                                    )}
                                    {nextAction.primary && (
                                        <PrimaryButton
                                            type="button"
                                            busy={nextAction.primary.busy}
                                            onClick={nextAction.primary.onClick}
                                            className={`w-full sm:w-auto ${nextAction.primary.danger ? '!bg-[#B42318] hover:!bg-[#912018]' : ''}`}
                                        >
                                            {nextAction.primary.label}
                                        </PrimaryButton>
                                    )}
                                </div>
                            </div>

                            {tools.length > 0 && (
                                <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                                    {tools.map((tool) => (
                                        <button key={tool.key} type="button" onClick={tool.onClick} className={toolButtonClass}>
                                            {tool.label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </>
                    )}
                </section>

                <div className="grid items-start gap-5 xl:grid-cols-[1.35fr_0.65fr]">
                    <div className="space-y-5">
                        <SectionCard
                            title="Documentary requirements"
                            subtitle="Capture files can be previewed and verified individually. Physical documents handed in at the NEAP Office are marked received (F2F) here, then verified or returned for correction."
                            action={<span className="text-[11px] font-semibold text-slate-500">{documents.length} on file</span>}
                        >
                            {requiredKeys.map((key) => {
                                const doc = byType[key];
                                const label = documentLabel(key, isRenewal);
                                const chip = doc ? DOCUMENT_STATUS[doc.document_status] ?? DOCUMENT_STATUS.submitted : null;
                                const latest = doc ? latestByDoc[doc.id] : null;
                                const stepNote = guardianStepNote(key);
                                const selfieDoc = key === 'parent_id' ? byType.guardian_selfie : null;
                                const selfiePending = Boolean(key === 'parent_id' && doc && (!selfieDoc || ['for_correction', 'rejected'].includes(selfieDoc.document_status)));
                                const physical = isPhysicalKey(key);
                                const faceToFace = isFaceToFaceDocument(doc);
                                const canReceive = physical && (!doc || ['for_correction', 'rejected'].includes(doc.document_status)) && canReceiveF2f;
                                const remarks = latest?.verification_remarks ?? doc?.remarks;
                                return (
                                    <div key={key} className="flex flex-col gap-2 border-b border-slate-100 py-3 last:border-0 sm:flex-row sm:items-center sm:justify-between">
                                        <div className="min-w-0">
                                            <p className="text-[13px] font-bold text-slate-800">{label}</p>
                                            <p className="mt-0.5 text-[11px] text-slate-400">
                                                {doc
                                                    ? faceToFace
                                                        ? `Received in person ${formatDate(doc.received_at ?? doc.submitted_at)}`
                                                        : `Version ${doc.current_version} · submitted ${formatDate(doc.submitted_at)}`
                                                    : physical
                                                      ? 'Not yet received — physical document handed in at the NEAP Office'
                                                      : 'Not yet submitted'}
                                            </p>
                                            {doc && faceToFace && (
                                                <p className="mt-0.5 text-[11px] font-semibold text-[#0E254B]/70">
                                                    Face-to-face submission · no camera screening applies
                                                </p>
                                            )}
                                            {stepNote && (
                                                <p className="mt-0.5 text-[11px] font-semibold text-[#0E254B]/70">{stepNote}</p>
                                            )}
                                            {remarks && (
                                                <p className="mt-1 text-[11px] leading-relaxed text-orange-700">{remarks}</p>
                                            )}
                                        </div>
                                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                                            {selfiePending && <StatusChip label="Step 3 pending" cls="bg-amber-50 text-amber-700 ring-amber-200" />}
                                            {chip && <StatusChip label={chip.label} cls={chip.cls} />}
                                            {canReceive && (
                                                <button
                                                    type="button"
                                                    disabled={receivingKey === key}
                                                    onClick={() => receivePhysical(key)}
                                                    className="rounded-lg border border-[#0E254B] px-3 py-1.5 text-[11px] font-bold text-[#0E254B] hover:bg-[#0E254B]/[0.06] disabled:cursor-wait disabled:opacity-60"
                                                >
                                                    {receivingKey === key ? 'Recording…' : doc ? 'Mark received again (F2F)' : 'Mark received (F2F)'}
                                                </button>
                                            )}
                                            {doc?.file_path && (
                                                <button type="button" onClick={() => setPreviewDoc(doc)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50">
                                                    Preview
                                                </button>
                                            )}
                                            {isDocPending(doc) && canVerify && (
                                                <button
                                                    type="button"
                                                    disabled={verifyingId === doc.id}
                                                    onClick={() => quickVerify(doc)}
                                                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60"
                                                >
                                                    {verifyingId === doc.id ? 'Verifying…' : 'Verify'}
                                                </button>
                                            )}
                                            {doc && (canVerify || canReopen) && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setDecision({ document: doc });
                                                        setDecisionError('');
                                                        setReopenError('');
                                                        setReopenReason('');
                                                        setDecisionForm({
                                                            status: REMARKS_REQUIRED_DECISIONS.includes(doc.document_status) || doc.document_status === 'verified'
                                                                ? doc.document_status
                                                                : 'verified',
                                                            remarks: doc.remarks ?? '',
                                                        });
                                                    }}
                                                    className="rounded-lg bg-[#0E254B] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#143D73]"
                                                >
                                                    Review
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </SectionCard>

                        <div className="grid items-start gap-5 lg:grid-cols-2">
                            <SectionCard title="Personal information">
                                <InfoRow label="Full name" value={studentName} />
                                <InfoRow label="Birthday" value={applicant?.birthday ? formatDate(applicant.birthday) : null} />
                                <InfoRow label="Age" value={applicant?.age} />
                                <InfoRow label="Civil status" value={applicant?.civil_status} />
                                <InfoRow label="Contact no." value={applicant?.contact_no} />
                                <InfoRow label="Email" value={applicant?.email_address ?? application.student?.email} />
                                <InfoRow label="Address" value={[applicant?.house_no, applicant?.street_sitio, applicant?.barangay, applicant?.municipality, applicant?.province].filter(Boolean).join(', ')} />
                                <InfoRow label="Special skills" value={applicant?.special_skills} />
                            </SectionCard>

                            <SectionCard title="Education & family">
                                <InfoRow label="School" value={details.education?.school_name} />
                                <InfoRow label="Year level" value={details.education?.year_level} />
                                <InfoRow label="Course / major" value={details.education?.course_major} />
                                <InfoRow label="Academic standing" value={details.education?.academic_standing} />
                                <InfoRow label="Father" value={details.family?.father_name} />
                                <InfoRow label="Mother" value={details.family?.mother_name} />
                                <InfoRow label="Household income" value={details.family?.household_annual_income ? formatMoney(details.family.household_annual_income) : null} />
                                <InfoRow label="Guardian" value={details.guardian?.name ? `${details.guardian.name} (${details.guardian.relationship})` : null} />
                            </SectionCard>
                        </div>

                        <SectionCard title="Service obligation">
                            <InfoRow label="Willing to serve" value={application.service_obligation_willing ? 'Yes' : 'No'} />
                            <InfoRow
                                label="Selected activity"
                                value={application.service_obligation_choice ? application.service_obligation_choice.replace(/_/g, ' ') : 'Not selected'}
                            />
                        </SectionCard>
                    </div>

                    <div className="space-y-5">
                        {decided && (
                            <SectionCard title="Recorded decision">
                                <div className="space-y-1.5 text-[12px]">
                                    <p className="text-slate-600">
                                        Decision: <strong className="text-slate-800">{status.label}</strong>
                                    </p>
                                    {waitlisted && (
                                        <p className="text-slate-600">
                                            Waitlist rank:{' '}
                                            <strong className="text-slate-800">
                                                {application.waitlist_rank ?? latestDecision?.waitlist_rank ?? '—'}
                                            </strong>
                                        </p>
                                    )}
                                    {(latestDecision?.remarks || application.remarks) && (
                                        <p className="leading-relaxed text-slate-500">{latestDecision?.remarks ?? application.remarks}</p>
                                    )}
                                    {(latestDecision?.created_at || application.reviewed_at) && (
                                        <p className="text-slate-500">
                                            Recorded {formatDateTime(latestDecision?.created_at ?? application.reviewed_at)}
                                        </p>
                                    )}
                                    {waitlisted && (
                                        <p className="border-t border-slate-100 pt-2 text-[11.5px] leading-relaxed text-slate-500">
                                            Use Promote to approved when a slot opens, or close the waitlist entry as rejected.
                                        </p>
                                    )}
                                </div>
                            </SectionCard>
                        )}

                        <SectionCard title="Evaluation">
                            <div className="space-y-2 text-[12px]">
                                <p className="text-slate-600">
                                    Eligibility: <strong className="text-slate-800">{eligibility.label}</strong>
                                </p>
                                <p className="leading-relaxed text-slate-500">
                                    {application.evaluation_remarks || 'No evaluation remarks yet.'}
                                </p>
                                {application.evaluated_at && <p className="text-slate-500">Evaluated {formatDate(application.evaluated_at)}</p>}
                                {application.recommended_for_approval && <p className="font-semibold text-emerald-700">Recommended for approval</p>}
                                {application.forwarded_to_head && <p className="font-semibold text-blue-700">Forwarded to NEAP Head · {formatDate(application.forwarded_at)}</p>}
                                <p className="border-t border-slate-100 pt-2 text-slate-500">{application.remarks || 'No status remarks on record.'}</p>
                                {evaluations.length > 0 && (
                                    <div className="space-y-2 border-t border-slate-100 pt-2">
                                        <p className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-400">Saved evaluation reports</p>
                                        {evaluations.slice(0, 3).map((row) => (
                                            <div key={row.id} className="text-[11.5px] leading-relaxed text-slate-600">
                                                <p className="font-semibold text-slate-800">
                                                    {row.recommendation === 'recommend_approval' ? 'Recommended for approval' : 'Not recommended for approval'}
                                                    {' · '}
                                                    {row.eligibility === 'ineligible' ? 'Ineligible' : 'Eligible'}
                                                </p>
                                                <p className="text-slate-400">{formatDateTime(row.created_at)}</p>
                                                {row.findings && <p className="mt-0.5 text-slate-500">{row.findings}</p>}
                                                {row.criteria && typeof row.criteria === 'object' && Object.keys(row.criteria).length > 0 && (
                                                    <p className="mt-0.5 text-slate-500">
                                                        {Object.entries(row.criteria)
                                                            .map(([code, value]) => `${criterionLabel(code)}: ${String(value)}`)
                                                            .join(' · ')}
                                                    </p>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </SectionCard>

                        <SectionCard title="Document requests" subtitle="Visible to the student in their portal.">
                            {openRequests.length === 0 ? (
                                <p className="text-[12px] text-slate-400">No open requests.</p>
                            ) : (
                                <div className="space-y-2">
                                    {openRequests.map((request) => (
                                        <div key={request.id} className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5">
                                            <p className="text-[12px] font-bold text-amber-900">{documentLabel(request.document_type, isRenewal)}</p>
                                            {request.message && <p className="mt-0.5 text-[11.5px] leading-relaxed text-amber-800">{request.message}</p>}
                                            {canResolveRequest && (
                                                <button type="button" onClick={() => resolveRequest(request)} className="mt-1.5 text-[11px] font-bold text-amber-900 underline">
                                                    Mark resolved
                                                </button>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </SectionCard>

                        <SectionCard title="Submission">
                            <InfoRow label="Reference" value={application.reference_no} />
                            <InfoRow label="Type" value={isRenewal ? 'Semester renewal' : 'New application'} />
                            <InfoRow label="School year" value={application.school_year} />
                            <InfoRow label="Semester" value={application.semester} />
                            <InfoRow label="Submitted" value={application.submitted_at ? formatDateTime(application.submitted_at) : 'Not submitted'} />
                        </SectionCard>
                    </div>
                </div>
            </div>

            <Modal
                open={Boolean(decision)}
                onClose={() => setDecision(null)}
                title="Document verification"
                subtitle={decision ? documentLabel(decision.document.document_type, isRenewal) : ''}
            >
                <div className="space-y-4">
                    {decision && isFaceToFaceDocument(decision.document) ? (
                        <p className="rounded-xl border border-blue-100 bg-blue-50 px-3 py-2 text-[11.5px] font-medium leading-relaxed text-blue-800">
                            Physical document received in person at the NEAP Office
                            {decision.document.received_at ? ` on ${formatDate(decision.document.received_at)}` : ''}. Check the
                            paper copy on file before deciding — camera screening does not apply.
                        </p>
                    ) : (
                        <DocumentScreening
                            vision={decision ? visionFor(decision.document) : null}
                            emptyLabel="No automatic screening was recorded for this capture. Verify the file manually."
                        />
                    )}

                    {decisionLocked ? (
                        <div className="space-y-4">
                            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[11.5px] leading-relaxed text-emerald-800">
                                This document is verified and locked. The verification history keeps the recorded decision.
                                {canReopen
                                    ? ' Reopen it to record a new verification decision.'
                                    : ' Ask a staff member with the reopen capability to reopen it first.'}
                            </p>
                            {canReopen && (
                                <>
                                    <Field label="Reason for reopening" required hint="Recorded in the verification history">
                                        <Textarea
                                            value={reopenReason}
                                            onChange={(event) => {
                                                setReopenReason(event.target.value);
                                                if (reopenError) setReopenError('');
                                            }}
                                            rows={3}
                                            placeholder="Why does this verified document need to be reopened?"
                                        />
                                    </Field>
                                    <FormError>{reopenError}</FormError>
                                    <div className="flex justify-end gap-2">
                                        <SecondaryButton type="button" onClick={() => setDecision(null)}>Cancel</SecondaryButton>
                                        <PrimaryButton type="button" busy={reopening} onClick={reopenFromModal}>Reopen document</PrimaryButton>
                                    </div>
                                </>
                            )}
                        </div>
                    ) : (
                        <>
                            <Field label="Decision" required>
                                <div>
                                    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Decision">
                                        {DECISIONS.map((option) => {
                                            const selected = decisionForm.status === option.value;
                                            const tone = DECISION_TONES[option.value];
                                            return (
                                                <button
                                                    key={option.value}
                                                    type="button"
                                                    role="radio"
                                                    aria-checked={selected}
                                                    onClick={() => {
                                                        setDecisionForm((prev) => ({ ...prev, status: option.value }));
                                                        if (decisionError) setDecisionError('');
                                                    }}
                                                    className={`min-w-[110px] flex-1 rounded-xl border px-3 py-2.5 text-sm font-bold transition-colors ${selected ? tone.active : tone.idle}`}
                                                >
                                                    {option.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <p className="mt-2 text-xs text-slate-500">
                                        {decision && isFaceToFaceDocument(decision.document)
                                            ? F2F_DECISION_HINTS[decisionForm.status]
                                            : DECISIONS.find((option) => option.value === decisionForm.status)?.hint}
                                    </p>
                                </div>
                            </Field>
                            <Field
                                label={`Remarks${REMARKS_REQUIRED_DECISIONS.includes(decisionForm.status) ? ' (required)' : ''}`}
                                hint="Shown to the student"
                            >
                                <Textarea
                                    value={decisionForm.remarks}
                                    onChange={(event) => {
                                        setDecisionForm((prev) => ({ ...prev, remarks: event.target.value }));
                                        if (decisionError) setDecisionError('');
                                    }}
                                    rows={3}
                                    aria-required={REMARKS_REQUIRED_DECISIONS.includes(decisionForm.status)}
                                    placeholder={
                                        decisionForm.status === 'for_correction'
                                            ? 'State clearly what the student must correct…'
                                            : decisionForm.status === 'rejected'
                                              ? 'State the reason for rejecting this document…'
                                              : decisionForm.status === 'investigation'
                                                ? 'Describe what is being checked while the document is on hold…'
                                                : decision && isFaceToFaceDocument(decision.document)
                                                  ? 'Optional note about the physical document on file…'
                                                  : 'Optional note about the decision…'
                                    }
                                />
                            </Field>
                            <FormError>{decisionError}</FormError>
                            <div className="flex justify-end gap-2">
                                <SecondaryButton type="button" onClick={() => setDecision(null)}>Cancel</SecondaryButton>
                                <PrimaryButton type="button" busy={savingDecision} onClick={saveDecision}>Save decision</PrimaryButton>
                            </div>
                        </>
                    )}
                </div>
            </Modal>

            <Modal open={evaluationOpen} onClose={() => setEvaluationOpen(false)} title="Evaluation report" subtitle={`${application.reference_no} · ${studentName}`}>
                <div className="space-y-4">
                    <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-slate-600">
                        Documentary requirements verified: <strong className="text-slate-800">{verifiedCount} of {documents.length}</strong>
                        {openRequests.length > 0 ? ` · ${openRequests.length} open document request${openRequests.length > 1 ? 's' : ''}` : ''}
                    </p>

                    <Field label="Evaluation outcome" required>
                        <div className="grid gap-2" role="radiogroup" aria-label="Evaluation outcome">
                            {EVALUATION_OUTCOMES.map((option) => {
                                const selected = evaluationOutcomeKey === option.key;
                                return (
                                    <button
                                        key={option.key}
                                        type="button"
                                        role="radio"
                                        aria-checked={selected}
                                        onClick={() => {
                                            setEvaluationForm((prev) => ({
                                                ...prev,
                                                eligibility: option.eligibility,
                                                recommended_for_approval: option.recommended,
                                            }));
                                            if (evaluationError) setEvaluationError('');
                                        }}
                                        className={`rounded-xl border px-3.5 py-3 text-left transition-colors ${selected ? option.active : option.idle}`}
                                    >
                                        <span className="flex items-center gap-2.5">
                                            <span
                                                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                                                    selected ? 'border-[#0E254B] bg-[#0E254B]' : 'border-slate-300 bg-white'
                                                }`}
                                            >
                                                {selected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                                            </span>
                                            <span className="text-[13px] font-bold text-slate-800">{option.label}</span>
                                        </span>
                                        <span className="mt-1 block pl-[26px] text-[11.5px] leading-relaxed text-slate-500">{option.hint}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </Field>

                    {evaluationOutcomeKey === '' && (
                        <p className="text-[11.5px] font-medium text-slate-400">Select an outcome to record the evaluation.</p>
                    )}

                    {criteria.length > 0 && (
                        <Field label="Eligibility criteria" hint="Mark each configured criterion as pass or fail">
                            <div className="space-y-2">
                                {criteria.map((criterion) => {
                                    const mark = criteriaMarks[criterion.code] ?? '';
                                    const setMark = (value) => {
                                        setCriteriaMarks((prev) => ({ ...prev, [criterion.code]: prev[criterion.code] === value ? '' : value }));
                                        if (evaluationError) setEvaluationError('');
                                    };
                                    return (
                                        <div key={criterion.id ?? criterion.code} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2">
                                            <div className="min-w-0">
                                                <p className="text-[12.5px] font-bold text-slate-800">{criterion.label ?? criterion.code}</p>
                                                {criterion.description && (
                                                    <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{criterion.description}</p>
                                                )}
                                            </div>
                                            <div className="flex shrink-0 gap-1.5" role="group" aria-label={`${criterion.label ?? criterion.code} result`}>
                                                <button
                                                    type="button"
                                                    aria-pressed={mark === 'pass'}
                                                    onClick={() => setMark('pass')}
                                                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                                                        mark === 'pass'
                                                            ? 'border-emerald-600 bg-emerald-600 text-white'
                                                            : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-400'
                                                    }`}
                                                >
                                                    Pass
                                                </button>
                                                <button
                                                    type="button"
                                                    aria-pressed={mark === 'fail'}
                                                    onClick={() => setMark('fail')}
                                                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors ${
                                                        mark === 'fail'
                                                            ? 'border-red-600 bg-red-600 text-white'
                                                            : 'border-slate-200 bg-white text-slate-600 hover:border-red-400'
                                                    }`}
                                                >
                                                    Fail
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </Field>
                    )}

                    <Field
                        label="Evaluation findings"
                        hint={findingsRequired ? 'Required for this outcome' : 'Basis of the recommendation'}
                    >
                        <Textarea
                            value={evaluationForm.evaluation_remarks}
                            onChange={(event) => {
                                setEvaluationForm((prev) => ({ ...prev, evaluation_remarks: event.target.value }));
                                if (evaluationError) setEvaluationError('');
                            }}
                            rows={4}
                            aria-required={findingsRequired}
                            placeholder="Summarize the review of eligibility, requirements and supporting documents…"
                        />
                    </Field>

                    <FormError>{evaluationError}</FormError>

                    <div className="flex justify-end gap-2">
                        <SecondaryButton type="button" onClick={() => setEvaluationOpen(false)}>Cancel</SecondaryButton>
                        <PrimaryButton type="button" busy={evaluationBusy} onClick={saveEvaluation}>Save evaluation report</PrimaryButton>
                    </div>
                </div>
            </Modal>

            <Modal open={statusOpen} onClose={() => setStatusOpen(false)} title="Application decision" subtitle={`${application.reference_no} · ${studentName}`}>
                <div className="space-y-4">
                    <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-slate-600">
                        Evaluation: <strong className="text-slate-800">{eligibility.label}</strong>
                        {recommended ? ' · Recommended for approval' : ''}
                        {endorsed ? ` · Endorsed${application.forwarded_at ? ` ${formatDate(application.forwarded_at)}` : ''}` : ''}
                        {` · ${verifiedCount} of ${documents.length} documents verified`}
                    </p>

                    <Field label="Decision" required>
                        <div className="grid gap-2" role="radiogroup" aria-label="Application decision">
                            {DECISION_OPTIONS.map((option) => {
                                const selected = statusForm.decision === option.value;
                                return (
                                    <button
                                        key={option.value}
                                        type="button"
                                        role="radio"
                                        aria-checked={selected}
                                        onClick={() => selectDecision(option.value)}
                                        className={`rounded-xl border px-3.5 py-3 text-left transition-colors ${selected ? option.active : option.idle}`}
                                    >
                                        <span className="flex items-center gap-2.5">
                                            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white">
                                                {selected && <span className={`h-2 w-2 rounded-full ${option.dot}`} />}
                                            </span>
                                            <span className="text-[13px] font-bold text-slate-800">{option.label}</span>
                                        </span>
                                        <span className="mt-1 block pl-[26px] text-[11.5px] leading-relaxed text-slate-500">{option.hint}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </Field>

                    {statusForm.decision === 'waitlisted' && (
                        <Field
                            label="Waitlist rank"
                            required
                            hint={
                                rankLoading
                                    ? 'Loading the next free rank…'
                                    : 'Prefilled with the next free rank for this period. You can override it, but each rank can only be used once.'
                            }
                        >
                            <TextInput
                                type="number"
                                min="1"
                                step="1"
                                inputMode="numeric"
                                value={statusForm.waitlistRank}
                                onChange={(event) => {
                                    setStatusForm((prev) => ({ ...prev, waitlistRank: event.target.value }));
                                    if (statusError) setStatusError('');
                                }}
                                placeholder={rankLoading ? 'Loading…' : 'e.g. 1'}
                            />
                        </Field>
                    )}

                    <Field
                        label="Remarks to applicant"
                        hint={statusForm.decision === 'rejected' ? 'Required' : 'Visible to the applicant'}
                        required={statusForm.decision === 'rejected'}
                    >
                        <Textarea
                            value={statusForm.remarks}
                            onChange={(event) => {
                                setStatusForm((prev) => ({ ...prev, remarks: event.target.value }));
                                if (statusError) setStatusError('');
                            }}
                            rows={3}
                            aria-required={statusForm.decision === 'rejected'}
                            placeholder={
                                statusForm.decision === 'rejected'
                                    ? 'State the reason for disapproval…'
                                    : statusForm.decision === 'waitlisted'
                                      ? 'Notes for the applicant about the waitlist…'
                                      : statusForm.decision === 'approved'
                                        ? 'Notes for the applicant or for the record…'
                                        : 'Select a decision first…'
                            }
                        />
                    </Field>

                    <FormError>{statusError}</FormError>

                    <div className="flex justify-end gap-2">
                        <SecondaryButton type="button" onClick={() => setStatusOpen(false)}>Cancel</SecondaryButton>
                        <PrimaryButton type="button" busy={statusBusy} onClick={saveStatus}>Record decision</PrimaryButton>
                    </div>
                </div>
            </Modal>

            <Modal open={returnOpen} onClose={() => setReturnOpen(false)} title="Return for correction" subtitle={`${application.reference_no} · ${studentName}`} maxWidth="max-w-md">
                <div className="space-y-4">
                    <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-amber-800">
                        The application is returned to the applicant as incomplete. The remarks are shown to the applicant, who
                        can correct the details and resubmit.
                    </p>
                    <Field label="What must the applicant correct?" required>
                        <Textarea
                            value={returnForm.remarks}
                            onChange={(event) => {
                                setReturnForm({ remarks: event.target.value });
                                if (returnError) setReturnError('');
                            }}
                            rows={4}
                            placeholder="List the requirements or corrections the applicant must comply with…"
                        />
                    </Field>
                    <FormError>{returnError}</FormError>
                    <div className="flex justify-end gap-2">
                        <SecondaryButton type="button" onClick={() => setReturnOpen(false)}>Cancel</SecondaryButton>
                        <PrimaryButton type="button" busy={returnBusy} onClick={submitReturn}>Return application</PrimaryButton>
                    </div>
                </div>
            </Modal>

            <Modal open={assignOpen} onClose={() => setAssignOpen(false)} title="Assign reviewer" subtitle={application.reference_no} maxWidth="max-w-md">
                <div className="space-y-4">
                    <Field label="Staff reviewer" required hint="Only active staff with review capability are listed">
                        <Select value={assignForm.assignee} onChange={(event) => setAssignForm((prev) => ({ ...prev, assignee: event.target.value }))}>
                            <option value="">Select a reviewer…</option>
                            {reviewers.map((person) => (
                                <option key={person.id} value={person.id}>{person.full_name}</option>
                            ))}
                        </Select>
                    </Field>
                    <Field label="Remarks" hint="Optional note for the record">
                        <Textarea
                            rows={2}
                            value={assignForm.remarks}
                            onChange={(event) => setAssignForm((prev) => ({ ...prev, remarks: event.target.value }))}
                        />
                    </Field>
                    <FormError>{assignError}</FormError>
                    <div className="flex justify-end gap-2">
                        <SecondaryButton type="button" onClick={() => setAssignOpen(false)}>Cancel</SecondaryButton>
                        <PrimaryButton type="button" busy={assignBusy} onClick={saveAssign}>Assign application</PrimaryButton>
                    </div>
                </div>
            </Modal>

            <Modal
                open={Boolean(waitlistAction)}
                onClose={() => setWaitlistAction(null)}
                title={waitlistAction === 'promote' ? 'Promote to approved' : 'Close waitlist entry'}
                subtitle={`${application.reference_no} · ${studentName}`}
                maxWidth="max-w-md"
            >
                <div className="space-y-4">
                    <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-slate-600">
                        {waitlistAction === 'promote'
                            ? `Promote this waitlisted application${application.waitlist_rank ? ` (rank ${application.waitlist_rank})` : ''} to approved. The applicant becomes an active scholar.`
                            : 'Close this waitlist entry as rejected. The remarks are shown to the applicant in their portal.'}
                    </p>
                    <Field
                        label={waitlistAction === 'close' ? 'Reason for closing' : 'Remarks'}
                        hint={waitlistAction === 'close' ? 'Required' : 'Optional'}
                        required={waitlistAction === 'close'}
                    >
                        <Textarea
                            rows={3}
                            value={waitlistForm.remarks}
                            onChange={(event) => {
                                setWaitlistForm({ remarks: event.target.value });
                                if (waitlistError) setWaitlistError('');
                            }}
                            placeholder={waitlistAction === 'close' ? 'Why is this waitlisted application being closed?' : 'Optional note for the record…'}
                        />
                    </Field>
                    <FormError>{waitlistError}</FormError>
                    <div className="flex justify-end gap-2">
                        <SecondaryButton type="button" onClick={() => setWaitlistAction(null)}>Cancel</SecondaryButton>
                        <PrimaryButton
                            type="button"
                            busy={waitlistBusy}
                            onClick={submitWaitlistAction}
                            className={waitlistAction === 'close' ? '!bg-[#B42318] hover:!bg-[#912018]' : ''}
                        >
                            {waitlistAction === 'promote' ? 'Promote to approved' : 'Close as rejected'}
                        </PrimaryButton>
                    </div>
                </div>
            </Modal>

            <Modal open={requestOpen} onClose={() => setRequestOpen(false)} title="Request a missing requirement" subtitle="The applicant sees this in their requirements page.">
                <div className="space-y-4">
                    <Field label="Document" required>
                        <Select value={requestForm.document_type} onChange={(event) => setRequestForm((prev) => ({ ...prev, document_type: event.target.value }))}>
                            {requiredKeys.map((key) => (
                                <option key={key} value={key}>{documentLabel(key, isRenewal)}</option>
                            ))}
                        </Select>
                    </Field>
                    <Field label="Message">
                        <Textarea
                            value={requestForm.message}
                            onChange={(event) => {
                                setRequestForm((prev) => ({ ...prev, message: event.target.value }));
                                if (requestError) setRequestError('');
                            }}
                            rows={3}
                            placeholder="Explain what the applicant needs to submit or correct…"
                        />
                    </Field>
                    <FormError>{requestError}</FormError>
                    <div className="flex justify-end gap-2">
                        <SecondaryButton type="button" onClick={() => setRequestOpen(false)}>Cancel</SecondaryButton>
                        <PrimaryButton type="button" onClick={sendRequest}>Send request</PrimaryButton>
                    </div>
                </div>
            </Modal>

            <DocumentPreviewModal
                open={Boolean(previewDoc)}
                onClose={() => setPreviewDoc(null)}
                document={previewDoc}
                title={previewDoc ? documentLabel(previewDoc.document_type, isRenewal) : 'Document preview'}
                subtitle={studentName}
            />
        </StaffLayout>
    );
}
