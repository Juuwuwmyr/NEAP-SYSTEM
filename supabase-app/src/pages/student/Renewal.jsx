import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import {
    ensureRenewal,
    fetchApprovedApplication,
    fetchDocuments,
    fetchFullApplication,
    fetchLatestApplication,
    logActivity,
    upsertOwn,
} from '@/lib/data';
import { supabase } from '@/lib/supabase';
import { ONLINE_REQUIREMENTS, SEMESTERS, SCHOOL_YEARS, onlineKeysFor } from '@/constants/scholarship';
import { formatDate } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { Field, FormError, PrimaryButton, SecondaryButton, Select, TextInput } from '@/components/Form';
import PageSkeleton from '@/components/PageSkeleton';

const STEPS = ['Renewal details', 'Updated requirements', 'Declaration & submit'];

function Stepper({ step }) {
    return (
        <div className="flex flex-wrap items-center gap-2">
            {STEPS.map((label, index) => {
                const number = index + 1;
                return (
                    <div key={label} className="flex items-center gap-2">
                        <span
                            className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                                number === step
                                    ? 'bg-emerald-600 text-white'
                                    : number < step
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : 'bg-slate-100 text-slate-400'
                            }`}
                        >
                            {number < step ? <Icon path={ICONS.check} className="h-3 w-3" strokeWidth={3} /> : number}
                        </span>
                        <span className={`text-[11.5px] font-semibold ${number === step ? 'text-[#0E254B]' : 'text-slate-400'}`}>{label}</span>
                        {number < STEPS.length && <span className="h-px w-5 bg-slate-200" />}
                    </div>
                );
            })}
        </div>
    );
}

export default function Renewal() {
    const { user, profile, fullName } = useAuth();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [saved, setSaved] = useState('');
    const [beneficiary, setBeneficiary] = useState(null);
    const [application, setApplication] = useState(null);
    const [education, setEducation] = useState(null);
    const [documents, setDocuments] = useState([]);
    const [step, setStep] = useState(1);
    const [submitting, setSubmitting] = useState(false);
    const [form, setForm] = useState({
        school_year: SCHOOL_YEARS[1] ?? SCHOOL_YEARS[0],
        semester: SEMESTERS[0],
        school_name: '',
        year_level: '',
        gwa: '',
        declaration_name: '',
    });
    const [agreed, setAgreed] = useState({ truth: false, service: false, privacy: false });

    useEffect(() => {
        let active = true;
        (async () => {
            if (!user) return;
            try {
                const [approved, latest, full] = await Promise.all([
                    fetchApprovedApplication(user.id),
                    fetchLatestApplication(user.id),
                    fetchFullApplication(user.id),
                ]);
                if (!active) return;
                setBeneficiary(approved);
                setApplication(latest);
                setEducation(full.education);
                if (latest) {
                    const docs = await fetchDocuments(latest.id).catch(() => []);
                    if (active) setDocuments(docs);
                }
                setForm((prev) => ({
                    ...prev,
                    school_year: approved?.school_year ?? prev.school_year,
                    semester: SEMESTERS[(SEMESTERS.indexOf(approved?.semester) + 1) % SEMESTERS.length] ?? prev.semester,
                    school_name: full.education?.school_name ?? '',
                    year_level: full.education?.year_level ?? '',
                    gwa: full.education?.academic_standing ?? '',
                    declaration_name: fullName || profile?.full_name || '',
                }));
            } catch (loadError) {
                if (active) setError(loadError.message);
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, [user, fullName, profile]);

    const renewalPending =
        application?.application_type === 'renewal' && ['submitted', 'under_review'].includes(application.status);
    const allAgreed = agreed.truth && agreed.service && agreed.privacy;
    const renewalKeys = useMemo(() => onlineKeysFor(true), []);
    const capturedKeys = useMemo(() => new Set(documents.map((doc) => doc.document_type)), [documents]);

    const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

    const submit = async (event) => {
        event.preventDefault();
        if (!allAgreed || !user) return;
        setError('');
        setSaved('');
        setSubmitting(true);
        try {
            if (education) {
                await upsertOwn('educational_backgrounds', user.id, {
                    school_name: form.school_name,
                    year_level: form.year_level,
                    school_type: education.school_type,
                    course_major: education.course_major,
                    academic_standing: form.gwa || education.academic_standing,
                });
            }

            // Only an editable renewal draft may be updated in place; an
            // approved renewal from a past semester needs a brand-new row
            // (owner RLS refuses updates to approved applications).
            const editableRenewal =
                application?.application_type === 'renewal'
                && ['draft', 'incomplete'].includes(application.status);
            const renewal = editableRenewal ? application : await ensureRenewal(user.id);
            if (!['draft', 'incomplete'].includes(renewal.status)) {
                throw new Error('This renewal is already pending review. Wait for NEAP personnel to evaluate it.');
            }

            const now = new Date().toISOString();
            const { data: updatedRows, error: updateError } = await supabase
                .from('applications')
                .update({
                    school_year: form.school_year,
                    semester: form.semester,
                    status: 'submitted',
                    declaration_name: form.declaration_name,
                    declaration_accepted: true,
                    declaration_signed_at: now,
                    submitted_at: now,
                })
                .eq('id', renewal.id)
                .select('id');
            if (updateError) throw new Error(updateError.message);
            if (!updatedRows?.length) {
                throw new Error('Could not submit your renewal — it may already be under review. Refresh the page and try again.');
            }

            await logActivity({
                action: 'application.renewal.submit',
                category: 'application',
                description: `Renewal submitted for ${form.school_year} · ${form.semester}.`,
                subjectType: 'application',
                subjectId: renewal.id,
            });

            setApplication({ ...renewal, ...form, status: 'submitted', submitted_at: now });
            setSaved('Your renewal has been submitted. Capture any updated requirements in My Requirements.');
        } catch (submitError) {
            setError(submitError.message);
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return (
            <StudentLayout title="Semester Renewal" subtitle="Renew your scholarship as a continuing NEAP scholar.">
                <PageSkeleton rows={3} />
            </StudentLayout>
        );
    }

    if (!beneficiary) {
        return (
            <StudentLayout title="Semester Renewal" subtitle="Renewal is available to approved NEAP beneficiaries only.">
                <div className="w-full space-y-5">
                    <FormError>{error}</FormError>
                    <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center shadow-sm sm:p-10">
                        <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                            <Icon path={ICONS.lock} className="h-7 w-7" />
                        </span>
                        <h2 className="text-xl font-extrabold text-[#0E254B]">Renewal is for existing beneficiaries</h2>
                        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-500">
                            Renewal becomes available once your NEAP application has been approved. If you are a first-time
                            applicant, start with the full NEAP application form instead.
                        </p>
                        <div className="mt-6 flex flex-wrap justify-center gap-3">
                            <Link to="/apply" className="rounded-xl bg-[#0E254B] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#143D73]">
                                Apply for NEAP Scholarship
                            </Link>
                            <Link to="/student/tracking" className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50">
                                View application tracking
                            </Link>
                        </div>
                    </div>
                </div>
            </StudentLayout>
        );
    }

    if (renewalPending) {
        return (
            <StudentLayout title="Semester Renewal" subtitle="Your renewal is being evaluated by NEAP personnel.">
                <div className="w-full space-y-5">
                    <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center shadow-sm sm:p-10">
                        <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
                            <Icon path={ICONS.calendar} className="h-7 w-7" />
                        </span>
                        <h2 className="text-xl font-extrabold text-[#0E254B]">Renewal submitted</h2>
                        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-500">
                            Wait for NEAP personnel to evaluate your renewal. Updated requirements can be captured meanwhile.
                        </p>
                        <div className="mt-4 inline-block rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Reference No.</p>
                            <p className="font-mono font-extrabold tracking-wide text-[#0E254B]">{application.reference_no}</p>
                        </div>
                        {(application.school_year || application.semester) && (
                            <p className="mt-3 text-xs text-slate-500">
                                {[application.school_year, application.semester].filter(Boolean).join(' • ')}
                            </p>
                        )}
                        <div className="mt-6 flex flex-wrap justify-center gap-3">
                            <Link to="/student/tracking" className="rounded-xl bg-[#0E254B] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#143D73]">
                                View application tracking
                            </Link>
                            <Link to="/student/requirements" className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50">
                                Capture requirements
                            </Link>
                        </div>
                    </div>
                </div>
            </StudentLayout>
        );
    }

    return (
        <StudentLayout title="Semester Renewal" subtitle="Submit your renewal, then capture updated requirements.">
            <div className="w-full space-y-5">
                <FormError>{error}</FormError>

                <section className="page-hero relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0F3D21] via-[#14532d] to-[#1B6B3A] px-5 py-6 text-white shadow-sm sm:px-7">
                    <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-white/[0.06]" />
                    <div className="relative">
                        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-200/90">Existing beneficiary</p>
                        <h2 className="mt-1.5 text-xl font-extrabold sm:text-2xl">Semester Renewal</h2>
                        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/70">
                            As a continuing NEAP scholar, renew your scholarship for the next semester. Only updated
                            requirements are needed.
                        </p>
                        <span className="mt-3 inline-block rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85 ring-1 ring-white/15">
                            {application?.reference_no ?? beneficiary.reference_no ?? 'Approved scholar'}
                        </span>
                    </div>
                </section>

                {saved && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                        {saved}{' '}
                        <Link to="/student/requirements" className="font-bold underline">
                            Open My Requirements
                        </Link>
                    </div>
                )}

                <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
                        <p className="font-bold text-[#0E254B]">Renewal form</p>
                        <Stepper step={step} />
                    </div>

                    <div className="p-5 sm:p-6">
                        {step === 1 && (
                            <div className="space-y-4">
                                <h3 className="text-sm font-bold text-[#0E254B]">Step 1 — Renewal details</h3>
                                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                    <Field label="School year" required>
                                        <Select value={form.school_year} onChange={set('school_year')}>
                                            {SCHOOL_YEARS.map((year) => (
                                                <option key={year} value={year}>{year}</option>
                                            ))}
                                        </Select>
                                    </Field>
                                    <Field label="Semester" required>
                                        <Select value={form.semester} onChange={set('semester')}>
                                            {SEMESTERS.map((semester) => (
                                                <option key={semester} value={semester}>{semester}</option>
                                            ))}
                                        </Select>
                                    </Field>
                                    <Field label="GWA / Academic standing">
                                        <TextInput value={form.gwa} onChange={set('gwa')} placeholder="e.g. 1.50" />
                                    </Field>
                                    <Field label="School name" required>
                                        <TextInput value={form.school_name} onChange={set('school_name')} />
                                    </Field>
                                    <Field label="Year level" required>
                                        <TextInput value={form.year_level} onChange={set('year_level')} />
                                    </Field>
                                </div>
                                <div className="flex justify-end pt-1">
                                    <PrimaryButton
                                        type="button"
                                        onClick={() => setStep(2)}
                                        disabled={!form.school_name || !form.year_level || !form.school_year || !form.semester}
                                    >
                                        Next
                                        <Icon path={ICONS.chevronRight} className="h-4 w-4" />
                                    </PrimaryButton>
                                </div>
                            </div>
                        )}

                        {step === 2 && (
                            <div className="space-y-4">
                                <h3 className="text-sm font-bold text-[#0E254B]">Step 2 — Updated requirements</h3>
                                <p className="text-sm leading-relaxed text-slate-500">
                                    After submitting, capture the supporting documents with your camera in{' '}
                                    <strong>My Requirements</strong>. The renewal form is submitted in person.
                                </p>

                                <div className="grid gap-3 lg:grid-cols-2">
                                    {renewalKeys.map((key, index) => {
                                        const meta = ONLINE_REQUIREMENTS[key];
                                        return (
                                            <div key={key} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
                                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-500">
                                                    {index + 1}
                                                </span>
                                                <p className="min-w-0 flex-1 text-[13px] font-medium leading-snug text-slate-700">{meta.label}</p>
                                                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10.5px] font-bold ${capturedKeys.has(key) ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'}`}>
                                                    {capturedKeys.has(key) ? 'Captured' : 'Capture online'}
                                                </span>
                                            </div>
                                        );
                                    })}
                                    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
                                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-500">
                                            {renewalKeys.length + 1}
                                        </span>
                                        <p className="min-w-0 flex-1 text-[13px] font-medium leading-snug text-slate-700">Accomplished NEAP Renewal Form</p>
                                        <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-[10.5px] font-bold text-amber-700">In person</span>
                                    </div>
                                </div>

                                <div className="flex justify-between pt-1">
                                    <SecondaryButton type="button" onClick={() => setStep(1)}>
                                        <Icon path={ICONS.arrowLeft} className="h-4 w-4" />
                                        Back
                                    </SecondaryButton>
                                    <PrimaryButton type="button" onClick={() => setStep(3)}>
                                        Next
                                        <Icon path={ICONS.chevronRight} className="h-4 w-4" />
                                    </PrimaryButton>
                                </div>
                            </div>
                        )}

                        {step === 3 && (
                            <form onSubmit={submit} className="space-y-4">
                                <h3 className="text-sm font-bold text-[#0E254B]">Step 3 — Declaration &amp; submit</h3>

                                <div className="grid items-start gap-4 lg:grid-cols-3">
                                    <div className="space-y-4 lg:col-span-2">
                                        <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-5">
                                            {[
                                                { key: 'truth', text: 'I certify that all information and updated requirements I submit are true, correct, and complete.' },
                                                { key: 'service', text: 'I agree to continue rendering the required service obligation and to comply with NEAP rules and policies.' },
                                                { key: 'privacy', text: 'I authorize NEAP to collect, process, and verify my personal information under the Data Privacy Act of 2012.' },
                                            ].map((clause) => (
                                                <label key={clause.key} className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-slate-700">
                                                    <input
                                                        type="checkbox"
                                                        checked={agreed[clause.key]}
                                                        onChange={(event) => setAgreed((prev) => ({ ...prev, [clause.key]: event.target.checked }))}
                                                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-[#0E254B] accent-[#0E254B]"
                                                    />
                                                    <span>{clause.text}</span>
                                                </label>
                                            ))}
                                        </div>

                                        <Field label="Full name (digital signature)" required>
                                            <TextInput value={form.declaration_name} onChange={set('declaration_name')} placeholder="Type your full name" />
                                        </Field>

                                        {!allAgreed && <p className="text-[12px] font-semibold text-amber-600">Check all three statements to continue.</p>}
                                    </div>

                                    <div className="rounded-xl border border-slate-200 bg-white p-4 text-[12px] leading-relaxed text-slate-500">
                                        <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">Summary</p>
                                        <p className="text-sm font-semibold text-[#0E254B]">{form.school_year} • {form.semester}</p>
                                        <p className="mt-1">{form.year_level}</p>
                                        <p className="mt-0.5">{form.school_name}</p>
                                        <p className="mt-2 border-t border-slate-100 pt-2">
                                            {renewalKeys.length} requirements to capture with the camera, plus the renewal form in person.
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                    <SecondaryButton type="button" onClick={() => setStep(2)}>
                                        <Icon path={ICONS.arrowLeft} className="h-4 w-4" />
                                        Back
                                    </SecondaryButton>
                                    <PrimaryButton type="submit" busy={submitting} disabled={!allAgreed || !form.declaration_name} className="!bg-[#14532d] hover:!bg-[#0F3D21]">
                                        Submit renewal
                                    </PrimaryButton>
                                </div>
                            </form>
                        )}
                    </div>
                </div>

                <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
                        <Icon path={ICONS.alert} className="h-[18px] w-[18px]" />
                    </span>
                    <p className="text-[13px] leading-relaxed text-amber-800">
                        Renewal is processed only after your service obligation from the previous semester is completed and
                        verified by NEAP.
                    </p>
                </div>

                <p className="text-[11px] text-slate-400">Previous renewal submitted {formatDate(beneficiary.reviewed_at)}</p>
            </div>
        </StudentLayout>
    );
}
