import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import StaffLayout from '@/layouts/StaffLayout';
import { useAuth } from '@/context/AuthContext';
import {
    fetchApplicantsByUser,
    fetchCaptureSessions,
    fetchDocumentRows,
    fetchStaffApplications,
    recordDocumentDecision,
    signedDocumentUrl,
} from '@/lib/data';
import { visionFromSession } from '@/lib/documentVision';
import DocumentScreening, { screeningDefaults } from '@/components/DocumentScreening';
import { documentLabel } from '@/constants/scholarship';
import { DOCUMENT_STATUS, formatDateTime } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { RecordCard } from '@/components/RecordCard';
import StatCard from '@/components/StatCard';
import { EmptyState, StatusChip } from '@/components/ui';
import Modal from '@/components/Modal';
import DocumentPreviewModal from '@/components/DocumentPreviewModal';
import PageSkeleton from '@/components/PageSkeleton';
import { Field, FormError, PrimaryButton, SecondaryButton, Select, SuccessNote, Textarea } from '@/components/Form';

const STATUS_FILTERS = [
    { value: '', label: 'All' },
    { value: 'pending', label: 'Pending' },
    { value: 'verified', label: 'Verified' },
    { value: 'for_correction', label: 'For correction' },
    { value: 'rejected', label: 'Rejected' },
];

const DECISIONS = [
    { value: 'verified', label: 'Verified', hint: 'Accept the document and lock it from student edits.' },
    { value: 'for_correction', label: 'For correction', hint: 'Ask the student to capture a better copy.' },
    { value: 'rejected', label: 'Rejected', hint: 'The document is invalid or does not meet the requirement.' },
];

const CAMERA_OPTIONS = [
    { value: 'secure_capture', label: 'Secure capture' },
    { value: 'review_required', label: 'Review required' },
    { value: 'suspicious', label: 'Suspicious capture' },
    { value: 'camera_verification_unavailable', label: 'Not assessed' },
];

const AUTHENTICITY_OPTIONS = [
    { value: 'no_significant_indicators', label: 'No significant indicators' },
    { value: 'review_required', label: 'Review required' },
    { value: 'possible_manipulation', label: 'Possible manipulation' },
    { value: 'assessment_unavailable', label: 'Not assessed' },
];

function isPending(doc) {
    return doc.document_status === 'submitted' || doc.document_status === 'under_verification';
}

function decisionChip(doc) {
    if (isPending(doc)) return DOCUMENT_STATUS.submitted;
    return DOCUMENT_STATUS[doc.document_status] ?? DOCUMENT_STATUS.submitted;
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

export default function StaffDocuments() {
    const { user } = useAuth();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [documents, setDocuments] = useState([]);
    const [sessions, setSessions] = useState([]);
    const [applications, setApplications] = useState([]);
    const [applicants, setApplicants] = useState({});
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('');
    const [type, setType] = useState('');
    const [filtersOpen, setFiltersOpen] = useState(false);

    const [reviewDoc, setReviewDoc] = useState(null);
    const [previewDoc, setPreviewDoc] = useState(null);
    const [reviewForm, setReviewForm] = useState({
        decision: 'verified',
        remarks: '',
        cameraSecurity: 'secure_capture',
        authenticity: 'no_significant_indicators',
    });
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState('');
    const [quickBusyId, setQuickBusyId] = useState(null);
    const [previewUrl, setPreviewUrl] = useState('');
    const [previewLoading, setPreviewLoading] = useState(false);
    const [actionError, setActionError] = useState('');

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const [docs, apps] = await Promise.all([fetchDocumentRows(), fetchStaffApplications()]);
                if (!active) return;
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
                if (!active) return;
                setApplicants(people);
                setSessions(captureSessions);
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

    const activeFilters = [search, status, type].filter(Boolean).length;

    async function openReview(doc) {
        const defaults = screeningDefaults(visionFor(doc), doc);
        setReviewDoc(doc);
        setReviewForm({
            decision: 'verified',
            remarks: doc.remarks ?? '',
            cameraSecurity: defaults.camera,
            authenticity: defaults.authenticity,
        });
        setActionError('');
        setPreviewUrl('');
        if (doc.file_path) {
            setPreviewLoading(true);
            const url = await signedDocumentUrl(doc.file_path);
            setPreviewUrl(url ?? '');
            setPreviewLoading(false);
        }
    }

    /** One-click verify: accepts the document with the screening defaults. */
    async function quickVerify(doc) {
        if (!doc || !user) return;
        setQuickBusyId(doc.id);
        setError('');
        try {
            const defaults = screeningDefaults(visionFor(doc), doc);
            const updated = await recordDocumentDecision({
                document: doc,
                decision: 'verified',
                remarks: '',
                staffId: user.id,
                cameraSecurityStatus: defaults.camera,
                authenticityAssessment: defaults.authenticity,
            });
            setDocuments((prev) => prev.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)));
            setMessage(`${documentLabel(doc.document_type, studentFor(doc).isRenewal)} verified.`);
        } catch (verifyError) {
            setError(verifyError.message);
        } finally {
            setQuickBusyId(null);
        }
    }

    async function submitDecision(event) {
        event.preventDefault();
        if (!reviewDoc || !user) return;
        setSaving(true);
        setActionError('');
        try {
            const updated = await recordDocumentDecision({
                document: reviewDoc,
                decision: reviewForm.decision,
                remarks: reviewForm.remarks.trim(),
                staffId: user.id,
                cameraSecurityStatus: reviewForm.cameraSecurity,
                authenticityAssessment: reviewForm.authenticity,
            });
            setDocuments((prev) => prev.map((doc) => (doc.id === updated.id ? { ...doc, ...updated } : doc)));
            setReviewDoc(null);
        } catch (saveError) {
            setActionError(saveError.message);
        } finally {
            setSaving(false);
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
        { label: 'Awaiting review', value: counts.pending, tone: 'amber', icon: ICONS.eye },
        { label: 'Verified', value: counts.verified, tone: 'green', icon: ICONS.check },
        { label: 'For correction', value: counts.for_correction, tone: 'orange', icon: ICONS.alert },
        { label: 'Rejected', value: counts.rejected, tone: 'red', icon: ICONS.x },
        { label: 'Total documents', value: counts.all, tone: 'navy', icon: ICONS.doc },
    ];

    return (
        <StaffLayout
            title="Document Verification"
            subtitle="Document-only queue: verify each camera-captured requirement here. Accept, evaluate or approve a whole application in Applications."
        >
            <div className="w-full space-y-4">
                <FormError>{error}</FormError>
                {message && <SuccessNote>{message}</SuccessNote>}

                <div className="stat-strip grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                    {stats.map((stat) => (
                        <StatCard
                            key={stat.label}
                            label={stat.label}
                            value={stat.value}
                            tone={stat.tone}
                            icon={stat.icon}
                        />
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
                            {filtered.map((doc) => {
                                const student = studentFor(doc);
                                const chip = decisionChip(doc);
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
                                            { icon: 'calendar', text: doc.submitted_at ? `Submitted ${formatDateTime(doc.submitted_at)}` : 'Not yet submitted' },
                                            doc.current_version ? { icon: 'clock', text: `Version ${doc.current_version}` } : null,
                                            guardianStepLabel(doc.document_type) ? { icon: 'document', text: guardianStepLabel(doc.document_type) } : null,
                                        ]}
                                        actions={
                                            <>
                                                {doc.file_path && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setPreviewDoc(doc)}
                                                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                                    >
                                                        <Icon path={ICONS.eye} className="h-4 w-4" /> Preview
                                                    </button>
                                                )}
                                                {isPending(doc) && (
                                                    <button
                                                        type="button"
                                                        disabled={quickBusyId === doc.id}
                                                        onClick={() => quickVerify(doc)}
                                                        className="inline-flex flex-1 items-center justify-center rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60"
                                                    >
                                                        {quickBusyId === doc.id ? 'Verifying…' : 'Verify'}
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => openReview(doc)}
                                                    className="inline-flex flex-1 items-center justify-center rounded-lg bg-[#0E254B] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#143D73]"
                                                >
                                                    Review
                                                </button>
                                            </>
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
                                        {filtered.map((doc) => {
                                            const student = studentFor(doc);
                                            const chip = decisionChip(doc);
                                            return (
                                                <tr key={doc.id} className="transition-colors hover:bg-slate-50">
                                                    <td data-label="Document" className="px-5 py-3">
                                                        <p className="font-semibold text-slate-800">{documentLabel(doc.document_type, student.isRenewal)}</p>
                                                        <p className="text-[11px] text-slate-400">
                                                            {[guardianStepLabel(doc.document_type), student.isRenewal ? 'Semester renewal' : 'New application'].filter(Boolean).join(' · ')}
                                                        </p>
                                                    </td>
                                                    <td data-label="Student" className="px-5 py-3 font-medium text-slate-700">{student.name}</td>
                                                    <td data-label="Reference" className="px-5 py-3 font-mono text-xs text-slate-600">{student.reference}</td>
                                                    <td data-label="Version" className="px-5 py-3 text-xs text-slate-500">v{doc.current_version ?? 1}</td>
                                                    <td data-label="Submitted" className="px-5 py-3 text-xs text-slate-500">{formatDateTime(doc.submitted_at)}</td>
                                                    <td data-label="Status" className="px-5 py-3"><StatusChip label={chip.label} cls={chip.cls} /></td>
                                                    <td data-label="Actions" className="px-5 py-3">
                                                        <div className="flex items-center gap-2">
                                                            {doc.file_path && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setPreviewDoc(doc)}
                                                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                                                >
                                                                    <Icon path={ICONS.eye} className="h-3.5 w-3.5" /> Preview
                                                                </button>
                                                            )}
                                                            {isPending(doc) && (
                                                                <button
                                                                    type="button"
                                                                    disabled={quickBusyId === doc.id}
                                                                    onClick={() => quickVerify(doc)}
                                                                    className="inline-flex items-center rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60"
                                                                >
                                                                    {quickBusyId === doc.id ? 'Verifying…' : 'Verify'}
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={() => openReview(doc)}
                                                                className="inline-flex items-center rounded-lg bg-[#0E254B] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#143D73]"
                                                            >
                                                                Review
                                                            </button>
                                                            <Link
                                                                to={`/staff/applications/${doc.application_id}`}
                                                                className="text-xs font-semibold text-slate-400 hover:text-[#0E254B]"
                                                            >
                                                                Open
                                                            </Link>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </>
                )}
            </div>

            <Modal
                open={Boolean(reviewDoc)}
                onClose={() => setReviewDoc(null)}
                title="Review document"
                subtitle={reviewDoc ? `${documentLabel(reviewDoc.document_type, studentFor(reviewDoc).isRenewal)} · ${studentFor(reviewDoc).name}` : ''}
                maxWidth="max-w-2xl"
            >
                {reviewDoc && (
                    <form onSubmit={submitDecision} className="space-y-4">
                        <div className="flex items-center justify-end">
                            <Link
                                to={`/staff/applications/${reviewDoc.application_id}`}
                                className="text-xs font-bold text-[#0E254B] hover:underline"
                            >
                                Open full application →
                            </Link>
                        </div>
                        <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                            {previewLoading ? (
                                <div className="flex h-56 items-center justify-center text-xs font-semibold text-slate-400">Loading preview…</div>
                            ) : previewUrl ? (
                                <img src={previewUrl} alt="Captured document" className="max-h-[50vh] w-full object-contain" />
                            ) : (
                                <div className="flex h-28 items-center justify-center px-4 text-center text-xs text-slate-400">
                                    {reviewDoc.file_path ? 'Preview unavailable for this file.' : 'No file captured for this document.'}
                                </div>
                            )}
                        </div>

                        {guardianStepLabel(reviewDoc.document_type) && (
                            <p className="rounded-xl border border-blue-100 bg-blue-50 px-3 py-2 text-[11px] font-medium leading-relaxed text-blue-800">
                                {reviewDoc.document_type === 'parent_id'
                                    ? 'Guardian ID steps 1–2: this one file holds the front and back of the same card. The step 3 selfie is verified as a separate document below.'
                                    : 'Guardian ID step 3: the parent or guardian holding the same ID. Compare the face and ID details with the front-and-back capture.'}
                            </p>
                        )}

                        <DocumentScreening
                            vision={visionFor(reviewDoc)}
                            emptyLabel="No automatic screening was recorded for this capture (submitted before screening was enabled). Verify the file manually."
                        />

                        <div className="space-y-2">
                            {DECISIONS.map((option) => (
                                <label
                                    key={option.value}
                                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                                        reviewForm.decision === option.value
                                            ? 'border-[#0E254B] bg-[#0E254B]/5'
                                            : 'border-slate-200 hover:border-slate-300'
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="decision"
                                        value={option.value}
                                        checked={reviewForm.decision === option.value}
                                        onChange={() => setReviewForm((prev) => ({ ...prev, decision: option.value }))}
                                        className="mt-0.5 h-4 w-4 accent-[#0E254B]"
                                    />
                                    <span>
                                        <span className="block text-sm font-bold text-slate-800">{option.label}</span>
                                        <span className="block text-xs text-slate-500">{option.hint}</span>
                                    </span>
                                </label>
                            ))}
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                            <p className="text-xs font-bold text-slate-700">Security results for this version</p>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                                Defaults come from the automatic capture screening and the preview above — lower either result if the image
                                raises concerns.
                            </p>
                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                <Field label="Camera security">
                                    <Select
                                        value={reviewForm.cameraSecurity}
                                        onChange={(event) => setReviewForm((prev) => ({ ...prev, cameraSecurity: event.target.value }))}
                                    >
                                        {CAMERA_OPTIONS.map((option) => (
                                            <option key={option.value} value={option.value}>{option.label}</option>
                                        ))}
                                    </Select>
                                </Field>
                                <Field label="Document authenticity">
                                    <Select
                                        value={reviewForm.authenticity}
                                        onChange={(event) => setReviewForm((prev) => ({ ...prev, authenticity: event.target.value }))}
                                    >
                                        {AUTHENTICITY_OPTIONS.map((option) => (
                                            <option key={option.value} value={option.value}>{option.label}</option>
                                        ))}
                                    </Select>
                                </Field>
                            </div>
                        </div>

                        <label className="block">
                            <span className="mb-1.5 block text-xs font-semibold text-slate-600">Remarks (visible to the student)</span>
                            <Textarea
                                value={reviewForm.remarks}
                                onChange={(event) => setReviewForm((prev) => ({ ...prev, remarks: event.target.value }))}
                                rows={3}
                                placeholder="Explain the decision, or what the student needs to correct…"
                            />
                        </label>

                        <FormError>{actionError}</FormError>

                        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                            <SecondaryButton type="button" onClick={() => setReviewDoc(null)}>Cancel</SecondaryButton>
                            <PrimaryButton type="submit" disabled={saving}>
                                {saving ? 'Saving…' : 'Save decision'}
                            </PrimaryButton>
                        </div>
                    </form>
                )}
            </Modal>

            <DocumentPreviewModal
                open={Boolean(previewDoc)}
                onClose={() => setPreviewDoc(null)}
                document={previewDoc}
                title={previewDoc ? documentLabel(previewDoc.document_type, studentFor(previewDoc).isRenewal) : 'Document preview'}
                subtitle={previewDoc ? `${studentFor(previewDoc).name} · ${studentFor(previewDoc).reference}` : ''}
            />
        </StaffLayout>
    );
}
