import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import {
    ensureApplication,
    fetchApprovedApplication,
    fetchDocuments,
    fetchFullApplication,
    logActivity,
    resubmitApplication,
    rpcErrorMessage,
    signedDocumentUrl,
    submitApplication as submitApplicationRpc,
    upsertOwn,
} from '@/lib/data';
import { supabase, DOCUMENT_BUCKET } from '@/lib/supabase';
import {
    APPLICATION_STEPS,
    ONLINE_REQUIREMENTS,
    PHYSICAL_REQUIREMENTS,
    SERVICE_OBLIGATIONS,
    onlineKeysFor,
} from '@/constants/scholarship';
import CameraCaptureModal from '@/components/CameraCaptureModal';
import PageSkeleton from '@/components/PageSkeleton';
import SchoolSelect from '@/components/SchoolSelect';
import { Spinner } from '@/components/Form';
import { invalidateData } from '@/lib/queryCache';
import {
    MUNICIPALITY_NAMES,
    PROVINCE,
    barangaysOf,
    composeAddress,
    splitAddress,
    withSavedOption,
} from '@/lib/address';

const STEPS = APPLICATION_STEPS.map((label, index) => ({ number: index + 1, label }));
const TOTAL_STEPS = STEPS.length;

const INPUT =
    'w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-700 bg-white focus:outline-none focus:border-[#0E254B] focus:ring-2 focus:ring-[#0E254B]/15 transition';

const SERVICE_LABELS = SERVICE_OBLIGATIONS.reduce((map, item) => {
    map[item.key] = item.label;
    return map;
}, {});

const emptySibling = () => ({ name: '', age: '', grade_school: '' });

// The portal serves college applicants only.
const COLLEGE_YEAR_LEVELS = ['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'];

// Keep typed values inside what the printed NEAP form can accept.
const NAME_CHARS = /[^A-Za-zÑñ.' -]/g;
const TEXT_CHARS = /[^A-Za-zÑñ0-9.,&'()#\-/ ]/g;
const PHONE_CHARS = /[^0-9]/g;

const cleanName = (value) => String(value ?? '').replace(NAME_CHARS, '').replace(/\s{2,}/g, ' ').slice(0, 60);
const cleanText = (value, max = 120) => String(value ?? '').replace(TEXT_CHARS, '').slice(0, max);
const cleanDigits = (value, max = 11) => String(value ?? '').replace(PHONE_CHARS, '').slice(0, max);
const cleanDecimal = (value, max = 6) => String(value ?? '').replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1').slice(0, max);

const NAME_RE = /^[A-Za-zÑñ][A-Za-zÑñ.' -]{0,59}$/;
const PHONE_RE = /^09\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

function StepSegments({ current, completed }) {
    return (
        <div className="flex items-center gap-1 sm:gap-2">
            {STEPS.map((s) => {
                const active = s.number === current;
                const done = completed.includes(s.number) && !active;
                return (
                    <span
                        key={s.number}
                        className={`h-1.5 flex-1 rounded-full transition-colors ${
                            active ? 'bg-[#0E254B]' : done ? 'bg-emerald-500' : 'bg-slate-200'
                        }`}
                    />
                );
            })}
        </div>
    );
}

function Sidebar({ step, completed }) {
    return (
        <div className="hidden lg:flex flex-col w-64 shrink-0 bg-white rounded-2xl shadow-sm border border-slate-200/70 p-5 self-start sticky top-6">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400 mb-4">Application Steps</p>
            <ul className="space-y-2">
                {STEPS.map((s) => {
                    const done = completed.includes(s.number);
                    const active = step === s.number;
                    return (
                        <li
                            key={s.number}
                            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                                active ? 'bg-[#0E254B] text-white' : done ? 'text-slate-600' : 'text-slate-400'
                            }`}
                        >
                            <span
                                className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-xs font-bold border-2 ${
                                    active ? 'border-white text-white' : done ? 'border-green-500 bg-green-500 text-white' : 'border-slate-300 text-slate-400'
                                }`}
                            >
                                {done && !active ? (
                                    <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                    </svg>
                                ) : (
                                    s.number
                                )}
                            </span>
                            {s.label}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

function Field({ label, required, children }) {
    return (
        <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
                {label}
                {required ? ' *' : ''}
            </label>
            {children}
        </div>
    );
}

function TextField({ label, value, onChange, type = 'text', placeholder = '', maxLength, min, max }) {
    return (
        <Field label={label}>
            <input
                type={type}
                value={value ?? ''}
                onChange={(event) => onChange(event.target.value)}
                placeholder={placeholder}
                maxLength={maxLength}
                min={min}
                max={max}
                className={INPUT}
            />
        </Field>
    );
}

function SelectField({ label, value, onChange, options, placeholder = 'Select…', disabled = false }) {
    return (
        <Field label={label}>
            <select
                value={value ?? ''}
                onChange={(event) => onChange(event.target.value)}
                disabled={disabled}
                className={`${INPUT} ${disabled ? 'bg-slate-50 text-slate-400' : ''}`}
            >
                <option value="">{placeholder}</option>
                {options.map((option) => (
                    <option key={option} value={option}>{option}</option>
                ))}
            </select>
        </Field>
    );
}

function StepFooter({ onBack, onNext, busy, disabled, nextLabel = 'Next →', extra }) {
    return (
        <div className="flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:border-t-0 sm:pt-2">
            {onBack ? (
                <button
                    type="button"
                    onClick={onBack}
                    className="inline-flex w-full items-center justify-center rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:w-auto sm:py-2.5"
                >
                    ← Back
                </button>
            ) : (
                <span className="hidden sm:block" />
            )}
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                {extra}
                <button
                    type="button"
                    onClick={onNext}
                    disabled={busy || disabled}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0E254B] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#143D73] disabled:opacity-60 sm:w-auto sm:py-2.5"
                >
                    {busy && <Spinner className="h-4 w-4" />}
                    {busy ? 'Saving…' : nextLabel}
                </button>
            </div>
        </div>
    );
}

function StepHeading({ number, title, children }) {
    return (
        <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Step {number} of {TOTAL_STEPS}</p>
            <h2 className="mt-0.5 text-[17px] font-extrabold leading-snug text-[#0E254B] sm:text-lg">{title}</h2>
            {children && <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500 sm:text-sm">{children}</p>}
        </div>
    );
}

function ReviewRow({ label, value }) {
    return (
        <div className="flex flex-col gap-0.5 border-b border-slate-100 py-1.5 last:border-0 sm:flex-row sm:gap-2 sm:py-1">
            <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 sm:w-44 sm:shrink-0 sm:text-xs sm:font-normal sm:normal-case sm:tracking-normal sm:text-slate-500">{label}</span>
            <span className="min-w-0 break-words text-[13px] font-medium leading-snug text-slate-800 sm:text-sm">{value || '—'}</span>
        </div>
    );
}

function ReviewSection({ title, children }) {
    return (
        <div className="space-y-1 rounded-xl bg-slate-50 p-3.5 sm:p-4">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#0E254B]">{title}</h3>
            {children}
        </div>
    );
}

export default function ApplicationWizard() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const stepParam = searchParams.get('step');

    const [loading, setLoading] = useState(true);
    const [application, setApplication] = useState(null);
    const [documents, setDocuments] = useState([]);
    const [step, setStep] = useState(() => {
        const requested = Number(searchParams.get('step'));
        return Number.isFinite(requested) && requested >= 1 && requested <= TOTAL_STEPS
            ? Math.floor(requested) - 1
            : 0;
    });
    const [busy, setBusy] = useState(false);
    const [blocked, setBlocked] = useState('');
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [captureFor, setCaptureFor] = useState(null);
    const [photoFile, setPhotoFile] = useState(null);
    const [photoPreview, setPhotoPreview] = useState(null);

    const [personal, setPersonal] = useState({
        last_name: '', given_name: '', middle_name: '', house_no: '', street_sitio: '', barangay: '',
        municipality: 'Naujan', province: 'Oriental Mindoro', birthday: '', age: '', civil_status: 'single',
        contact_no: '', place_of_birth: '', height: '', weight: '', email_address: '', special_skills: '', photo: '',
    });
    const [education, setEducation] = useState({ school_name: '', year_level: '', school_type: 'public', course_major: '', academic_standing: '' });
    const [serviceWilling, setServiceWilling] = useState(false);
    const [serviceChoice, setServiceChoice] = useState('');
    const [family, setFamily] = useState({ father_name: '', father_occupation: '', mother_name: '', mother_occupation: '', contact_numbers: '', address: '', household_annual_income: '', siblings: [emptySibling(), emptySibling(), emptySibling(), emptySibling()] });
    const [guardian, setGuardian] = useState({ name: '', relationship: '', occupation: '', contact_no: '', address: '', signature: '' });
    const [declarationName, setDeclarationName] = useState('');
    const [declarationAccepted, setDeclarationAccepted] = useState(false);
    const [serviceAgreed, setServiceAgreed] = useState(false);
    const [privacyAgreed, setPrivacyAgreed] = useState(false);

    const isRenewal = application?.application_type === 'renewal';
    const onlineKeys = onlineKeysFor(isRenewal);
    const locked = Boolean(application && ['submitted', 'under_review', 'approved', 'waitlisted'].includes(application.status));

    // Keep the visible step in sync when the deep link changes (for example,
    // the dashboard's "Continue Your Application" button), without remounting.
    useEffect(() => {
        const requested = Number(stepParam);
        if (Number.isFinite(requested) && requested >= 1 && requested <= TOTAL_STEPS) {
            setStep(Math.floor(requested) - 1);
        }
    }, [stepParam]);

    const documentMap = useMemo(() => Object.fromEntries(documents.map((doc) => [doc.document_type, doc])), [documents]);

    useEffect(() => {
        let active = true;
        (async () => {
            if (!user) return;
            try {
                let app;
                try {
                    app = await ensureApplication(user.id);
                } catch (gateError) {
                    // Approved scholars cannot start a new application while
                    // re-application is closed, but they can still open their
                    // approved application in read-only mode through ?step=.
                    const requestedStep = Number(stepParam);
                    const reviewing = Number.isFinite(requestedStep) && requestedStep >= 1 && requestedStep <= TOTAL_STEPS;
                    if (gateError?.code === 'REAPPLICATION_CLOSED' && reviewing) {
                        app = await fetchApprovedApplication(user.id);
                    }
                    if (!app) throw gateError;
                }
                if (!app) throw new Error('Could not open your application.');
                const full = await fetchFullApplication(user.id);
                const docs = await fetchDocuments(app.id);
                if (!active) return;

                setApplication(app);
                setDocuments(docs);

                if (full.applicant) {
                    setPersonal({
                        last_name: full.applicant.last_name ?? '', given_name: full.applicant.given_name ?? '',
                        middle_name: full.applicant.middle_name ?? '', house_no: full.applicant.house_no ?? '',
                        street_sitio: full.applicant.street_sitio ?? '', barangay: full.applicant.barangay ?? '',
                        municipality: full.applicant.municipality ?? 'Naujan', province: full.applicant.province ?? 'Oriental Mindoro',
                        birthday: full.applicant.birthday ? String(full.applicant.birthday).slice(0, 10) : '',
                        age: full.applicant.age ?? '', civil_status: full.applicant.civil_status ?? 'single',
                        contact_no: full.applicant.contact_no ?? '', place_of_birth: full.applicant.place_of_birth ?? '',
                        height: full.applicant.height ?? '', weight: full.applicant.weight ?? '',
                        email_address: full.applicant.email_address ?? '', special_skills: full.applicant.special_skills ?? '',
                        photo: full.applicant.photo ?? '',
                    });
                    if (full.applicant.photo) {
                        if (String(full.applicant.photo).startsWith('http')) {
                            setPhotoPreview(full.applicant.photo);
                        } else {
                            signedDocumentUrl(full.applicant.photo).then((url) => {
                                if (active && url) setPhotoPreview(url);
                            });
                        }
                    }
                }
                if (full.education) {
                    setEducation({
                        school_name: full.education.school_name ?? '', year_level: full.education.year_level ?? '',
                        school_type: full.education.school_type ?? 'public', course_major: full.education.course_major ?? '',
                        academic_standing: full.education.academic_standing ?? '',
                    });
                }
                if (full.family) {
                    const rows = Array.isArray(full.family.siblings) ? full.family.siblings : [];
                    setFamily({
                        father_name: full.family.father_name ?? '', father_occupation: full.family.father_occupation ?? '',
                        mother_name: full.family.mother_name ?? '', mother_occupation: full.family.mother_occupation ?? '',
                        contact_numbers: full.family.contact_numbers ?? '', address: full.family.address ?? '',
                        household_annual_income: full.family.household_annual_income ?? '',
                        siblings: [...rows.slice(0, 4), ...Array.from({ length: Math.max(0, 4 - rows.length) }, emptySibling)],
                    });
                }
                if (full.guardian) {
                    setGuardian({
                        name: full.guardian.name ?? '', relationship: full.guardian.relationship ?? '',
                        occupation: full.guardian.occupation ?? '', contact_no: full.guardian.contact_no ?? '',
                        address: full.guardian.address ?? '', signature: full.guardian.signature ?? '',
                    });
                }

                setServiceWilling(Boolean(app.service_obligation_willing));
                setServiceChoice(app.service_obligation_choice ?? '');
                setDeclarationName(app.declaration_name ?? '');
                setDeclarationAccepted(Boolean(app.declaration_accepted));
                setServiceAgreed(Boolean(app.declaration_accepted));
                setPrivacyAgreed(Boolean(app.declaration_accepted));

                // Continue where the student left off. An explicit ?step= link
                // (e.g. the dashboard CTA) always wins; otherwise resume at the
                // first section that has not been filled in yet.
                const requested = Number(searchParams.get('step'));
                const hasRequestedStep = Number.isFinite(requested) && requested >= 1 && requested <= TOTAL_STEPS;
                if (!hasRequestedStep) {
                    const hasPersonal = Boolean(full.applicant?.last_name && full.applicant?.given_name);
                    const hasEducation = Boolean(full.education?.school_name && full.education?.year_level);
                    const hasFamily = Boolean(full.family?.father_name || full.family?.mother_name);
                    const hasDeclaration = Boolean(app.declaration_accepted);
                    const resumeAtLocked = ['submitted', 'under_review', 'approved', 'waitlisted'].includes(app.status);

                    let resumeStep = 1;
                    if (hasPersonal) resumeStep = 2;
                    if (hasPersonal && hasEducation) resumeStep = 3;
                    if (hasPersonal && hasEducation && hasFamily) resumeStep = 4;
                    // Step 4 is the documentary requirements briefing; it has no
                    // saved fields, so it is always treated as complete.
                    if (hasPersonal && hasEducation && hasFamily && hasDeclaration) resumeStep = 6;
                    if (resumeAtLocked) resumeStep = 6;

                    setStep(resumeStep - 1);
                }
            } catch (loadError) {
                if (!active) return;
                if (loadError?.code === 'REAPPLICATION_CLOSED' || loadError?.code === 'PERIOD_CLOSED') setBlocked(loadError.message);
                else setError(loadError.message);
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, [user]);

    const calculateAge = (birthday) => {
        if (!birthday) return '';
        const birth = new Date(birthday);
        if (Number.isNaN(birth.getTime())) return '';
        const today = new Date();
        let age = today.getFullYear() - birth.getFullYear();
        const month = today.getMonth() - birth.getMonth();
        if (month < 0 || (month === 0 && today.getDate() < birth.getDate())) age -= 1;
        return age >= 0 ? String(age) : '';
    };

    const clearFeedback = () => {
        setError('');
        setNotice('');
    };

    // The panel scrolls inside its own container (the nav bars are fixed),
    // so step changes scroll that container instead of the document.
    const scrollPanelToTop = () => {
        const scroller = document.getElementById('panel-scroll');
        if (scroller) scroller.scrollTo({ top: 0, behavior: 'smooth' });
        else window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handlePhoto = (event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (loadEvent) => setPhotoPreview(loadEvent.target.result);
        reader.readAsDataURL(file);
        setPhotoFile(file);
    };

    async function savePersonal() {
        if (!NAME_RE.test(personal.last_name.trim()) || !NAME_RE.test(personal.given_name.trim())) {
            throw new Error('Enter a valid last name and given name (letters only).');
        }
        if (personal.middle_name.trim() && !NAME_RE.test(personal.middle_name.trim())) {
            throw new Error('Enter a valid middle name (letters only).');
        }
        if (!personal.barangay) throw new Error('Select your barangay.');
        if (!personal.birthday) throw new Error('Enter your birthday.');
        const age = personal.birthday ? calculateAge(personal.birthday) : personal.age;
        if (!age || Number(age) < 10 || Number(age) > 100) throw new Error('The birthday must make you between 10 and 100 years old.');
        if (!PHONE_RE.test(personal.contact_no)) throw new Error('Enter an 11-digit contact number starting with 09 (e.g. 09123456789).');
        if (personal.email_address && !EMAIL_RE.test(personal.email_address)) throw new Error('Enter a valid email address.');
        if (personal.height !== '' && (Number(personal.height) < 100 || Number(personal.height) > 250)) throw new Error('Height must be between 100 and 250 cm.');
        if (personal.weight !== '' && (Number(personal.weight) < 25 || Number(personal.weight) > 250)) throw new Error('Weight must be between 25 and 250 kg.');

        let photoPath = personal.photo || null;
        if (photoFile) {
            const safeName = photoFile.name.replace(/[^\w.-]/g, '_');
            const path = `${user.id}/profile/${Date.now()}-${safeName}`;
            const { error: uploadError } = await supabase.storage
                .from(DOCUMENT_BUCKET)
                .upload(path, photoFile, { upsert: false, cacheControl: '3600' });
            if (!uploadError) photoPath = path;
        }

        await upsertOwn('applicant_profiles', user.id, {
            ...personal,
            birthday: personal.birthday || null,
            age: age === '' ? null : Number(age),
            height: personal.height === '' ? null : Number(personal.height),
            weight: personal.weight === '' ? null : Number(personal.weight),
            photo: photoPath,
        });
        await logActivity({ action: 'application.profile', category: 'application', description: 'Updated personal information.', subjectType: 'application', subjectId: application.id });
        setPersonal((previous) => ({ ...previous, age, photo: photoPath ?? '' }));
        setPhotoFile(null);
        setNotice('Personal information saved.');
    }

    async function saveEducation() {
        if (education.school_name.trim().length < 3) throw new Error('Enter your school name.');
        if (!COLLEGE_YEAR_LEVELS.includes(education.year_level)) throw new Error('Select your college year level (1st to 5th Year).');
        if (!['public', 'private'].includes(String(education.school_type).toLowerCase())) throw new Error('Select whether your school is public or private.');
        await upsertOwn('educational_backgrounds', user.id, education);
        setNotice('Educational background saved.');
    }

    async function saveFamily() {
        const numbers = String(family.contact_numbers ?? '').split(',').map((value) => value.trim()).filter(Boolean);
        if (numbers.length && !numbers.every((value) => /^\d{7,11}$/.test(value))) {
            throw new Error('Enter family contact numbers as 7 to 11 digits, separated by commas.');
        }
        if (guardian.contact_no && !PHONE_RE.test(guardian.contact_no)) {
            throw new Error('Enter the guardian\'s 11-digit contact number starting with 09.');
        }
        const siblings = family.siblings.filter((row) => row.name?.trim());
        if (siblings.some((row) => row.age !== '' && row.age !== null && Number(row.age) > 99)) {
            throw new Error('Sibling ages must be two digits or fewer.');
        }
        await upsertOwn('family_backgrounds', user.id, {
            father_name: family.father_name, father_occupation: family.father_occupation,
            mother_name: family.mother_name, mother_occupation: family.mother_occupation,
            contact_numbers: family.contact_numbers, address: family.address,
            household_annual_income: family.household_annual_income === '' ? null : Number(family.household_annual_income),
            siblings,
        });
        if (guardian.name.trim() && guardian.relationship.trim()) {
            await upsertOwn('parents_guardians', user.id, guardian);
        }
        setNotice('Family background saved.');
    }

    async function saveDeclaration() {
        if (!declarationAccepted || !serviceAgreed || !privacyAgreed) throw new Error('Check all three statements to continue.');
        if (!NAME_RE.test(declarationName.trim())) throw new Error('Type your full name (letters only) to sign the declaration.');
        if (serviceWilling && !serviceChoice) throw new Error('Select a service obligation.');
        const { error: updateError } = await supabase
            .from('applications')
            .update({
                declaration_name: declarationName.trim(),
                declaration_accepted: true,
                declaration_signed_at: new Date().toISOString(),
                service_obligation_willing: serviceWilling,
                service_obligation_choice: serviceWilling && serviceChoice ? serviceChoice : null,
            })
            .eq('id', application.id);
        if (updateError) throw new Error(updateError.message);
        invalidateData();
        setNotice('Declaration signed.');
    }

    async function submitApplication() {
        if (!declarationAccepted) throw new Error('Sign the applicant’s declaration before submitting.');
        // Incomplete (returned for correction) applications use the
        // resubmit_application RPC; drafts use submit_application. Both record
        // their own activity log entry and notifications server-side.
        const updated = application.status === 'incomplete'
            ? await resubmitApplication(application.id)
            : await submitApplicationRpc(application.id);
        setApplication(updated ?? { ...application, status: 'submitted' });
        navigate('/student/tracking');
    }

    const stepSavers = [savePersonal, saveEducation, saveFamily, null, saveDeclaration, null];

    const goNext = async () => {
        clearFeedback();
        if (locked) {
            setStep((current) => Math.min(current + 1, TOTAL_STEPS - 1));
            scrollPanelToTop();
            return;
        }
        const saver = stepSavers[step];
        if (saver) {
            setBusy(true);
            try {
                await saver();
            } catch (saveError) {
                setError(saveError.message);
                setBusy(false);
                return;
            }
            setBusy(false);
        }
        setStep((current) => Math.min(current + 1, TOTAL_STEPS - 1));
        scrollPanelToTop();
    };

    const goBack = () => {
        clearFeedback();
        setStep((current) => Math.max(current - 1, 0));
        scrollPanelToTop();
    };

    const refreshDocuments = async () => {
        if (!application) return;
        try {
            setDocuments(await fetchDocuments(application.id));
        } catch {
            // ignore refresh errors
        }
    };

    if (loading) {
        return (
            <StudentLayout title="Scholarship Application" subtitle="Complete all six stages of the NEAP Application Form. Progress is saved as you go.">
                <PageSkeleton rows={2} />
            </StudentLayout>
        );
    }

    if (blocked || !application) {
        return (
            <StudentLayout title="Scholarship Application" subtitle="Complete all six stages of the NEAP Application Form. Progress is saved as you go.">
                <div className="mx-auto max-w-lg rounded-2xl border border-slate-200/70 bg-white px-5 py-8 text-center shadow-sm sm:px-8">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0E254B]/[0.06] text-[#0E254B]">
                        <svg className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                        </svg>
                    </div>
                    <h2 className="mt-4 text-base font-extrabold text-[#0E254B] sm:text-lg">
                        {blocked ? 'Applications Closed' : 'Unable to open the application form'}
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-slate-500">
                        {blocked || error || 'Please try again in a moment.'}
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                        <Link
                            to="/dashboard"
                            className="inline-flex items-center justify-center rounded-xl bg-[#0E254B] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#1a3a6b]"
                        >
                            Back to Dashboard
                        </Link>
                        {blocked && (
                            <Link
                                to="/student/tracking"
                                className="inline-flex items-center justify-center rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600 transition-colors hover:border-[#0E254B]/40 hover:text-[#0E254B]"
                            >
                                View Application Tracking
                            </Link>
                        )}
                    </div>
                </div>
            </StudentLayout>
        );
    }

    const stepNumber = step + 1;

    const completed = [];
    if (personal.last_name && personal.given_name) completed.push(1);
    if (education.school_name) completed.push(2);
    if (family.father_name || family.mother_name) {
        completed.push(3);
        completed.push(4);
    }
    if (declarationAccepted) completed.push(5);
    if (locked) completed.push(6);

    const documentOnFile = (key) => {
        const doc = documentMap[key];
        return Boolean(doc && (doc.received_at || doc.file_path));
    };

    const allAgreed = declarationAccepted && serviceAgreed && privacyAgreed;

    // Addresses picked from the PSGC dropdowns stay canonical; the
    // guardian/family lines keep one composed string in the database.
    const personalBarangays = withSavedOption(barangaysOf(personal.municipality), personal.barangay);
    const guardianAddress = splitAddress(guardian.address);
    const familyAddress = splitAddress(family.address);
    const updateGuardianAddress = (patch) => setGuardian((current) => ({
        ...current,
        address: composeAddress({ ...splitAddress(current.address), ...patch }),
    }));
    const updateFamilyAddress = (patch) => setFamily((current) => ({
        ...current,
        address: composeAddress({ ...splitAddress(current.address), ...patch }),
    }));

    const statusBanner = locked && (
        <div className={`rounded-2xl border px-4 py-3.5 text-[12.5px] leading-relaxed ${
            application.status === 'waitlisted'
                ? 'border-violet-200 bg-violet-50 text-violet-800'
                : 'border-blue-200 bg-blue-50 text-blue-700'
        }`}>
            <strong className="font-bold">
                {application.status === 'waitlisted'
                    ? `Application waitlisted${application.waitlist_rank ? ` · Rank #${application.waitlist_rank}` : ''}.`
                    : `Application ${application.status.replace(/_/g, ' ')}.`}
            </strong>{' '}
            {application.status === 'waitlisted'
                ? 'Your application passed evaluation and is on the waitlist. It is read-only — you can browse every step, but no changes are saved. NEAP will notify you if a slot opens.'
                : 'Your application is read-only. You can browse every step to review the information you submitted, but changes are not saved.'}
            {' '}Track its progress in{' '}
            <Link to="/student/tracking" className="font-bold underline">Application Tracking</Link>.
        </div>
    );

    const printLink = (
        <Link
            to="/student/application/print"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#0E254B]/20 bg-[#0E254B]/[0.04] text-[#0E254B] text-xs font-bold hover:bg-[#0E254B]/[0.08] transition-colors"
        >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0 1 10.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0 .229 2.523a1.125 1.125 0 0 1-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0 0 21 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 0 0-1.913-.247M6.34 18H5.25A2.25 2.25 0 0 1 3 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 0 1 1.913-.247m10.5 0a48.536 48.536 0 0 0-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5Zm-3 0h.008v.008H15V10.5Z" />
            </svg>
            Print NEAP Form
        </Link>
    );

    return (
        <StudentLayout
            title="Scholarship Application"
            subtitle="Complete all six stages of the NEAP Application Form. Progress is saved as you go."
        >
            <div className="w-full space-y-3 sm:space-y-5">
                {statusBanner}

                {/* Progress summary */}
                <div className="rounded-2xl border border-slate-200/70 bg-white px-4 py-3.5 shadow-sm sm:px-6 sm:py-4">
                    <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400 sm:text-[11px] sm:tracking-[0.12em]">Application Progress</p>
                            <p className="truncate text-[13px] font-bold text-[#0E254B] sm:mb-0 sm:text-sm">{STEPS[step]?.label}</p>
                        </div>
                        <span className="shrink-0 rounded-full bg-[#0E254B]/[0.06] px-2.5 py-1 text-[11px] font-bold text-[#0E254B] sm:px-3 sm:text-xs">
                            Step {stepNumber} of {TOTAL_STEPS}
                        </span>
                    </div>

                    <div className="mt-3">
                        <StepSegments current={stepNumber} completed={completed} />
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-3">
                        <span className="text-[11px] font-semibold text-slate-400 sm:text-xs">
                            {Math.round((completed.length / TOTAL_STEPS) * 100)}% complete
                        </span>
                        {printLink}
                    </div>
                </div>

                <div className="flex items-start gap-8">
                    <Sidebar step={stepNumber} completed={completed} />
                    <div className="min-w-0 flex-1 rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm sm:p-8">
                        {error && (
                            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700">
                                <svg className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m0 3.75h.008v.008H12v-.008ZM21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                                </svg>
                                <span className="leading-relaxed">{error}</span>
                            </div>
                        )}
                        {notice && (
                            <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800">{notice}</div>
                        )}

                        {/* STEP 1 */}
                        {step === 0 && (
                            <div className="space-y-4 sm:space-y-6">
                                <StepHeading number={1} title="Personal Information" />

                                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:gap-4">
                                    <TextField label="Last Name *" value={personal.last_name} maxLength={60} onChange={(v) => setPersonal({ ...personal, last_name: cleanName(v) })} />
                                    <TextField label="Given Name *" value={personal.given_name} maxLength={60} onChange={(v) => setPersonal({ ...personal, given_name: cleanName(v) })} />
                                    <TextField label="Middle Name" value={personal.middle_name} maxLength={60} onChange={(v) => setPersonal({ ...personal, middle_name: cleanName(v) })} />
                                </div>

                                <div>
                                    <p className="text-xs font-semibold text-slate-600 mb-2">Home Address</p>
                                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
                                        <TextField label="House No." value={personal.house_no} maxLength={30} onChange={(v) => setPersonal({ ...personal, house_no: cleanText(v, 30) })} />
                                        <TextField label="Street / Sitio" value={personal.street_sitio} maxLength={80} onChange={(v) => setPersonal({ ...personal, street_sitio: cleanText(v, 80) })} />
                                        <SelectField
                                            label="Barangay *"
                                            value={personal.barangay}
                                            onChange={(v) => setPersonal({ ...personal, barangay: v })}
                                            options={personalBarangays}
                                            placeholder={personal.municipality ? 'Select barangay' : 'Select municipality first'}
                                            disabled={!personal.municipality}
                                        />
                                        <SelectField
                                            label="Municipality *"
                                            value={personal.municipality}
                                            onChange={(v) => setPersonal({ ...personal, municipality: v, barangay: '' })}
                                            options={withSavedOption(MUNICIPALITY_NAMES, personal.municipality)}
                                            placeholder="Select municipality"
                                        />
                                        <SelectField
                                            label="Province *"
                                            value={personal.province}
                                            onChange={(v) => setPersonal({ ...personal, province: v })}
                                            options={withSavedOption([PROVINCE], personal.province)}
                                            placeholder="Select province"
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:gap-4">
                                    <TextField label="Birthday *" type="date" value={personal.birthday} min="1900-01-01" max={new Date().toISOString().slice(0, 10)} onChange={(v) => setPersonal({ ...personal, birthday: v, age: calculateAge(v) })} />
                                    <TextField label="Age *" type="number" value={personal.birthday ? calculateAge(personal.birthday) : personal.age} maxLength={3} onChange={(v) => setPersonal({ ...personal, age: cleanDigits(v, 3) })} />
                                    <div>
                                        <label className="block text-xs font-semibold text-slate-600 mb-1">Civil Status *</label>
                                        <select
                                            value={personal.civil_status}
                                            onChange={(event) => setPersonal({ ...personal, civil_status: event.target.value })}
                                            className={INPUT}
                                        >
                                            {['single', 'married', 'widowed', 'others'].map((s) => (
                                                <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:gap-4">
                                    <TextField label="Contact No. *" type="tel" value={personal.contact_no} maxLength={11} onChange={(v) => setPersonal({ ...personal, contact_no: cleanDigits(v, 11) })} />
                                    <TextField label="Place of Birth" value={personal.place_of_birth} maxLength={80} onChange={(v) => setPersonal({ ...personal, place_of_birth: cleanText(v, 80) })} />
                                    <TextField label="Email Address" type="email" value={personal.email_address} maxLength={120} onChange={(v) => setPersonal({ ...personal, email_address: v.trim() })} />
                                </div>

                                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
                                    <TextField label="Height (cm)" type="number" value={personal.height} maxLength={5} min="100" max="250" onChange={(v) => setPersonal({ ...personal, height: cleanDecimal(v, 5) })} />
                                    <TextField label="Weight (kg)" type="number" value={personal.weight} maxLength={5} min="25" max="250" onChange={(v) => setPersonal({ ...personal, weight: cleanDecimal(v, 5) })} />
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-600 mb-1">Special Skills</label>
                                    <textarea
                                        value={personal.special_skills}
                                        maxLength={160}
                                        onChange={(event) => setPersonal({ ...personal, special_skills: cleanText(event.target.value, 160) })}
                                        rows={2}
                                        className={INPUT}
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-600 mb-1">Passport Photo</label>
                                    <input
                                        type="file"
                                        accept="image/*"
                                        onChange={handlePhoto}
                                        className="block w-full max-w-full text-xs text-slate-500 file:mr-3 file:rounded-lg file:border-0 file:bg-[#0E254B] file:px-3.5 file:py-2 file:text-xs file:font-bold file:text-white"
                                    />
                                    {photoPreview && (
                                        <img src={photoPreview} alt="Preview" className="mt-3 w-28 h-28 object-cover rounded-lg border border-slate-300" />
                                    )}
                                </div>

                                <StepFooter onNext={goNext} busy={busy} />
                            </div>
                        )}

                        {/* STEP 2 */}
                        {step === 1 && (
                            <div className="space-y-4 sm:space-y-5">
                                <StepHeading number={2} title="Educational Background" />

                                <Field label="School Name" required>
                                    <SchoolSelect
                                        value={education.school_name}
                                        maxLength={120}
                                        inputClassName={INPUT}
                                        placeholder="Select or type your school"
                                        onChange={(v) => setEducation((prev) => ({ ...prev, school_name: cleanText(v, 120) }))}
                                        onSchoolSelect={(school) =>
                                            setEducation((prev) => ({ ...prev, school_name: school.name, school_type: school.type }))
                                        }
                                    />
                                </Field>
                                <SelectField
                                    label="Year Level *"
                                    value={education.year_level}
                                    onChange={(v) => setEducation({ ...education, year_level: v })}
                                    options={COLLEGE_YEAR_LEVELS}
                                    placeholder="Select year level"
                                />

                                <div>
                                    <label className="block text-xs font-semibold text-slate-600 mb-2">School Type *</label>
                                    <div className="flex gap-6">
                                        {['Public', 'Private'].map((t) => (
                                            <label key={t} className="flex items-center gap-2 text-sm cursor-pointer">
                                                <input
                                                    type="radio"
                                                    value={t.toLowerCase()}
                                                    checked={String(education.school_type).toLowerCase() === t.toLowerCase()}
                                                    onChange={() => setEducation({ ...education, school_type: t.toLowerCase() })}
                                                    className="accent-[#0E254B]"
                                                />
                                                {t}
                                            </label>
                                        ))}
                                    </div>
                                </div>

                                <TextField label="Course / Major" value={education.course_major} maxLength={80} onChange={(v) => setEducation({ ...education, course_major: cleanText(v, 80) })} />
                                <TextField label="Academic Standing" value={education.academic_standing} maxLength={60} onChange={(v) => setEducation({ ...education, academic_standing: cleanText(v, 60) })} />

                                <StepFooter onBack={goBack} onNext={goNext} busy={busy} />
                            </div>
                        )}

                        {/* STEP 3 */}
                        {step === 2 && (
                            <div className="space-y-4 sm:space-y-5">
                                <StepHeading number={3} title="Family & Financial Background" />

                                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
                                    <TextField label="Father's Name" value={family.father_name} maxLength={60} onChange={(v) => setFamily({ ...family, father_name: cleanName(v) })} />
                                    <TextField label="Father's Occupation" value={family.father_occupation} maxLength={60} onChange={(v) => setFamily({ ...family, father_occupation: cleanText(v, 60) })} />
                                    <TextField label="Mother's Name" value={family.mother_name} maxLength={60} onChange={(v) => setFamily({ ...family, mother_name: cleanName(v) })} />
                                    <TextField label="Mother's Occupation" value={family.mother_occupation} maxLength={60} onChange={(v) => setFamily({ ...family, mother_occupation: cleanText(v, 60) })} />
                                </div>

                                <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 sm:p-4">
                                    <div>
                                        <h3 className="text-sm font-bold text-[#0E254B]">Parent's / Guardian's Information</h3>
                                        <p className="text-xs text-slate-500 mt-0.5">
                                            This is the guardian box printed on the official NEAP application form.
                                        </p>
                                    </div>
                                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
                                        <TextField label="Name" value={guardian.name} maxLength={60} onChange={(v) => setGuardian({ ...guardian, name: cleanName(v) })} />
                                        <TextField label="Relationship" value={guardian.relationship} maxLength={40} onChange={(v) => setGuardian({ ...guardian, relationship: cleanName(v) })} />
                                        <TextField label="Occupation" value={guardian.occupation} maxLength={60} onChange={(v) => setGuardian({ ...guardian, occupation: cleanText(v, 60) })} />
                                        <TextField label="Signature (printed name)" value={guardian.signature} maxLength={60} onChange={(v) => setGuardian({ ...guardian, signature: cleanName(v) })} />
                                        <TextField label="Contact No." value={guardian.contact_no} maxLength={11} onChange={(v) => setGuardian({ ...guardian, contact_no: cleanDigits(v, 11) })} />
                                    </div>
                                    <div>
                                        <p className="text-xs font-semibold text-slate-600 mb-2">Guardian's Address</p>
                                        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:gap-4">
                                            <TextField
                                                label="House No. / Street / Sitio"
                                                value={guardianAddress.street}
                                                maxLength={80}
                                                onChange={(v) => updateGuardianAddress({ street: cleanText(v, 80) })}
                                            />
                                            <SelectField
                                                label="Barangay"
                                                value={guardianAddress.barangay}
                                                onChange={(v) => updateGuardianAddress({ barangay: v })}
                                                options={withSavedOption(barangaysOf(guardianAddress.municipality), guardianAddress.barangay)}
                                                placeholder={guardianAddress.municipality ? 'Select barangay' : 'Select municipality first'}
                                                disabled={!guardianAddress.municipality}
                                            />
                                            <SelectField
                                                label="Municipality"
                                                value={guardianAddress.municipality}
                                                onChange={(v) => updateGuardianAddress({ municipality: v, barangay: '' })}
                                                options={withSavedOption(MUNICIPALITY_NAMES, guardianAddress.municipality)}
                                                placeholder="Select municipality"
                                            />
                                        </div>
                                    </div>
                                </div>

                                <TextField label="Contact Numbers" value={family.contact_numbers} maxLength={40} onChange={(v) => setFamily({ ...family, contact_numbers: String(v).replace(/[^0-9, ]/g, '').slice(0, 40) })} />

                                <div>
                                    <p className="text-xs font-semibold text-slate-600 mb-2">Family Address</p>
                                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:gap-4">
                                        <TextField
                                            label="House No. / Street / Sitio"
                                            value={familyAddress.street}
                                            maxLength={80}
                                            onChange={(v) => updateFamilyAddress({ street: cleanText(v, 80) })}
                                        />
                                        <SelectField
                                            label="Barangay"
                                            value={familyAddress.barangay}
                                            onChange={(v) => updateFamilyAddress({ barangay: v })}
                                            options={withSavedOption(barangaysOf(familyAddress.municipality), familyAddress.barangay)}
                                            placeholder={familyAddress.municipality ? 'Select barangay' : 'Select municipality first'}
                                            disabled={!familyAddress.municipality}
                                        />
                                        <SelectField
                                            label="Municipality"
                                            value={familyAddress.municipality}
                                            onChange={(v) => updateFamilyAddress({ municipality: v, barangay: '' })}
                                            options={withSavedOption(MUNICIPALITY_NAMES, familyAddress.municipality)}
                                            placeholder="Select municipality"
                                        />
                                    </div>
                                    <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
                                        Choosing a municipality adds “{PROVINCE}” to the address printed on your form.
                                    </p>
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-600 mb-1">Household Annual Income</label>
                                    <input
                                        type="number"
                                        min="0"
                                        max="99999999"
                                        value={family.household_annual_income}
                                        onChange={(event) => setFamily({ ...family, household_annual_income: cleanDigits(event.target.value, 8) })}
                                        className={INPUT}
                                    />
                                </div>

                                <div>
                                    <p className="text-xs font-semibold text-slate-600 mb-2">Siblings (up to 4)</p>
                                    <div className="overflow-x-auto">
                                        <table className="data-table w-full text-sm">
                                            <thead>
                                                <tr className="bg-slate-100">
                                                    <th className="text-left px-3 py-2 text-xs font-semibold text-slate-600">#</th>
                                                    <th className="text-left px-3 py-2 text-xs font-semibold text-slate-600">Name</th>
                                                    <th className="text-left px-3 py-2 text-xs font-semibold text-slate-600">Age</th>
                                                    <th className="text-left px-3 py-2 text-xs font-semibold text-slate-600">Grade &amp; School</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {family.siblings.map((sibling, index) => (
                                                    <tr key={index} className="border-b border-slate-100">
                                                        <td className="px-3 py-2 text-slate-400" data-label="#">{index + 1}</td>
                                                        <td className="px-3 py-2" data-label="Name">
                                                            <input
                                                                type="text"
                                                                value={sibling.name ?? ''}
                                                                maxLength={60}
                                                                onChange={(event) => setFamily({
                                                                    ...family,
                                                                    siblings: family.siblings.map((row, i) => (i === index ? { ...row, name: cleanName(event.target.value) } : row)),
                                                                })}
                                                                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-base focus:outline-none focus:ring-1 focus:ring-[#0E254B] sm:text-sm"
                                                            />
                                                        </td>
                                                        <td className="px-3 py-2" data-label="Age">
                                                            <input
                                                                type="number"
                                                                value={sibling.age ?? ''}
                                                                maxLength={2}
                                                                onChange={(event) => setFamily({
                                                                    ...family,
                                                                    siblings: family.siblings.map((row, i) => (i === index ? { ...row, age: cleanDigits(event.target.value, 2) } : row)),
                                                                })}
                                                                className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-base focus:outline-none focus:ring-1 focus:ring-[#0E254B] sm:text-sm"
                                                            />
                                                        </td>
                                                        <td className="px-3 py-2" data-label="Grade & School">
                                                            <input
                                                                type="text"
                                                                value={sibling.grade_school ?? ''}
                                                                maxLength={80}
                                                                onChange={(event) => setFamily({
                                                                    ...family,
                                                                    siblings: family.siblings.map((row, i) => (i === index ? { ...row, grade_school: cleanText(event.target.value, 80) } : row)),
                                                                })}
                                                                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-base focus:outline-none focus:ring-1 focus:ring-[#0E254B] sm:text-sm"
                                                            />
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>

                                <StepFooter onBack={goBack} onNext={goNext} busy={busy} />
                            </div>
                        )}

                        {/* STEP 4 */}
                        {step === 3 && (
                            <div className="space-y-4 sm:space-y-5">
                                <StepHeading number={4} title="Documentary Requirements">
                                    Seven requirements are submitted online in <strong>My Requirements</strong> after you submit this form — six
                                    are captured with your camera and the LandBank account screenshot is chosen from your gallery. The guardian
                                    ID is captured in three steps: the front, the back, then a selfie of your parent or guardian holding the ID.
                                    The printed form, affidavit and passport-size ID picture are submitted in person.
                                </StepHeading>

                                <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex items-start gap-3">
                                    <span className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                                        <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z" />
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z" />
                                        </svg>
                                    </span>
                                    <div className="min-w-0">
                                        <p className="text-sm font-bold text-blue-900">Online requirements: camera capture + one gallery upload</p>
                                        <p className="text-xs text-blue-800/80 mt-1 leading-relaxed">
                                            After submitting, open <strong>My Requirements</strong> and capture the supporting documents with your
                                            device camera. The LandBank account screenshot is chosen from your gallery instead. Not every file is
                                            submitted online — bring the printed form, affidavit and ID picture to the NEAP Office. Applications are
                                            reviewed once all documents are submitted and verified.
                                        </p>
                                        <Link
                                            to="/student/requirements"
                                            className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 hover:text-blue-900"
                                        >
                                            Open My Requirements
                                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                                            </svg>
                                        </Link>
                                    </div>
                                </div>

                                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div className="flex items-start gap-3">
                                        <span className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                            </svg>
                                        </span>
                                        <div>
                                            <p className="text-sm font-bold text-emerald-900">Form content complete — you can print it now</p>
                                            <p className="text-xs text-emerald-800/75 mt-0.5 leading-relaxed">
                                                Personal, educational, family and guardian details are saved. Print the NEAP Application Form for
                                                signing, then attach it with your other requirements.
                                            </p>
                                        </div>
                                    </div>
                                    <Link
                                        to="/student/application/print"
                                        className="inline-flex items-center justify-center gap-1.5 shrink-0 px-4 py-2 rounded-xl bg-[#0E254B] text-white text-xs font-bold hover:bg-[#143D73] transition-colors"
                                    >
                                        Print NEAP Form
                                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                                        </svg>
                                    </Link>
                                </div>

                                <div className="space-y-2">
                                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400 pt-1">Submitted online</p>
                                    {onlineKeys.map((key, index) => {
                                        const meta = ONLINE_REQUIREMENTS[key];
                                        const doc = documentMap[key];
                                        const isOnFile = documentOnFile(key);
                                        const isUpload = meta?.via === 'gallery';
                                        const canCapture = !locked && (!doc || ['for_correction', 'rejected'].includes(doc.document_status));
                                        const pill = (
                                            <span className={`shrink-0 inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${
                                                isOnFile ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'
                                            }`}>
                                                {isOnFile ? (isUpload ? 'Uploaded' : 'Captured') : isUpload ? 'Upload from gallery' : 'Capture online'}
                                            </span>
                                        );
                                        return (
                                            <div key={key} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3">
                                                <span className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                                                    isOnFile ? 'bg-green-500 text-white' : 'bg-slate-100 text-slate-500'
                                                }`}>
                                                    {isOnFile ? (
                                                        <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
                                                            <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                                        </svg>
                                                    ) : index + 1}
                                                </span>
                                                <div className="flex min-w-0 flex-1 flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3">
                                                    <div className="min-w-0 flex-1 text-[13px] font-medium leading-snug text-slate-700 sm:text-sm">{meta?.label ?? key}</div>
                                                    {isUpload ? (
                                                        <Link to="/student/requirements" className="shrink-0" title="Upload from gallery">
                                                            {pill}
                                                        </Link>
                                                    ) : canCapture ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => setCaptureFor({ key, ...(meta ?? { label: key, description: '' }) })}
                                                            className="shrink-0"
                                                            title="Capture with camera"
                                                        >
                                                            {pill}
                                                        </button>
                                                    ) : (
                                                        pill
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}

                                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400 pt-3">Submitted in person at the NEAP Office</p>
                                    {PHYSICAL_REQUIREMENTS.map((physical, index) => {
                                        const doc = documentMap[physical.key];
                                        const isOnFile = documentOnFile(physical.key);
                                        const isVerified = doc?.document_status === 'verified';
                                        const isRejected = doc?.document_status === 'rejected';
                                        const needsCorrection = Boolean(doc && ['for_correction', 'rejected'].includes(doc.document_status));
                                        const pillLabel = isVerified
                                            ? 'Verified by NEAP Staff'
                                            : needsCorrection
                                              ? (isRejected ? 'Rejected' : 'For correction')
                                              : isOnFile
                                                ? 'Received — pending verification'
                                                : 'Submit in person';
                                        const pillClass = isVerified
                                            ? 'bg-emerald-100 text-emerald-700'
                                            : needsCorrection
                                              ? (isRejected ? 'bg-red-100 text-red-700' : 'bg-orange-100 text-orange-700')
                                              : 'bg-amber-100 text-amber-700';
                                        return (
                                            <div key={physical.key} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3">
                                                <span className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                                                    isOnFile ? 'bg-green-500 text-white' : 'bg-slate-100 text-slate-500'
                                                }`}>
                                                    {isOnFile ? (
                                                        <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
                                                            <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                                        </svg>
                                                    ) : index + 1}
                                                </span>
                                                <div className="flex min-w-0 flex-1 flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3">
                                                    <div className="min-w-0 flex-1">
                                                        <div className="text-[13px] font-medium leading-snug text-slate-700 sm:text-sm">{physical.label}</div>
                                                        {needsCorrection && (
                                                            <div className="mt-1 text-[11px] leading-relaxed text-orange-700">
                                                                {doc.remarks ? `${doc.remarks} ` : ''}Bring the corrected copy to the NEAP Office.
                                                            </div>
                                                        )}
                                                    </div>
                                                    <span className={`shrink-0 inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${pillClass}`}>
                                                        {pillLabel}
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                                <p className="text-xs text-slate-400">
                                    Bring the printed form, affidavit and your passport-size ID picture to the NEAP Office, Municipal Hall, Santiago, Naujan
                                    (Monday – Friday, 8:00 AM – 5:00 PM). Staff record them once received, and your Requirements page updates automatically.
                                </p>

                                <StepFooter onBack={goBack} onNext={goNext} busy={busy} />
                            </div>
                        )}

                        {/* STEP 5 */}
                        {step === 4 && (
                            <div className="space-y-4 sm:space-y-5">
                                <StepHeading number={5} title="Applicant's Declaration">
                                    Please read the declaration carefully. Your typed full name serves as your digital signature.
                                </StepHeading>

                                <div className="space-y-3.5 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:space-y-4 sm:p-5">
                                    {[
                                        {
                                            checked: declarationAccepted,
                                            onChange: setDeclarationAccepted,
                                            text: 'I certify that all information and documents I submitted are true, correct, and complete. I understand that any false statement may disqualify me from the program.',
                                        },
                                        {
                                            checked: serviceAgreed,
                                            onChange: setServiceAgreed,
                                            text: 'I agree to render the required service obligation and to comply with the rules and policies of the Naujan Educational Assistance Program.',
                                        },
                                        {
                                            checked: privacyAgreed,
                                            onChange: setPrivacyAgreed,
                                            text: 'I authorize NEAP to collect, process, and verify my personal information in accordance with the Data Privacy Act of 2012.',
                                        },
                                    ].map((clause, index) => (
                                        <label key={index} className={`flex items-start gap-2.5 text-[13px] leading-relaxed text-slate-700 sm:gap-3 sm:text-sm ${locked ? 'cursor-default' : 'cursor-pointer'}`}>
                                            <input
                                                type="checkbox"
                                                checked={clause.checked}
                                                disabled={locked}
                                                onChange={(event) => clause.onChange(event.target.checked)}
                                                className="mt-0.5 w-4 h-4 accent-[#0E254B] shrink-0 disabled:opacity-70"
                                            />
                                            <span>{clause.text}</span>
                                        </label>
                                    ))}
                                </div>

                                <div className="rounded-xl border border-slate-200 p-4 space-y-4">
                                    <div>
                                        <p className="text-xs font-semibold text-slate-600">Are you willing to render a service obligation? *</p>
                                        <div className="flex gap-6 mt-2">
                                            {[{ label: 'Yes', value: true }, { label: 'No', value: false }].map(({ label, value }) => (
                                                <label key={label} className={`flex items-center gap-2 text-sm ${locked ? 'cursor-default' : 'cursor-pointer'}`}>
                                                    <input
                                                        type="radio"
                                                        checked={serviceWilling === value}
                                                        disabled={locked}
                                                        onChange={() => setServiceWilling(value)}
                                                        className="accent-[#0E254B] disabled:opacity-70"
                                                    />
                                                    {label}
                                                </label>
                                            ))}
                                        </div>
                                    </div>

                                    {serviceWilling && (
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-600 mb-1">Select Service Obligation *</label>
                                            <select
                                                value={serviceChoice}
                                                disabled={locked}
                                                onChange={(event) => setServiceChoice(event.target.value)}
                                                className={`${INPUT} ${locked ? 'bg-slate-50 text-slate-500' : ''}`}
                                            >
                                                <option value="">— Select —</option>
                                                {SERVICE_OBLIGATIONS.map((option) => (
                                                    <option key={option.key} value={option.key}>{option.label}</option>
                                                ))}
                                            </select>
                                        </div>
                                    )}
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name (digital signature) *</label>
                                    <input
                                        type="text"
                                        value={declarationName}
                                        maxLength={60}
                                        readOnly={locked}
                                        onChange={(event) => setDeclarationName(cleanName(event.target.value))}
                                        className={`${INPUT} ${locked ? 'bg-slate-50 text-slate-500' : ''}`}
                                        placeholder="Type your full name"
                                    />
                                </div>

                                <div>
                                    <label className="block text-xs font-semibold text-slate-600 mb-1">Date</label>
                                    <input
                                        type="text"
                                        readOnly
                                        value={new Date().toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })}
                                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base text-slate-500 sm:text-sm"
                                    />
                                </div>

                                {!allAgreed && <p className="text-xs text-amber-600">Check all three statements above to continue.</p>}

                                <StepFooter onBack={goBack} onNext={goNext} busy={busy} disabled={!locked && (!allAgreed || (serviceWilling && !serviceChoice))} />
                            </div>
                        )}

                        {/* STEP 6 */}
                        {step === 5 && (
                            <div className="space-y-4 sm:space-y-5">
                                <StepHeading number={6} title="Review & Submit Application">
                                    Please review all information before submitting.
                                </StepHeading>

                                <ReviewSection title="Personal Information">
                                    <ReviewRow label="Full Name" value={`${personal.last_name ?? ''}, ${personal.given_name ?? ''} ${personal.middle_name ?? ''}`.trim()} />
                                    <ReviewRow label="Birthday" value={personal.birthday} />
                                    <ReviewRow label="Age" value={personal.age} />
                                    <ReviewRow label="Civil Status" value={personal.civil_status} />
                                    <ReviewRow label="Contact No." value={personal.contact_no} />
                                    <ReviewRow label="Email" value={personal.email_address} />
                                    <ReviewRow label="Address" value={[personal.house_no, personal.street_sitio, personal.barangay, personal.municipality, personal.province].filter(Boolean).join(', ')} />
                                    <ReviewRow label="Place of Birth" value={personal.place_of_birth} />
                                    <ReviewRow label="Height / Weight" value={`${personal.height ?? '—'} cm / ${personal.weight ?? '—'} kg`} />
                                    <ReviewRow label="Special Skills" value={personal.special_skills} />
                                </ReviewSection>

                                <ReviewSection title="Educational Background">
                                    <ReviewRow label="School Name" value={education.school_name} />
                                    <ReviewRow label="Year Level" value={education.year_level} />
                                    <ReviewRow label="School Type" value={education.school_type} />
                                    <ReviewRow label="Course / Major" value={education.course_major} />
                                    <ReviewRow label="Academic Standing" value={education.academic_standing} />
                                </ReviewSection>

                                <ReviewSection title="Service Obligation">
                                    <ReviewRow label="Willing to Serve?" value={serviceWilling ? 'Yes' : 'No'} />
                                    <ReviewRow label="Service Choice" value={SERVICE_LABELS[serviceChoice] ?? serviceChoice} />
                                </ReviewSection>

                                <ReviewSection title="Family Background">
                                    <ReviewRow label="Father's Name" value={family.father_name} />
                                    <ReviewRow label="Father's Occupation" value={family.father_occupation} />
                                    <ReviewRow label="Mother's Name" value={family.mother_name} />
                                    <ReviewRow label="Mother's Occupation" value={family.mother_occupation} />
                                    <ReviewRow label="Annual Income" value={family.household_annual_income ? `₱${Number(family.household_annual_income).toLocaleString()}` : null} />
                                </ReviewSection>

                                <ReviewSection title="Parent's / Guardian's Information">
                                    <ReviewRow label="Name" value={guardian.name} />
                                    <ReviewRow label="Relationship" value={guardian.relationship} />
                                    <ReviewRow label="Occupation" value={guardian.occupation} />
                                    <ReviewRow label="Signature" value={guardian.signature} />
                                    <ReviewRow label="Contact No." value={guardian.contact_no} />
                                    <ReviewRow label="Address" value={guardian.address} />
                                </ReviewSection>

                                <ReviewSection title="Applicant's Declaration">
                                    <ReviewRow label="Signed by" value={declarationName} />
                                    <ReviewRow
                                        label="Date Signed"
                                        value={application?.declaration_signed_at
                                            ? new Date(application.declaration_signed_at).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })
                                            : null}
                                    />
                                    <ReviewRow label="Declaration Accepted" value={declarationAccepted ? 'Yes' : 'No'} />
                                </ReviewSection>

                                <div className="flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:border-t-0 sm:pt-2">
                                    <button
                                        type="button"
                                        onClick={goBack}
                                        className="inline-flex w-full items-center justify-center rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:w-auto sm:py-2.5"
                                    >
                                        ← Back
                                    </button>
                                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                                        <Link
                                            to="/student/application/print"
                                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:w-auto sm:py-2.5"
                                        >
                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0 1 10.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0 .229 2.523a1.125 1.125 0 0 1-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0 0 21 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 0 0-1.913-.247M6.34 18H5.25A2.25 2.25 0 0 1 3 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 0 1 1.913-.247m10.5 0a48.536 48.536 0 0 0-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5Zm-3 0h.008v.008H15V10.5Z" />
                                            </svg>
                                            Print NEAP Form
                                        </Link>
                                        <button
                                            type="button"
                                            disabled={busy || locked}
                                            onClick={async () => {
                                                clearFeedback();
                                                setBusy(true);
                                                try {
                                                    await submitApplication();
                                                } catch (submitError) {
                                                    setError(rpcErrorMessage(submitError, 'The application could not be submitted. Please try again.'));
                                                } finally {
                                                    setBusy(false);
                                                }
                                            }}
                                            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#C92A2A] px-7 py-3 text-sm font-bold text-white transition-colors hover:bg-[#AD2121] disabled:opacity-60 sm:w-auto sm:py-2.5"
                                        >
                                            {busy && !locked && <Spinner className="h-4 w-4" />}
                                            {locked ? 'Already submitted' : busy ? 'Submitting…' : 'Submit Application'}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {captureFor && (
                <CameraCaptureModal
                    key={captureFor.key}
                    requirement={captureFor}
                    application={application}
                    onClose={() => setCaptureFor(null)}
                    onSubmitted={() => {
                        setCaptureFor(null);
                        refreshDocuments();
                    }}
                />
            )}
        </StudentLayout>
    );
}
