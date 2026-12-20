import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import { fetchFullApplication, logActivity, upsertOwn } from '@/lib/data';
import { formatDate } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { Field, FormError, PrimaryButton, SecondaryButton, Select, TextInput, Textarea } from '@/components/Form';
import PageSkeleton from '@/components/PageSkeleton';
import AvatarUploader from '@/components/AvatarUploader';
import SchoolSelect from '@/components/SchoolSelect';
import { SectionCard } from '@/components/ui';
import {
    MUNICIPALITY_NAMES,
    PROVINCE,
    barangaysOf,
    withSavedOption,
} from '@/lib/address';

function InfoRow({ label, value }) {
    return (
        <div className="flex flex-col gap-0.5 border-b border-slate-100 py-2.5 last:border-0 sm:flex-row sm:items-center sm:gap-3">
            <span className="shrink-0 text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-400 sm:w-40">{label}</span>
            <span className="text-[13px] font-medium text-slate-700">
                {value || <span className="italic text-slate-300">Not provided</span>}
            </span>
        </div>
    );
}

const PERSONAL_FIELDS = [
    { name: 'given_name', label: 'Given name', required: true },
    { name: 'last_name', label: 'Last name', required: true },
    { name: 'middle_name', label: 'Middle name' },
    { name: 'birthday', label: 'Birthday', type: 'date' },
    { name: 'age', label: 'Age', type: 'number' },
    { name: 'civil_status', label: 'Civil status' },
    { name: 'contact_no', label: 'Contact no.', type: 'tel' },
    { name: 'place_of_birth', label: 'Place of birth' },
    { name: 'height', label: 'Height (cm)', type: 'number' },
    { name: 'weight', label: 'Weight (kg)', type: 'number' },
    { name: 'email_address', label: 'Email address', type: 'email' },
];

const ADDRESS_FIELDS = [
    { name: 'house_no', label: 'House no.' },
    { name: 'street_sitio', label: 'Street / Sitio' },
];

const EDUCATION_FIELDS = [
    { name: 'year_level', label: 'Year level', required: true },
    { name: 'course_major', label: 'Course / Major' },
    { name: 'academic_standing', label: 'Academic standing' },
];

function trimDecimal(value) {
    if (value === null || value === undefined || value === '') return null;
    return String(value).replace(/\.0+$/, '');
}

function FormField({ field, value, onChange }) {
    return (
        <Field label={field.label} required={field.required}>
            <TextInput
                name={field.name}
                type={field.type ?? 'text'}
                step={field.type === 'number' ? 'any' : undefined}
                value={value ?? ''}
                onChange={onChange}
            />
        </Field>
    );
}

export function ProfileContent({ compact = false }) {
    const { user, profile, fullName } = useAuth();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [saved, setSaved] = useState('');
    const [editing, setEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [applicant, setApplicant] = useState(null);
    const [education, setEducation] = useState(null);
    const [form, setForm] = useState({});

    useEffect(() => {
        let active = true;
        (async () => {
            if (!user) return;
            try {
                const full = await fetchFullApplication(user.id);
                if (!active) return;
                setApplicant(full.applicant);
                setEducation(full.education);
                setForm({
                    last_name: full.applicant?.last_name ?? '',
                    given_name: full.applicant?.given_name ?? '',
                    middle_name: full.applicant?.middle_name ?? '',
                    birthday: full.applicant?.birthday ? String(full.applicant.birthday).slice(0, 10) : '',
                    age: full.applicant?.age ?? '',
                    civil_status: full.applicant?.civil_status ?? '',
                    contact_no: full.applicant?.contact_no ?? '',
                    place_of_birth: full.applicant?.place_of_birth ?? '',
                    height: full.applicant?.height != null ? trimDecimal(full.applicant.height) : '',
                    weight: full.applicant?.weight != null ? trimDecimal(full.applicant.weight) : '',
                    email_address: full.applicant?.email_address ?? profile?.email ?? '',
                    special_skills: full.applicant?.special_skills ?? '',
                    house_no: full.applicant?.house_no ?? '',
                    street_sitio: full.applicant?.street_sitio ?? '',
                    barangay: full.applicant?.barangay ?? '',
                    municipality: full.applicant?.municipality ?? 'Naujan',
                    province: full.applicant?.province ?? 'Oriental Mindoro',
                    school_name: full.education?.school_name ?? '',
                    year_level: full.education?.year_level ?? '',
                    school_type: full.education?.school_type ?? 'public',
                    course_major: full.education?.course_major ?? '',
                    academic_standing: full.education?.academic_standing ?? '',
                });
            } catch (loadError) {
                if (active) setError(loadError.message);
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, [user, profile?.email]);

    const onChange = (event) => setForm((prev) => ({ ...prev, [event.target.name]: event.target.value }));

    // Switching municipality clears the barangay so the two stay consistent.
    const onChangeMunicipality = (event) => {
        const municipality = event.target.value;
        setForm((prev) => ({ ...prev, municipality, barangay: '' }));
    };

    const save = async () => {
        if (!user) return;
        if (!form.given_name.trim() || !form.last_name.trim()) {
            setError('Given name and last name are required — they are printed on your official NEAP form.');
            return;
        }
        if (!form.school_name.trim() || !form.year_level.trim()) {
            setError('School name and year level are required.');
            return;
        }
        setSaving(true);
        setError('');
        setSaved('');
        try {
            await upsertOwn('applicant_profiles', user.id, {
                last_name: form.last_name.trim(),
                given_name: form.given_name.trim(),
                middle_name: form.middle_name || null,
                house_no: form.house_no || null,
                street_sitio: form.street_sitio || null,
                barangay: form.barangay || null,
                municipality: form.municipality || 'Naujan',
                province: form.province || 'Oriental Mindoro',
                birthday: form.birthday || null,
                age: form.age ? Number(form.age) : null,
                civil_status: form.civil_status || null,
                contact_no: form.contact_no || null,
                place_of_birth: form.place_of_birth || null,
                height: form.height ? Number(form.height) : null,
                weight: form.weight ? Number(form.weight) : null,
                email_address: form.email_address || null,
                special_skills: form.special_skills || null,
            });

            await upsertOwn('educational_backgrounds', user.id, {
                school_name: form.school_name.trim(),
                year_level: form.year_level.trim(),
                school_type: form.school_type || 'public',
                course_major: form.course_major || null,
                academic_standing: form.academic_standing || null,
            });

            const full = await fetchFullApplication(user.id);
            setApplicant(full.applicant);
            setEducation(full.education);
            setEditing(false);
            setSaved('Your profile has been updated.');
            await logActivity({
                action: 'profile.update',
                category: 'profile',
                description: 'Student updated personal, address and educational information.',
                subjectType: 'profile',
            });
        } catch (saveError) {
            setError(saveError.message);
        } finally {
            setSaving(false);
        }
    };

    const cancel = () => {
        setEditing(false);
        setError('');
        // Reset the form from the saved records.
        setForm((prev) => ({
            ...prev,
            last_name: applicant?.last_name ?? '',
            given_name: applicant?.given_name ?? '',
            middle_name: applicant?.middle_name ?? '',
            birthday: applicant?.birthday ? String(applicant.birthday).slice(0, 10) : '',
            age: applicant?.age ?? '',
            civil_status: applicant?.civil_status ?? '',
            contact_no: applicant?.contact_no ?? '',
            place_of_birth: applicant?.place_of_birth ?? '',
            height: applicant?.height != null ? trimDecimal(applicant.height) : '',
            weight: applicant?.weight != null ? trimDecimal(applicant.weight) : '',
            email_address: applicant?.email_address ?? '',
            special_skills: applicant?.special_skills ?? '',
            house_no: applicant?.house_no ?? '',
            street_sitio: applicant?.street_sitio ?? '',
            barangay: applicant?.barangay ?? '',
            municipality: applicant?.municipality ?? 'Naujan',
            province: applicant?.province ?? 'Oriental Mindoro',
            school_name: education?.school_name ?? '',
            year_level: education?.year_level ?? '',
            school_type: education?.school_type ?? 'public',
            course_major: education?.course_major ?? '',
            academic_standing: education?.academic_standing ?? '',
        }));
    };

    if (loading) return <PageSkeleton rows={3} />;

    const displayName = applicant
        ? [applicant.given_name, applicant.middle_name, applicant.last_name].filter(Boolean).join(' ')
        : fullName;

    return (
        <div className="w-full space-y-5">
                <FormError>{error}</FormError>
                {saved && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{saved}</div>
                )}

                <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:p-6">
                    <div className="flex min-w-0 items-center gap-4">
                        <AvatarUploader
                            name={displayName}
                            sizeClass="h-14 w-14"
                            roundedClass="rounded-2xl"
                            textClass="text-lg"
                            toneClass="bg-gradient-to-br from-[#0E254B] to-[#2C6BA8] font-extrabold tracking-wide text-white"
                            showLabel={!compact}
                        />
                        <div className="min-w-0">
                            <p className="truncate text-lg font-extrabold leading-tight text-[#0E254B]">{displayName || 'Student'}</p>
                            <p className="truncate text-[13px] text-slate-400">{profile?.email}</p>
                            {profile?.student_id_no && (
                                <p className="truncate text-[11px] text-slate-400">
                                    LRN <span className="font-mono font-semibold text-slate-500">{profile.student_id_no}</span>
                                </p>
                            )}
                            <span className="mt-1.5 inline-block rounded-full bg-[#0E254B]/[0.06] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0E254B]">
                                Student
                            </span>
                        </div>
                    </div>
                    {!editing && (
                        <PrimaryButton type="button" onClick={() => setEditing(true)} className="shrink-0">
                            <Icon path={ICONS.edit} className="h-4 w-4" />
                            Edit profile
                        </PrimaryButton>
                    )}
                </div>

                {editing ? (
                    <div className="space-y-5">
                        <div className="rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm sm:p-6">
                            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                                <h3 className="text-base font-bold text-[#0E254B]">Personal information</h3>
                                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Printed on the NEAP form</span>
                            </div>
                            <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${compact ? '' : 'lg:grid-cols-3'}`}>
                                {PERSONAL_FIELDS.map((field) => (
                                    <FormField key={field.name} field={field} value={form[field.name]} onChange={onChange} />
                                ))}
                                <Field label="Special skills" className={compact ? 'sm:col-span-2' : 'sm:col-span-2 lg:col-span-3'}>
                                    <Textarea name="special_skills" value={form.special_skills} onChange={onChange} rows={2} />
                                </Field>
                            </div>
                        </div>

                        <div className={`grid grid-cols-1 items-start gap-5 ${compact ? '' : 'lg:grid-cols-2'}`}>
                            <div className="rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm sm:p-6">
                                <h3 className="mb-5 text-base font-bold text-[#0E254B]">Address</h3>
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    {ADDRESS_FIELDS.map((field) => (
                                        <FormField key={field.name} field={field} value={form[field.name]} onChange={onChange} />
                                    ))}
                                    <Field label="Barangay">
                                        <Select name="barangay" value={form.barangay ?? ''} onChange={onChange} disabled={!form.municipality}>
                                            <option value="">{form.municipality ? 'Select barangay' : 'Select municipality first'}</option>
                                            {withSavedOption(barangaysOf(form.municipality), form.barangay).map((name) => (
                                                <option key={name} value={name}>{name}</option>
                                            ))}
                                        </Select>
                                    </Field>
                                    <Field label="Municipality">
                                        <Select name="municipality" value={form.municipality ?? ''} onChange={onChangeMunicipality}>
                                            <option value="">Select municipality</option>
                                            {withSavedOption(MUNICIPALITY_NAMES, form.municipality).map((name) => (
                                                <option key={name} value={name}>{name}</option>
                                            ))}
                                        </Select>
                                    </Field>
                                    <Field label="Province">
                                        <Select name="province" value={form.province ?? ''} onChange={onChange}>
                                            <option value="">Select province</option>
                                            {withSavedOption([PROVINCE], form.province).map((name) => (
                                                <option key={name} value={name}>{name}</option>
                                            ))}
                                        </Select>
                                    </Field>
                                </div>
                            </div>

                            <div className="rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm sm:p-6">
                                <h3 className="mb-5 text-base font-bold text-[#0E254B]">Educational background</h3>
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <SchoolSelect
                                        label="School name"
                                        labelClassName="mb-1.5 block text-[12px] font-bold text-slate-600"
                                        required
                                        className="sm:col-span-2"
                                        value={form.school_name ?? ''}
                                        maxLength={120}
                                        onChange={(value) => setForm((prev) => ({ ...prev, school_name: value }))}
                                        onSchoolSelect={(school) =>
                                            setForm((prev) => ({ ...prev, school_name: school.name, school_type: school.type }))
                                        }
                                    />
                                    {EDUCATION_FIELDS.map((field) => (
                                        <FormField key={field.name} field={field} value={form[field.name]} onChange={onChange} />
                                    ))}
                                    <Field label="School type" required>
                                        <Select name="school_type" value={form.school_type} onChange={onChange}>
                                            <option value="public">Public</option>
                                            <option value="private">Private</option>
                                        </Select>
                                    </Field>
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-wrap gap-3">
                            <PrimaryButton type="button" busy={saving} onClick={save}>
                                Save changes
                            </PrimaryButton>
                            <SecondaryButton type="button" onClick={cancel}>
                                Cancel
                            </SecondaryButton>
                        </div>
                    </div>
                ) : (
                    <div className={`grid grid-cols-1 items-start gap-5 ${compact ? '' : 'lg:grid-cols-2'}`}>
                        <SectionCard title="Personal information">
                            <InfoRow label="Full name" value={displayName} />
                            <InfoRow label="Birthday" value={applicant?.birthday ? formatDate(applicant.birthday) : null} />
                            <InfoRow label="Age" value={applicant?.age} />
                            <InfoRow label="Civil status" value={applicant?.civil_status} />
                            <InfoRow label="Contact no." value={applicant?.contact_no} />
                            <InfoRow label="Place of birth" value={applicant?.place_of_birth} />
                            <InfoRow label="Height" value={applicant?.height ? `${trimDecimal(applicant.height)} cm` : null} />
                            <InfoRow label="Weight" value={applicant?.weight ? `${trimDecimal(applicant.weight)} kg` : null} />
                            <InfoRow label="Email" value={applicant?.email_address} />
                            <InfoRow label="Special skills" value={applicant?.special_skills} />
                        </SectionCard>

                        <div className="space-y-5">
                            <SectionCard title="Address">
                                <InfoRow label="House no." value={applicant?.house_no} />
                                <InfoRow label="Street / Sitio" value={applicant?.street_sitio} />
                                <InfoRow label="Barangay" value={applicant?.barangay} />
                                <InfoRow label="Municipality" value={applicant?.municipality} />
                                <InfoRow label="Province" value={applicant?.province} />
                            </SectionCard>

                            <SectionCard title="Educational background">
                                <InfoRow label="School name" value={education?.school_name} />
                                <InfoRow label="Year level" value={education?.year_level} />
                                <InfoRow label="School type" value={education?.school_type} />
                                <InfoRow label="Course / major" value={education?.course_major} />
                                <InfoRow label="Academic standing" value={education?.academic_standing} />
                            </SectionCard>

                            <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-[12px] leading-relaxed text-slate-500">
                                Family background and parent/guardian details are edited in the{' '}
                                <Link to="/apply" className="font-bold text-[#2C6BA8] hover:underline">scholarship application</Link>.
                            </p>
                        </div>
                    </div>
                )}
        </div>
    );
}

export default function Profile() {
    return (
        <StudentLayout title="My Profile" subtitle="Keep your personal, address and educational information accurate.">
            <ProfileContent />
        </StudentLayout>
    );
}
