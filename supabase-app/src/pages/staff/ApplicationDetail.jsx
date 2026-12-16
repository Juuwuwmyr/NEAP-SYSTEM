import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import StaffLayout from '@/layouts/StaffLayout';
import { useAuth } from '@/context/AuthContext';
import {
    fetchApplicationById,
    fetchCaptureSessions,
    fetchDocumentRequests,
    fetchDocuments,
    fetchFullApplication,
    fetchVerifications,
    logActivity,
    recordDocumentDecision,
    updateApplicationStaff,
} from '@/lib/data';
import { visionFromSession } from '@/lib/documentVision';
import DocumentScreening, { screeningDefaults } from '@/components/DocumentScreening';
import { supabase } from '@/lib/supabase';
import { sendPush } from '@/lib/push';
import { documentLabel, onlineKeysFor, PHYSICAL_REQUIREMENTS } from '@/constants/scholarship';
import { APPLICATION_STATUS, DOCUMENT_STATUS, ELIGIBILITY_STATUS, formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { EmptyState, SectionCard, StatusChip } from '@/components/ui';
import Modal from '@/components/Modal';
import DocumentPreviewModal from '@/components/DocumentPreviewModal';
import PageSkeleton from '@/components/PageSkeleton';
import { Field, FormError, PrimaryButton, SecondaryButton, Select, Textarea } from '@/components/Form';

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

const DECISIONS = [
    { value: 'verified', label: 'Verified', hint: 'Accept the document and lock it from student edits.' },
    { value: 'for_correction', label: 'For correction', hint: 'Ask the student to capture a better copy.' },
    { value: 'rejected', label: 'Rejected', hint: 'The document is invalid or does not meet the requirement.' },
    { value: 'investigation', label: 'Under investigation', hint: 'Hold the document while the case is checked.' },
];

export default function ApplicationDetail() {
    const { id } = useParams();
    const { user } = useAuth();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [application, setApplication] = useState(null);
    const [details, setDetails] = useState({});
    const [documents, setDocuments] = useState([]);
    const [sessions, setSessions] = useState([]);
    const [verifications, setVerifications] = useState([]);
    const [requests, setRequests] = useState([]);

    const [decision, setDecision] = useState(null); // { document }
    const [previewDoc, setPreviewDoc] = useState(null);
    const [decisionForm, setDecisionForm] = useState({
        status: 'verified',
        remarks: '',
        cameraSecurity: 'secure_capture',
        authenticity: 'no_significant_indicators',
    });
    const [savingDecision, setSavingDecision] = useState(false);
    const [verifyingId, setVerifyingId] = useState(null);

    const [evaluationOpen, setEvaluationOpen] = useState(false);
    const [evaluationForm, setEvaluationForm] = useState({ eligibility: 'pending', evaluation_remarks: '', recommended_for_approval: false });

    const [statusOpen, setStatusOpen] = useState(false);
    const [statusForm, setStatusForm] = useState({ status: 'under_review', remarks: '' });

    const [requestOpen, setRequestOpen] = useState(false);
    const [requestForm, setRequestForm] = useState({ document_type: 'birth_certificate', message: '' });

    const load = useCallback(async () => {
        const app = await fetchApplicationById(id);
        if (!app) throw new Error('This application could not be found.');
        const [full, docs, docRequests] = await Promise.all([
            fetchFullApplication(app.user_id),
            fetchDocuments(app.id),
            fetchDocumentRequests(app.id),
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
        setEvaluationForm({
            eligibility: app.eligibility ?? 'pending',
            evaluation_remarks: app.evaluation_remarks ?? '',
            recommended_for_approval: Boolean(app.recommended_for_approval),
        });
        setStatusForm({ status: app.status ?? 'under_review', remarks: app.remarks ?? '' });
    }, [id]);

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

    /** One-click verify: accepts the document with the screening defaults. */
    const quickVerify = async (doc) => {
        if (!doc || !user) return;
        setVerifyingId(doc.id);
        setError('');
        try {
            const defaults = screeningDefaults(visionFor(doc), doc);
            await recordDocumentDecision({
                document: doc,
                decision: 'verified',
                remarks: '',
                staffId: user.id,
                versionId: null,
                cameraSecurityStatus: defaults.camera,
                authenticityAssessment: defaults.authenticity,
            });
            setMessage(`${documentLabel(doc.document_type, isRenewal)} verified.`);
            await load();
        } catch (verifyError) {
            setError(verifyError.message);
        } finally {
            setVerifyingId(null);
        }
    };

    const saveDecision = async () => {
        if (!decision || !user) return;
        setSavingDecision(true);
        setError('');
        try {
            await recordDocumentDecision({
                document: decision.document,
                decision: decisionForm.status,
                remarks: decisionForm.remarks,
                staffId: user.id,
                versionId: null,
                cameraSecurityStatus: decisionForm.cameraSecurity,
                authenticityAssessment: decisionForm.authenticity,
            });
            setDecision(null);
            setMessage('Document decision saved.');
            await load();
        } catch (saveError) {
            setError(saveError.message);
        } finally {
            setSavingDecision(false);
        }
    };

    const saveEvaluation = async () => {
        try {
            setError('');
            const updated = await updateApplicationStaff(
                application.id,
                {
                    eligibility: evaluationForm.eligibility,
                    evaluation_remarks: evaluationForm.evaluation_remarks || null,
                    recommended_for_approval: evaluationForm.recommended_for_approval,
                },
                `Evaluation saved for ${application.reference_no} (${evaluationForm.eligibility}).`,
            );
            setApplication((prev) => ({ ...prev, ...updated }));
            setEvaluationOpen(false);
            setMessage('Evaluation saved.');
        } catch (saveError) {
            setError(saveError.message);
        }
    };

    const saveStatus = async () => {
        try {
            setError('');
            const now = new Date().toISOString();
            const values = { status: statusForm.status, remarks: statusForm.remarks || null };
            if (['approved', 'rejected'].includes(statusForm.status)) {
                values.reviewed_by = user.id;
                values.reviewed_at = now;
                if (statusForm.status === 'approved') values.eligibility = 'eligible';
            }
            const updated = await updateApplicationStaff(
                application.id,
                values,
                `Application status changed to ${statusForm.status.replace(/_/g, ' ')}.`,
            );
            setApplication((prev) => ({ ...prev, ...updated }));
            setStatusOpen(false);
            setMessage('Application status updated.');
        } catch (saveError) {
            setError(saveError.message);
        }
    };

    const accept = async () => {
        try {
            setError('');
            const updated = await updateApplicationStaff(
                application.id,
                { status: 'under_review', evaluated_by: user.id, evaluated_at: new Date().toISOString() },
                `Application ${application.reference_no} accepted for evaluation.`,
            );
            setApplication((prev) => ({ ...prev, ...updated }));
            setMessage('Application accepted for evaluation.');
        } catch (acceptError) {
            setError(acceptError.message);
        }
    };

    const forward = async () => {
        try {
            setError('');
            const updated = await updateApplicationStaff(
                application.id,
                { forwarded_to_head: true, forwarded_at: new Date().toISOString() },
                `Application ${application.reference_no} forwarded to the NEAP Head.`,
            );
            setApplication((prev) => ({ ...prev, ...updated }));
            setMessage('Application forwarded to the NEAP Head.');
        } catch (forwardError) {
            setError(forwardError.message);
        }
    };

    const sendRequest = async () => {
        try {
            setError('');
            const { data: inserted, error: insertError } = await supabase
                .from('document_requests')
                .insert({
                    application_id: application.id,
                    document_type: requestForm.document_type,
                    message: requestForm.message || null,
                    status: 'requested',
                    requested_by: user.id,
                })
                .select('id')
                .single();
            if (insertError) throw new Error(insertError.message);
            await logActivity({
                action: 'document.request.create',
                category: 'document',
                description: `Requested ${documentLabel(requestForm.document_type, isRenewal)} from ${application.reference_no}.`,
                subjectType: 'application',
                subjectId: application.id,
            });
            sendPush({ kind: 'document_request', id: inserted.id });
            setRequestOpen(false);
            setRequestForm((prev) => ({ ...prev, message: '' }));
            setMessage('Document request sent.');
            await load();
        } catch (requestError) {
            setError(requestError.message);
        }
    };

    const resolveRequest = async (request) => {
        try {
            const { error: updateError } = await supabase
                .from('document_requests')
                .update({ status: 'resolved', resolved_at: new Date().toISOString() })
                .eq('id', request.id);
            if (updateError) throw new Error(updateError.message);
            await logActivity({
                action: 'document.request.resolve',
                category: 'document',
                description: `Resolved document request for ${application.reference_no}.`,
                subjectType: 'application',
                subjectId: application.id,
            });
            await load();
        } catch (resolveError) {
            setError(resolveError.message);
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

    const status = APPLICATION_STATUS[application.status] ?? APPLICATION_STATUS.draft;
    const eligibility = ELIGIBILITY_STATUS[application.eligibility] ?? ELIGIBILITY_STATUS.pending;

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

                <div className="flex flex-wrap gap-2">
                    {application.status === 'submitted' && (
                        <PrimaryButton type="button" onClick={accept}>Accept for evaluation</PrimaryButton>
                    )}
                    <SecondaryButton type="button" onClick={() => setEvaluationOpen(true)}>Evaluate</SecondaryButton>
                    <SecondaryButton type="button" onClick={() => setStatusOpen(true)}>Update status</SecondaryButton>
                    {application.recommended_for_approval && !application.forwarded_to_head && (
                        <SecondaryButton type="button" onClick={forward}>Forward to NEAP Head</SecondaryButton>
                    )}
                    <SecondaryButton type="button" onClick={() => setRequestOpen(true)}>Request document</SecondaryButton>
                </div>

                <div className="grid items-start gap-5 xl:grid-cols-[1.35fr_0.65fr]">
                    <div className="space-y-5">
                        <SectionCard
                            title="Documentary requirements"
                            subtitle="Capture files can be previewed and verified individually. The guardian ID is captured as steps 1–2 (front and back) plus a separate step 3 selfie."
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
                                return (
                                    <div key={key} className="flex flex-col gap-2 border-b border-slate-100 py-3 last:border-0 sm:flex-row sm:items-center sm:justify-between">
                                        <div className="min-w-0">
                                            <p className="text-[13px] font-bold text-slate-800">{label}</p>
                                            <p className="mt-0.5 text-[11px] text-slate-400">
                                                {doc
                                                    ? `Version ${doc.current_version} · submitted ${formatDate(doc.submitted_at)}`
                                                    : 'Not yet submitted — required in person if physical'}
                                            </p>
                                            {stepNote && (
                                                <p className="mt-0.5 text-[11px] font-semibold text-[#0E254B]/70">{stepNote}</p>
                                            )}
                                            {latest?.verification_remarks && (
                                                <p className="mt-1 text-[11px] leading-relaxed text-orange-700">{latest.verification_remarks}</p>
                                            )}
                                        </div>
                                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                                            {selfiePending && <StatusChip label="Step 3 pending" cls="bg-amber-50 text-amber-700 ring-amber-200" />}
                                            {chip && <StatusChip label={chip.label} cls={chip.cls} />}
                                            {doc?.file_path && (
                                                <button type="button" onClick={() => setPreviewDoc(doc)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50">
                                                    Preview
                                                </button>
                                            )}
                                            {isDocPending(doc) && (
                                                <button
                                                    type="button"
                                                    disabled={verifyingId === doc.id}
                                                    onClick={() => quickVerify(doc)}
                                                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:cursor-wait disabled:opacity-60"
                                                >
                                                    {verifyingId === doc.id ? 'Verifying…' : 'Verify'}
                                                </button>
                                            )}
                                            {doc && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const defaults = screeningDefaults(visionFor(doc), doc);
                                                        setDecision({ document: doc });
                                                        setDecisionForm({
                                                            status: 'verified',
                                                            remarks: '',
                                                            cameraSecurity: defaults.camera,
                                                            authenticity: defaults.authenticity,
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
                                            <button type="button" onClick={() => resolveRequest(request)} className="mt-1.5 text-[11px] font-bold text-amber-900 underline">
                                                Mark resolved
                                            </button>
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
                    <DocumentScreening
                        vision={decision ? visionFor(decision.document) : null}
                        emptyLabel="No automatic screening was recorded for this capture. Verify the file manually."
                    />
                    <Field label="Decision" required>
                        <div className="space-y-2">
                            {DECISIONS.map((option) => (
                                <label
                                    key={option.value}
                                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                                        decisionForm.status === option.value
                                            ? 'border-[#0E254B] bg-[#0E254B]/5'
                                            : 'border-slate-200 hover:border-slate-300'
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="decision"
                                        value={option.value}
                                        checked={decisionForm.status === option.value}
                                        onChange={() => setDecisionForm((prev) => ({ ...prev, status: option.value }))}
                                        className="mt-0.5 h-4 w-4 accent-[#0E254B]"
                                    />
                                    <span>
                                        <span className="block text-sm font-bold text-slate-800">{option.label}</span>
                                        <span className="block text-xs text-slate-500">{option.hint}</span>
                                    </span>
                                </label>
                            ))}
                        </div>
                    </Field>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Camera security" hint="Shown to the student">
                            <Select
                                value={decisionForm.cameraSecurity}
                                onChange={(event) => setDecisionForm((prev) => ({ ...prev, cameraSecurity: event.target.value }))}
                            >
                                <option value="secure_capture">Secure capture</option>
                                <option value="review_required">Review required</option>
                                <option value="suspicious">Suspicious capture</option>
                                <option value="camera_verification_unavailable">Not assessed</option>
                            </Select>
                        </Field>
                        <Field label="Document authenticity" hint="Shown to the student">
                            <Select
                                value={decisionForm.authenticity}
                                onChange={(event) => setDecisionForm((prev) => ({ ...prev, authenticity: event.target.value }))}
                            >
                                <option value="no_significant_indicators">No significant indicators</option>
                                <option value="review_required">Review required</option>
                                <option value="possible_manipulation">Possible manipulation</option>
                                <option value="assessment_unavailable">Not assessed</option>
                            </Select>
                        </Field>
                    </div>
                    <Field label="Remarks" hint="Shown to the student">
                        <Textarea
                            value={decisionForm.remarks}
                            onChange={(event) => setDecisionForm((prev) => ({ ...prev, remarks: event.target.value }))}
                            rows={3}
                            placeholder="Reason for the decision, or what needs correcting…"
                        />
                    </Field>
                    <div className="flex justify-end gap-2">
                        <SecondaryButton type="button" onClick={() => setDecision(null)}>Cancel</SecondaryButton>
                        <PrimaryButton type="button" busy={savingDecision} onClick={saveDecision}>Save decision</PrimaryButton>
                    </div>
                </div>
            </Modal>

            <Modal open={evaluationOpen} onClose={() => setEvaluationOpen(false)} title="Application evaluation" subtitle={application.reference_no}>
                <div className="space-y-4">
                    <Field label="Eligibility" required>
                        <Select value={evaluationForm.eligibility} onChange={(event) => setEvaluationForm((prev) => ({ ...prev, eligibility: event.target.value }))}>
                            <option value="pending">Pending evaluation</option>
                            <option value="eligible">Eligible</option>
                            <option value="ineligible">Ineligible</option>
                        </Select>
                    </Field>
                    <Field label="Evaluation remarks">
                        <Textarea
                            value={evaluationForm.evaluation_remarks}
                            onChange={(event) => setEvaluationForm((prev) => ({ ...prev, evaluation_remarks: event.target.value }))}
                            rows={4}
                            placeholder="Assessment of eligibility, requirements and supporting documents…"
                        />
                    </Field>
                    <label className="flex cursor-pointer items-start gap-2 text-[12.5px] text-slate-600">
                        <input
                            type="checkbox"
                            checked={evaluationForm.recommended_for_approval}
                            onChange={(event) => setEvaluationForm((prev) => ({ ...prev, recommended_for_approval: event.target.checked }))}
                            className="mt-0.5 h-4 w-4 rounded accent-[#0E254B]"
                        />
                        Recommend this application for approval by the NEAP Head.
                    </label>
                    <div className="flex justify-end gap-2">
                        <SecondaryButton type="button" onClick={() => setEvaluationOpen(false)}>Cancel</SecondaryButton>
                        <PrimaryButton type="button" onClick={saveEvaluation}>Save evaluation</PrimaryButton>
                    </div>
                </div>
            </Modal>

            <Modal open={statusOpen} onClose={() => setStatusOpen(false)} title="Update application status" subtitle={application.reference_no}>
                <div className="space-y-4">
                    <Field label="Status" required>
                        <Select value={statusForm.status} onChange={(event) => setStatusForm((prev) => ({ ...prev, status: event.target.value }))}>
                            <option value="submitted">Submitted</option>
                            <option value="under_review">Under review</option>
                            <option value="approved">Approved</option>
                            <option value="rejected">Rejected</option>
                            <option value="incomplete">Incomplete</option>
                        </Select>
                    </Field>
                    <Field label="Remarks" hint="Visible to the applicant">
                        <Textarea
                            value={statusForm.remarks}
                            onChange={(event) => setStatusForm((prev) => ({ ...prev, remarks: event.target.value }))}
                            rows={3}
                        />
                    </Field>
                    <div className="flex justify-end gap-2">
                        <SecondaryButton type="button" onClick={() => setStatusOpen(false)}>Cancel</SecondaryButton>
                        <PrimaryButton type="button" onClick={saveStatus}>Update status</PrimaryButton>
                    </div>
                </div>
            </Modal>

            <Modal open={requestOpen} onClose={() => setRequestOpen(false)} title="Request a document" subtitle="The applicant sees this in their requirements page.">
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
                            onChange={(event) => setRequestForm((prev) => ({ ...prev, message: event.target.value }))}
                            rows={3}
                            placeholder="Explain what the applicant needs to submit or correct…"
                        />
                    </Field>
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
