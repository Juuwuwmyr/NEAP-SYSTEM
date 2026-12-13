import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import { ensureApplication, ensureRenewal, fetchDocuments, fetchFullApplication, logActivity, upsertOwn } from '@/lib/data';
import { supabase } from '@/lib/supabase';
import { APPLICATION_STEPS, ONLINE_REQUIREMENTS, PHYSICAL_REQUIREMENTS, SEMESTERS, SERVICE_OBLIGATIONS, onlineKeysFor } from '@/constants/scholarship';
import { Field, FormError, PrimaryButton, SecondaryButton, Select, SuccessNote, Textarea, TextInput } from '@/components/Form';
import CameraCaptureModal from '@/components/CameraCaptureModal';
import { Icon, ICONS } from '@/components/icons';
import { StatusChip } from '@/components/ui';
import PageSkeleton from '@/components/PageSkeleton';
import { formatDate } from '@/lib/format';

const emptySibling = () => ({ name: '', age: '', grade_school: '' });

function Checkbox({ checked, onChange, label }) {
    return (
        <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-relaxed text-slate-600">
            <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0E254B] focus:ring-[#0E254B]" />
            <span>{label}</span>
        </label>
    );
}

export default function ApplicationWizard() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const renewalMode = searchParams.get('type') === 'renewal';

    const [loading, setLoading] = useState(true);
    const [application, setApplication] = useState(null);
    const [documents, setDocuments] = useState([]);
    const [step, setStep] = useState(0);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [captureFor, setCaptureFor] = useState(null);

    const [personal, setPersonal] = useState({
        last_name: '', given_name: '', middle_name: '', house_no: '', street_sitio: '', barangay: '',
        municipality: 'Naujan', province: 'Oriental Mindoro', birthday: '', age: '', civil_status: '',
        contact_no: '', place_of_birth: '', height: '', weight: '', email_address: '', special_skills: '',
    });
    const [education, setEducation] = useState({ school_name: '', year_level: '', school_type: 'public', course_major: '', academic_standing: '' });
    const [essay, setEssay] = useState('');
    const [serviceWilling, setServiceWilling] = useState(false);
    const [serviceChoice, setServiceChoice] = useState('');
    const [family, setFamily] = useState({ father_name: '', father_occupation: '', mother_name: '', mother_occupation: '', contact_numbers: '', address: '', household_annual_income: '', siblings: [emptySibling(), emptySibling(), emptySibling(), emptySibling()] });
    const [guardian, setGuardian] = useState({ name: '', relationship: '', occupation: '', contact_no: '', address: '', signature: '' });
    const [declarationName, setDeclarationName] = useState('');
    const [declarationAccepted, setDeclarationAccepted] = useState(false);

    const isRenewal = application?.application_type === 'renewal' || renewalMode;
    const onlineKeys = onlineKeysFor(isRenewal);
    const locked = application && ['submitted', 'under_review', 'approved'].includes(application.status);

    const documentMap = useMemo(() => Object.fromEntries(documents.map((doc) => [doc.document_type, doc])), [documents]);

    useEffect(() => {
        let active = true;
        (async () => {
            if (!user) return;
            try {
                const app = renewalMode ? await ensureRenewal(user.id) : await ensureApplication(user.id);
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
                        birthday: full.applicant.birthday ?? '', age: full.applicant.age ?? '', civil_status: full.applicant.civil_status ?? '',
                        contact_no: full.applicant.contact_no ?? '', place_of_birth: full.applicant.place_of_birth ?? '',
                        height: full.applicant.height ?? '', weight: full.applicant.weight ?? '',
                        email_address: full.applicant.email_address ?? '', special_skills: full.applicant.special_skills ?? '',
                    });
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

                setEssay(app.essay ?? '');
                setServiceWilling(Boolean(app.service_obligation_willing));
                setServiceChoice(app.service_obligation_choice ?? '');
                setDeclarationName(app.declaration_name ?? '');
                setDeclarationAccepted(Boolean(app.declaration_accepted));
            } catch (loadError) {
                if (active) setError(loadError.message);
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, [user, renewalMode]);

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

    async function savePersonal() {
        if (!personal.last_name.trim() || !personal.given_name.trim()) throw new Error('Enter your last name and given name.');
        const age = personal.birthday ? calculateAge(personal.birthday) : personal.age;
        await upsertOwn('applicant_profiles', user.id, {
            ...personal,
            age: age === '' ? null : Number(age),
            height: personal.height === '' ? null : Number(personal.height),
            weight: personal.weight === '' ? null : Number(personal.weight),
            birthday: personal.birthday || null,
        });
        await logActivity({ action: 'application.profile', category: 'application', description: 'Updated personal information.', subjectType: 'application', subjectId: application.id });
        setPersonal((previous) => ({ ...previous, age }));
        setNotice('Personal information saved.');
    }

    async function saveEducation() {
        if (!education.school_name.trim() || !education.year_level.trim()) throw new Error('Enter your school name and year level.');
        await upsertOwn('educational_backgrounds', user.id, education);
        setNotice('Educational background saved.');
    }

    async function saveEssay() {
        if (!essay.trim()) throw new Error('Write your essay or statement of purpose.');
        const { error: updateError } = await supabase
            .from('applications')
            .update({ essay, service_obligation_willing: serviceWilling, service_obligation_choice: serviceWilling && serviceChoice ? serviceChoice : null })
            .eq('id', application.id);
        if (updateError) throw new Error(updateError.message);
        setNotice('Essay and service obligation saved.');
    }

    async function saveFamily() {
        const siblings = family.siblings.filter((row) => row.name?.trim());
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
        if (!declarationAccepted) throw new Error('Please accept the applicant’s declaration.');
        if (!declarationName.trim()) throw new Error('Type your full name to sign the declaration.');
        const { error: updateError } = await supabase
            .from('applications')
            .update({ declaration_name: declarationName.trim(), declaration_accepted: true, declaration_signed_at: new Date().toISOString() })
            .eq('id', application.id);
        if (updateError) throw new Error(updateError.message);
        setNotice('Declaration signed.');
    }

    async function submitApplication() {
        if (!declarationAccepted) throw new Error('Sign the applicant’s declaration before submitting.');
        const { data, error: submitError } = await supabase
            .from('applications')
            .update({ status: 'submitted', submitted_at: new Date().toISOString() })
            .eq('id', application.id)
            .select('*')
            .single();
        if (submitError) throw new Error(submitError.message);

        await logActivity({
            action: 'application.submitted',
            category: 'application',
            description: `Submitted ${isRenewal ? 'renewal' : 'new'} scholarship application ${application.reference_no}.`,
            subjectType: 'application',
            subjectId: application.id,
            properties: { reference_no: application.reference_no, application_type: application.application_type },
        });
        setApplication(data);
        navigate('/student/tracking');
    }

    const stepSavers = [savePersonal, saveEducation, saveEssay, saveFamily, null, saveDeclaration, null];

    const goNext = async () => {
        clearFeedback();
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
        setStep((current) => Math.min(current + 1, APPLICATION_STEPS.length - 1));
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const goBack = () => {
        clearFeedback();
        setStep((current) => Math.max(current - 1, 0));
        window.scrollTo({ top: 0, behavior: 'smooth' });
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
            <StudentLayout title="Scholarship Application" subtitle={renewalMode ? 'Renew your scholarship for the semester.' : 'Complete your NEAP scholarship application.'}>
                <PageSkeleton rows={2} />
            </StudentLayout>
        );
    }

    const statusBanner = locked && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3.5 text-[12.5px] leading-relaxed text-blue-700">
            <strong className="font-bold">Application {application.status.replace('_', ' ')}.</strong> Your application was submitted on{' '}
            {formatDate(application.submitted_at)} and is now read-only. Track its progress in{' '}
            <Link to="/student/tracking" className="font-bold underline">Application Tracking</Link>.
        </div>
    );

    return (
        <StudentLayout
            title={isRenewal ? 'Semester Renewal' : 'Scholarship Application'}
            subtitle={isRenewal ? 'Update your information and capture your renewal requirements.' : 'Complete the seven steps below. Your progress is saved as you go.'}
        >
            <div className="space-y-4">
                {statusBanner}

                <div className="rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
                    <div className="no-scrollbar flex gap-1 overflow-x-auto">
                        {APPLICATION_STEPS.map((label, index) => {
                            const active = step === index;
                            const complete = step > index;
                            return (
                                <button
                                    key={label}
                                    type="button"
                                    onClick={() => {
                                        clearFeedback();
                                        setStep(index);
                                    }}
                                    className={`flex min-w-max items-center gap-2 rounded-xl px-3 py-2 text-[11.5px] font-semibold transition-colors ${
                                        active ? 'bg-[#0E254B] text-white' : complete ? 'bg-emerald-50 text-emerald-700' : 'text-slate-500 hover:bg-slate-50'
                                    }`}
                                >
                                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${active ? 'bg-white/20' : complete ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-500'}`}>
                                        {complete ? '✓' : index + 1}
                                    </span>
                                    {label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                    <FormError>{error}</FormError>
                    <SuccessNote>{notice}</SuccessNote>
                    {application?.reference_no && (
                        <p className="mb-4 text-[11px] text-slate-400">
                            Reference: <span className="font-mono font-bold text-slate-600">{application.reference_no}</span> · {isRenewal ? 'Renewal application' : 'New application'}
                        </p>
                    )}

                    {step === 0 && (
                        <div className="space-y-4">
                            <h2 className="text-sm font-extrabold text-[#0E254B]">Personal information</h2>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <Field label="Last name" required><TextInput required value={personal.last_name} onChange={(e) => setPersonal({ ...personal, last_name: e.target.value })} /></Field>
                                <Field label="Given name" required><TextInput required value={personal.given_name} onChange={(e) => setPersonal({ ...personal, given_name: e.target.value })} /></Field>
                                <Field label="Middle name"><TextInput value={personal.middle_name} onChange={(e) => setPersonal({ ...personal, middle_name: e.target.value })} /></Field>
                            </div>
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                <Field label="House no."><TextInput value={personal.house_no} onChange={(e) => setPersonal({ ...personal, house_no: e.target.value })} /></Field>
                                <Field label="Street / Sitio"><TextInput value={personal.street_sitio} onChange={(e) => setPersonal({ ...personal, street_sitio: e.target.value })} /></Field>
                                <Field label="Barangay"><TextInput value={personal.barangay} onChange={(e) => setPersonal({ ...personal, barangay: e.target.value })} /></Field>
                                <Field label="Municipality"><TextInput value={personal.municipality} onChange={(e) => setPersonal({ ...personal, municipality: e.target.value })} /></Field>
                            </div>
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                <Field label="Province"><TextInput value={personal.province} onChange={(e) => setPersonal({ ...personal, province: e.target.value })} /></Field>
                                <Field label="Birthday"><TextInput type="date" value={personal.birthday ?? ''} onChange={(e) => setPersonal({ ...personal, birthday: e.target.value })} /></Field>
                                <Field label="Age" hint="Auto from birthday"><TextInput value={personal.birthday ? calculateAge(personal.birthday) : personal.age} onChange={(e) => setPersonal({ ...personal, age: e.target.value })} inputMode="numeric" /></Field>
                                <Field label="Civil status"><Select value={personal.civil_status} onChange={(e) => setPersonal({ ...personal, civil_status: e.target.value })}><option value="">Select</option>{['Single', 'Married', 'Widowed', 'Separated'].map((option) => <option key={option}>{option}</option>)}</Select></Field>
                            </div>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <Field label="Contact number"><TextInput value={personal.contact_no} onChange={(e) => setPersonal({ ...personal, contact_no: e.target.value })} inputMode="tel" /></Field>
                                <Field label="Place of birth"><TextInput value={personal.place_of_birth} onChange={(e) => setPersonal({ ...personal, place_of_birth: e.target.value })} /></Field>
                                <Field label="Email address"><TextInput type="email" value={personal.email_address} onChange={(e) => setPersonal({ ...personal, email_address: e.target.value })} /></Field>
                            </div>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <Field label="Height (cm)"><TextInput value={personal.height} onChange={(e) => setPersonal({ ...personal, height: e.target.value })} inputMode="decimal" /></Field>
                                <Field label="Weight (kg)"><TextInput value={personal.weight} onChange={(e) => setPersonal({ ...personal, weight: e.target.value })} inputMode="decimal" /></Field>
                                <Field label="Special skills"><TextInput value={personal.special_skills} onChange={(e) => setPersonal({ ...personal, special_skills: e.target.value })} placeholder="e.g. programming, public speaking" /></Field>
                            </div>
                        </div>
                    )}

                    {step === 1 && (
                        <div className="space-y-4">
                            <h2 className="text-sm font-extrabold text-[#0E254B]">Educational background</h2>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <Field label="School name" required><TextInput required value={education.school_name} onChange={(e) => setEducation({ ...education, school_name: e.target.value })} /></Field>
                                <Field label="Year level" required><TextInput required value={education.year_level} onChange={(e) => setEducation({ ...education, year_level: e.target.value })} placeholder="e.g. Grade 12 / 4th Year" /></Field>
                                <Field label="School type"><Select value={education.school_type} onChange={(e) => setEducation({ ...education, school_type: e.target.value })}><option value="public">Public</option><option value="private">Private</option></Select></Field>
                                <Field label="Course / major"><TextInput value={education.course_major} onChange={(e) => setEducation({ ...education, course_major: e.target.value })} /></Field>
                            </div>
                            <Field label="Academic standing"><TextInput value={education.academic_standing} onChange={(e) => setEducation({ ...education, academic_standing: e.target.value })} placeholder="e.g. Dean's Lister, GPA 1.75" /></Field>
                        </div>
                    )}

                    {step === 2 && (
                        <div className="space-y-4">
                            <h2 className="text-sm font-extrabold text-[#0E254B]">Essay / statement of purpose</h2>
                            <Field label="Why do you deserve the NEAP scholarship?" hint="Minimum 200 words recommended" required>
                                <Textarea rows={9} value={essay} onChange={(e) => setEssay(e.target.value)} placeholder="Tell the NEAP committee about yourself, your goals, and why you need this assistance…" />
                            </Field>
                            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                                <Checkbox checked={serviceWilling} onChange={setServiceWilling} label="I am willing to fulfill the NEAP service obligation (community clean-up or tree planting)." />
                                {serviceWilling && (
                                    <div className="mt-3 max-w-xs">
                                        <Field label="Preferred service activity">
                                            <Select value={serviceChoice} onChange={(e) => setServiceChoice(e.target.value)}>
                                                <option value="">Select an activity</option>
                                                {SERVICE_OBLIGATIONS.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
                                            </Select>
                                        </Field>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {step === 3 && (
                        <div className="space-y-5">
                            <h2 className="text-sm font-extrabold text-[#0E254B]">Family background</h2>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <Field label="Father's name"><TextInput value={family.father_name} onChange={(e) => setFamily({ ...family, father_name: e.target.value })} /></Field>
                                <Field label="Father's occupation"><TextInput value={family.father_occupation} onChange={(e) => setFamily({ ...family, father_occupation: e.target.value })} /></Field>
                                <Field label="Mother's name"><TextInput value={family.mother_name} onChange={(e) => setFamily({ ...family, mother_name: e.target.value })} /></Field>
                                <Field label="Mother's occupation"><TextInput value={family.mother_occupation} onChange={(e) => setFamily({ ...family, mother_occupation: e.target.value })} /></Field>
                                <Field label="Contact numbers"><TextInput value={family.contact_numbers} onChange={(e) => setFamily({ ...family, contact_numbers: e.target.value })} /></Field>
                                <Field label="Household annual income (PHP)"><TextInput value={family.household_annual_income} onChange={(e) => setFamily({ ...family, household_annual_income: e.target.value })} inputMode="decimal" /></Field>
                            </div>
                            <Field label="Family address"><TextInput value={family.address} onChange={(e) => setFamily({ ...family, address: e.target.value })} /></Field>

                            <div>
                                <p className="mb-2 text-[12px] font-bold text-slate-600">Siblings</p>
                                <div className="space-y-2">
                                    {family.siblings.map((row, index) => (
                                        <div key={index} className="grid grid-cols-[1.4fr_0.6fr_1.4fr] gap-2">
                                            <TextInput placeholder={`Sibling ${index + 1} name`} value={row.name ?? ''} onChange={(e) => setFamily({ ...family, siblings: family.siblings.map((item, i) => i === index ? { ...item, name: e.target.value } : item) })} />
                                            <TextInput placeholder="Age" value={row.age ?? ''} onChange={(e) => setFamily({ ...family, siblings: family.siblings.map((item, i) => i === index ? { ...item, age: e.target.value } : item) })} inputMode="numeric" />
                                            <TextInput placeholder="Grade level / occupation" value={row.grade_school ?? ''} onChange={(e) => setFamily({ ...family, siblings: family.siblings.map((item, i) => i === index ? { ...item, grade_school: e.target.value } : item) })} />
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="border-t border-slate-100 pt-5">
                                <h3 className="text-[13px] font-extrabold text-[#0E254B]">Parent's / guardian's information</h3>
                                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <Field label="Name"><TextInput value={guardian.name} onChange={(e) => setGuardian({ ...guardian, name: e.target.value })} /></Field>
                                    <Field label="Relationship"><TextInput value={guardian.relationship} onChange={(e) => setGuardian({ ...guardian, relationship: e.target.value })} placeholder="e.g. Mother" /></Field>
                                    <Field label="Occupation"><TextInput value={guardian.occupation} onChange={(e) => setGuardian({ ...guardian, occupation: e.target.value })} /></Field>
                                    <Field label="Contact number"><TextInput value={guardian.contact_no} onChange={(e) => setGuardian({ ...guardian, contact_no: e.target.value })} /></Field>
                                </div>
                                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <Field label="Address"><TextInput value={guardian.address} onChange={(e) => setGuardian({ ...guardian, address: e.target.value })} /></Field>
                                    <Field label="Signature (type full name)"><TextInput value={guardian.signature} onChange={(e) => setGuardian({ ...guardian, signature: e.target.value })} /></Field>
                                </div>
                            </div>
                        </div>
                    )}

                    {step === 4 && (
                        <div className="space-y-4">
                            <h2 className="text-sm font-extrabold text-[#0E254B]">Documentary requirements</h2>
                            <p className="text-[12.5px] leading-relaxed text-slate-500">
                                Capture each document with your device camera. Once submitted, a document is locked while NEAP Staff review it.
                            </p>

                            <div className="space-y-2.5">
                                {onlineKeys.map((key) => {
                                    const meta = ONLINE_REQUIREMENTS[key];
                                    const doc = documentMap[key];
                                    const canCapture = !doc || ['for_correction', 'rejected'].includes(doc.document_status);
                                    return (
                                        <div key={key} className="flex flex-col gap-2.5 rounded-xl border border-slate-200 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                                            <div className="min-w-0">
                                                <p className="text-[13px] font-bold text-slate-800">{meta.label}</p>
                                                <p className="mt-0.5 text-[11.5px] leading-snug text-slate-400">{meta.description}</p>
                                                {doc && (
                                                    <div className="mt-1.5">
                                                        <StatusChip
                                                            label={doc.document_status === 'verified' ? 'Verified' : doc.document_status === 'for_correction' ? 'For correction' : doc.document_status === 'rejected' ? 'Rejected' : 'Pending verification'}
                                                            cls={doc.document_status === 'verified' ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : doc.document_status === 'for_correction' ? 'bg-orange-50 text-orange-700 ring-orange-200' : doc.document_status === 'rejected' ? 'bg-red-50 text-red-700 ring-red-200' : 'bg-amber-50 text-amber-700 ring-amber-200'}
                                                        />
                                                    </div>
                                                )}
                                            </div>
                                            <button
                                                type="button"
                                                disabled={!canCapture || locked}
                                                onClick={() => setCaptureFor({ key, ...meta })}
                                                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0E254B] px-3.5 py-2 text-[12px] font-bold text-white hover:bg-[#143D73] disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                                            >
                                                <Icon path={ICONS.camera} className="h-4 w-4" />
                                                {doc ? (canCapture ? 'Capture new version' : 'Awaiting review') : 'Capture with camera'}
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>

                            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Submitted in person at the NEAP Office</p>
                                <ul className="mt-2 space-y-1.5">
                                    {PHYSICAL_REQUIREMENTS.map((item) => (
                                        <li key={item.key} className="flex items-center gap-2 text-[12.5px] text-slate-600">
                                            <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                                            {item.label}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </div>
                    )}

                    {step === 5 && (
                        <div className="space-y-4">
                            <h2 className="text-sm font-extrabold text-[#0E254B]">Applicant's declaration</h2>
                            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-[12.5px] leading-relaxed text-slate-600">
                                I hereby certify that all information and documents I have provided in this application are true, correct,
                                and complete. I understand that any false statement or falsified document may disqualify my application and
                                require me to return any assistance received. I authorize the NEAP Office to verify my information with my
                                school and the relevant government offices, and I commit to fulfill the service obligation of the program if
                                I am selected.
                            </div>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <Field label="Type your full name to sign" required><TextInput required value={declarationName} onChange={(e) => setDeclarationName(e.target.value)} placeholder="Full name" /></Field>
                                <div className="flex items-end pb-3">
                                    <p className="text-[11px] text-slate-400">Signed on {formatDate(new Date())}</p>
                                </div>
                            </div>
                            <Checkbox checked={declarationAccepted} onChange={setDeclarationAccepted} label="I have read and agree to the applicant's declaration above." />
                        </div>
                    )}

                    {step === 6 && (
                        <div className="space-y-4">
                            <h2 className="text-sm font-extrabold text-[#0E254B]">Review and submit</h2>
                            <div className="grid gap-3 sm:grid-cols-2">
                                {[
                                    ['Applicant', `${personal.given_name} ${personal.middle_name} ${personal.last_name}`.trim() || '—'],
                                    ['Address', [personal.house_no, personal.street_sitio, personal.barangay, personal.municipality].filter(Boolean).join(', ') || '—'],
                                    ['School', education.school_name || '—'],
                                    ['Year level', education.year_level || '—'],
                                    ['Guardian', guardian.name ? `${guardian.name} (${guardian.relationship})` : '—'],
                                    ['Documents captured', `${documents.length} of ${onlineKeys.length}`],
                                ].map(([label, value]) => (
                                    <div key={label} className="rounded-xl border border-slate-200 px-3.5 py-2.5">
                                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
                                        <p className="mt-0.5 text-[13px] font-semibold leading-snug text-slate-700">{value}</p>
                                    </div>
                                ))}
                            </div>

                            <div className="rounded-xl border border-slate-200 px-3.5 py-3">
                                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Essay</p>
                                <p className="mt-1 line-clamp-4 whitespace-pre-line text-[12.5px] leading-relaxed text-slate-600">{essay || '—'}</p>
                            </div>

                            {documents.length < onlineKeys.length && (
                                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[12px] leading-relaxed text-amber-800">
                                    {onlineKeys.length - documents.length} requirement{onlineKeys.length - documents.length === 1 ? '' : 's'} not captured yet.
                                    You can still submit and capture the rest from My Requirements, but verification may be delayed.
                                </div>
                            )}

                            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                                <Link to="/student/application/print" className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2.5 text-[13px] font-semibold text-slate-600 hover:bg-slate-50">
                                    <Icon path={ICONS.print} className="h-4 w-4" />
                                    Print official application form
                                </Link>
                                <PrimaryButton type="button" onClick={async () => {
                                    clearFeedback();
                                    setBusy(true);
                                    try {
                                        await submitApplication();
                                    } catch (submitError) {
                                        setError(submitError.message);
                                    } finally {
                                        setBusy(false);
                                    }
                                }} busy={busy} disabled={locked}>
                                    {locked ? 'Already submitted' : 'Submit application'}
                                </PrimaryButton>
                            </div>
                        </div>
                    )}

                    <div className="mt-6 flex items-center justify-between gap-2 border-t border-slate-100 pt-4">
                        <SecondaryButton type="button" onClick={goBack} disabled={step === 0}>
                            <Icon path={ICONS.arrowLeft} className="h-4 w-4" />
                            Back
                        </SecondaryButton>
                        {step < APPLICATION_STEPS.length - 1 && (
                            <PrimaryButton type="button" onClick={goNext} busy={busy}>
                                Save & continue
                                <Icon path={ICONS.chevronRight} className="h-4 w-4" />
                            </PrimaryButton>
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
