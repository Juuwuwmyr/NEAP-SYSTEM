import { useState } from 'react';
import { Link, router, useForm } from '@inertiajs/react';
import StudentLayout from '@/Layouts/StudentLayout';
import { SEMESTERS, SCHOOL_YEARS, documentLabel } from '@/constants/scholarship';

// Renewal requirements captured with the camera (transcript replaces the old paper copy).
const CAMERA_RENEWAL_KEYS = ['birth_certificate', 'residency_cert', 'enrollment_cert', 'good_moral', 'transcript'];
const cameraDocs = CAMERA_RENEWAL_KEYS.map((key) => ({ key, label: documentLabel(key, true) }));

const STEPS = [
    { number: 1, label: 'Renewal Details' },
    { number: 2, label: 'Updated Requirements' },
    { number: 3, label: 'Declaration & Submit' },
];

function Stepper({ step }) {
    return (
        <div className="flex items-center gap-2">
            {STEPS.map((s) => (
                <div key={s.number} className="flex items-center gap-2">
                    <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ${
                        s.number === step
                            ? 'bg-emerald-600 text-white'
                            : s.number < step
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-100 text-slate-400'
                    }`}>
                        {s.number < step ? '✓' : s.number}
                    </div>
                    <span className={`text-xs font-semibold hidden sm:block ${s.number === step ? 'text-[#0E254B]' : 'text-slate-400'}`}>
                        {s.label}
                    </span>
                    {s.number < STEPS.length && <div className="w-6 h-px bg-slate-200" />}
                </div>
            ))}
        </div>
    );
}

function Field({ label, error, children }) {
    return (
        <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">{label}</label>
            {children}
            {error && <p className="text-red-500 text-xs mt-1">{error}</p>}
        </div>
    );
}

const inputClass = 'w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-700 bg-white focus:outline-none focus:border-[#0E254B] focus:ring-2 focus:ring-[#0E254B]/15 transition';

export default function Renewal({ application, education, isBeneficiary, auth, flash }) {
    const renewalPending = application?.application_type === 'renewal'
        && ['submitted', 'under_review'].includes(application?.status);

    const [step, setStep] = useState(1);
    const [agreed, setAgreed] = useState({ truth: false, service: false, privacy: false });

    const { data, setData, post, processing, errors } = useForm({
        school_year: SCHOOL_YEARS[1],
        semester: SEMESTERS[0],
        school_name: education?.school_name ?? '',
        year_level: education?.year_level ?? '',
        gwa: education?.academic_standing ?? '',
        declaration_name: auth?.user?.name ?? '',
    });

    const allAgreed = agreed.truth && agreed.service && agreed.privacy;

    function goNext() {
        if (step === 1) {
            if (!data.school_name || !data.year_level || !data.school_year || !data.semester) return;
            setStep(2);
        } else if (step === 2) {
            setStep(3);
        }
    }

    function submit(e) {
        e.preventDefault();
        if (!allAgreed) return;

        router.post(route('student.renewal.submit'), {
            school_year: data.school_year,
            semester: data.semester,
            school_name: data.school_name,
            year_level: data.year_level,
            gwa: data.gwa ?? '',
            declaration_name: data.declaration_name,
            declaration_accepted: true,
        });
    }

    // ── Not an approved beneficiary ──────────────────────────────────────────
    if (!isBeneficiary) {
        return (
            <StudentLayout
                title="Semester Renewal"
                subtitle="Renewal is available to approved NEAP beneficiaries only."
                auth={auth}
            >
                <div className="w-full space-y-5">
                    {flash?.error && (
                        <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl px-5 py-3 text-sm font-medium">
                            {flash.error}
                        </div>
                    )}
                    <div className="bg-white rounded-2xl p-8 sm:p-10 shadow-sm border border-slate-200/70 text-center">
                        <span className="inline-flex w-14 h-14 rounded-2xl bg-slate-100 items-center justify-center mb-4 text-slate-400">
                            <svg className="w-7 h-7" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                            </svg>
                        </span>
                        <h2 className="font-extrabold text-[#0E254B] text-xl mb-2">Semester Renewal is for Existing Beneficiaries</h2>
                        <p className="text-sm text-slate-500 leading-relaxed max-w-md mx-auto">
                            Renewal becomes available once your NEAP application has been approved.
                            If you are a first-time applicant, start with the full NEAP Application Form instead.
                        </p>
                        <div className="flex flex-wrap justify-center gap-3 mt-6">
                            <Link
                                href={route('apply.index')}
                                className="px-5 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-bold hover:bg-[#143D73] transition-colors"
                            >
                                Apply for NEAP Scholarship
                            </Link>
                            <Link
                                href={route('student.tracking')}
                                className="px-5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold text-slate-600 hover:bg-slate-50 transition-colors"
                            >
                                View Application Tracking
                            </Link>
                        </div>
                    </div>
                </div>
            </StudentLayout>
        );
    }

    // ── Renewal already submitted ────────────────────────────────────────────
    if (renewalPending) {
        return (
            <StudentLayout
                title="Semester Renewal"
                subtitle="Your submission is now being evaluated by NEAP personnel."
                auth={auth}
            >
                <div className="w-full space-y-5">
                    {flash?.success && (
                        <div className="bg-green-50 border border-green-200 text-green-800 rounded-xl px-5 py-3 text-sm font-medium">
                            {flash.success}
                        </div>
                    )}
                    <div className="bg-white rounded-2xl p-8 sm:p-10 shadow-sm border border-slate-200/70 text-center">
                        <span className="inline-flex w-14 h-14 rounded-2xl bg-amber-100 text-amber-600 items-center justify-center mb-4">
                            <svg className="w-7 h-7" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                            </svg>
                        </span>
                        <h2 className="font-extrabold text-[#0E254B] text-xl mb-2">Renewal Submitted</h2>
                        <p className="text-sm text-slate-500 leading-relaxed max-w-md mx-auto">
                            Your semester renewal is under review. Wait for NEAP personnel to evaluate the application.
                        </p>
                        <div className="inline-block mt-4 px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200">
                            <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">Reference No.</p>
                            <p className="font-extrabold text-[#0E254B] tracking-wider">{application?.reference_no}</p>
                        </div>
                        {(application?.school_year || application?.semester) && (
                            <p className="text-xs text-slate-500 mt-3">
                                {[application?.school_year, application?.semester].filter(Boolean).join(' • ')}
                            </p>
                        )}
                        <div className="mt-6">
                            <Link
                                href={route('student.tracking')}
                                className="px-5 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-bold hover:bg-[#143D73] transition-colors"
                            >
                                View Application Tracking
                            </Link>
                        </div>
                    </div>
                </div>
            </StudentLayout>
        );
    }

    // ── Renewal form ─────────────────────────────────────────────────────────
    return (
        <StudentLayout title="Semester Renewal" auth={auth} hideHeading>
            <div className="w-full space-y-5">

                <div className="page-hero relative overflow-hidden bg-gradient-to-br from-[#0F3D21] via-[#14532d] to-[#1B6B3A] rounded-2xl p-6 sm:p-7 text-white ring-1 ring-black/5">
                    <div className="pointer-events-none absolute -right-16 -top-20 w-56 h-56 rounded-full bg-white/[0.06]" />
                    <div className="relative">
                        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-200/90">Existing Beneficiary</p>
                        <h2 className="font-extrabold text-xl sm:text-2xl mt-1.5 mb-2">Semester Renewal</h2>
                        <p className="text-white/70 text-sm leading-relaxed max-w-2xl">
                            As a continuing NEAP scholar, renew your scholarship for the next semester.
                            Only updated requirements are needed, depending on NEAP policy.
                        </p>
                        <div className="mt-3 inline-block px-3 py-1 rounded-full bg-white/10 ring-1 ring-white/15 text-white/85 text-xs font-semibold">
                            Ref. {application?.reference_no ?? 'Approved Scholar'}
                        </div>
                    </div>
                </div>

                <div className="bg-white rounded-2xl shadow-sm border border-slate-200/70 overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                        <p className="font-bold text-[#0E254B]">Renewal Form</p>
                        <Stepper step={step} />
                    </div>

                    <div className="p-6 sm:p-7">
                        {/* Step 1 — Renewal details */}
                        {step === 1 && (
                            <div className="space-y-4">
                                <h3 className="text-sm font-bold text-[#0E254B]">Step 1 — Renewal Details</h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                    <Field label="School Year *" error={errors.school_year}>
                                        <select value={data.school_year} onChange={(e) => setData('school_year', e.target.value)} className={inputClass}>
                                            {SCHOOL_YEARS.map((sy) => <option key={sy} value={sy}>{sy}</option>)}
                                        </select>
                                    </Field>
                                    <Field label="Semester *" error={errors.semester}>
                                        <select value={data.semester} onChange={(e) => setData('semester', e.target.value)} className={inputClass}>
                                            {SEMESTERS.map((sem) => <option key={sem} value={sem}>{sem}</option>)}
                                        </select>
                                    </Field>
                                    <Field label="GWA / Academic Standing" error={errors.gwa}>
                                        <input type="text" value={data.gwa} onChange={(e) => setData('gwa', e.target.value)} className={inputClass} placeholder="e.g. 1.50" />
                                    </Field>
                                    <Field label="School Name *" error={errors.school_name}>
                                        <input type="text" value={data.school_name} onChange={(e) => setData('school_name', e.target.value)} className={inputClass} />
                                    </Field>
                                    <Field label="Year Level *" error={errors.year_level}>
                                        <input type="text" value={data.year_level} onChange={(e) => setData('year_level', e.target.value)} className={inputClass} />
                                    </Field>
                                </div>
                                <div className="flex justify-end pt-2">
                                    <button
                                        type="button"
                                        onClick={goNext}
                                        disabled={!data.school_name || !data.year_level}
                                        className="px-6 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-bold hover:bg-[#143D73] disabled:opacity-50 transition-colors"
                                    >
                                        Next →
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Step 2 — Updated requirements (camera + face-to-face) */}
                        {step === 2 && (
                            <div className="space-y-4">
                                <h3 className="text-sm font-bold text-[#0E254B]">Step 2 — Updated Requirements</h3>
                                <p className="text-sm text-slate-500">
                                    After submitting, capture the supporting documents with your camera in <strong>My Requirements</strong>.
                                    The renewal form is submitted in person.
                                </p>

                                <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex items-start gap-3">
                                    <span className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                                        <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 1-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z" />
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z" />
                                        </svg>
                                    </span>
                                    <div>
                                        <p className="text-sm font-bold text-blue-900">Camera capture is required</p>
                                        <p className="text-xs text-blue-800/80 mt-1 leading-relaxed">
                                            Capture each supporting document with your device camera — gallery and file uploads are not accepted.
                                            If your camera is unavailable, visit the NEAP Office for staff-assisted capture.
                                        </p>
                                        <Link href={route('student.requirements')} className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 hover:text-blue-900">
                                            Open My Requirements
                                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                                            </svg>
                                        </Link>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                    {cameraDocs.map((doc, index) => (
                                        <div key={doc.key} className="flex items-center gap-3 p-3 bg-white border border-slate-200 rounded-xl">
                                            <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center text-xs font-bold shrink-0">
                                                {index + 1}
                                            </span>
                                            <div className="flex-1 text-sm font-medium text-slate-700">{doc.label}</div>
                                            <span className="shrink-0 inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-700">
                                                Capture online
                                            </span>
                                        </div>
                                    ))}
                                    <div className="flex items-center gap-3 p-3 bg-white border border-slate-200 rounded-xl">
                                        <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center text-xs font-bold shrink-0">
                                            {cameraDocs.length + 1}
                                        </span>
                                        <div className="flex-1 text-sm font-medium text-slate-700">Accomplished NEAP Renewal Form</div>
                                        <span className="shrink-0 inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">
                                            Submit in person
                                        </span>
                                    </div>
                                </div>

                                <div className="flex justify-between pt-2">
                                    <button type="button" onClick={() => setStep(1)} className="px-5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors">
                                        ← Back
                                    </button>
                                    <button
                                        type="button"
                                        onClick={goNext}
                                        className="px-6 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-bold hover:bg-[#143D73] transition-colors"
                                    >
                                        Next →
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Step 3 — Declaration & submit */}
                        {step === 3 && (
                            <form onSubmit={submit} className="space-y-4">
                                <h3 className="text-sm font-bold text-[#0E254B]">Step 3 — Declaration &amp; Submit</h3>

                                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
                                    <div className="lg:col-span-2 space-y-4">
                                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
                                            {[
                                                { key: 'truth',   text: 'I certify that all information and updated requirements I submitted are true, correct, and complete.' },
                                                { key: 'service', text: 'I agree to continue rendering the required service obligation and to comply with NEAP rules and policies.' },
                                                { key: 'privacy', text: 'I authorize NEAP to collect, process, and verify my personal information in accordance with the Data Privacy Act of 2012.' },
                                            ].map((clause) => (
                                                <label key={clause.key} className="flex items-start gap-3 text-sm text-slate-700 leading-relaxed cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={agreed[clause.key]}
                                                        onChange={(e) => setAgreed((prev) => ({ ...prev, [clause.key]: e.target.checked }))}
                                                        className="mt-0.5 w-4 h-4 accent-[#0E254B] shrink-0"
                                                    />
                                                    <span>{clause.text}</span>
                                                </label>
                                            ))}
                                        </div>

                                        <Field label="Full Name (digital signature) *" error={errors.declaration_name}>
                                            <input
                                                type="text"
                                                value={data.declaration_name}
                                                onChange={(e) => setData('declaration_name', e.target.value)}
                                                className={inputClass}
                                                placeholder="Type your full name"
                                            />
                                        </Field>

                                        {errors.declaration_accepted && <p className="text-red-500 text-xs">{errors.declaration_accepted}</p>}
                                        {!allAgreed && <p className="text-xs text-amber-600">Check all three statements to continue.</p>}
                                    </div>

                                    <div className="bg-white border border-slate-200 rounded-xl p-4 text-xs text-slate-500 leading-relaxed">
                                        <p className="font-bold text-slate-600 mb-2 uppercase tracking-wider text-[10px]">Summary</p>
                                        <p className="text-sm font-semibold text-[#0E254B]">{data.school_year} • {data.semester}</p>
                                        <p className="mt-1">{data.year_level}</p>
                                        <p className="mt-0.5">{data.school_name}</p>
                                        <p className="mt-2 pt-2 border-t border-slate-100">
                                            {cameraDocs.length} requirements to capture with the camera, plus the renewal form in person
                                        </p>
                                    </div>
                                </div>

                                <div className="flex justify-between pt-2">
                                    <button type="button" onClick={() => setStep(2)} className="px-5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors">
                                        ← Back
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={processing || !allAgreed}
                                        className="px-7 py-2.5 rounded-xl bg-[#14532d] text-white text-sm font-bold hover:bg-[#0f3d21] disabled:opacity-50 transition-colors"
                                    >
                                        {processing ? 'Submitting…' : 'Submit Renewal'}
                                    </button>
                                </div>
                            </form>
                        )}
                    </div>
                </div>

                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex items-start gap-3">
                    <span className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                        <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
                        </svg>
                    </span>
                    <p className="text-sm text-amber-800 leading-relaxed">
                        Renewal is processed only after your service obligation from the previous semester is completed and verified by NEAP.
                    </p>
                </div>

            </div>
        </StudentLayout>
    );
}
