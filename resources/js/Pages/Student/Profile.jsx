import { useState } from 'react';
import { router } from '@inertiajs/react';
import StudentLayout from '@/Layouts/StudentLayout';
import SchoolSelect from '@/Components/SchoolSelect';
import { MUNICIPALITY_NAMES, PROVINCE, barangaysOf, withSavedOption } from '@/lib/address';

function InfoRow({ label, value }) {
    return (
        <div className="py-2.5 border-b border-slate-100 last:border-0 flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-3">
            <span className="text-[11px] text-slate-400 font-bold uppercase tracking-[0.08em] sm:w-40 shrink-0">{label}</span>
            <span className="text-sm text-slate-700 font-medium">
                {value || <span className="text-slate-300 italic">Not provided</span>}
            </span>
        </div>
    );
}

function SectionCard({ title, children, className = '' }) {
    return (
        <div className={`bg-white rounded-2xl p-6 shadow-sm border border-slate-200/70 ${className}`}>
            <h3 className="font-bold text-[#0E254B] text-sm uppercase tracking-[0.1em] mb-3">{title}</h3>
            {children}
        </div>
    );
}

const inputClass = 'w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-700 bg-white placeholder:text-slate-300 focus:outline-none focus:border-[#0E254B] focus:ring-2 focus:ring-[#0E254B]/15 transition';

function formatDate(value) {
    if (!value) return null;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return value;
    return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

function trimDecimal(value) {
    if (value === null || value === undefined || value === '') return null;
    return String(value).replace(/\.0+$/, '');
}

function Field({ name, label, type = 'text', form, onChange }) {
    return (
        <div>
            <label className="text-[11px] font-bold text-slate-500 uppercase tracking-[0.08em] block mb-1.5">{label}</label>
            <input
                name={name}
                type={type}
                value={form[name]}
                onChange={onChange}
                className={inputClass}
            />
        </div>
    );
}

const PERSONAL_FIELDS = [
    { name: 'given_name', label: 'Given Name' },
    { name: 'last_name', label: 'Last Name' },
    { name: 'middle_name', label: 'Middle Name' },
    { name: 'birthday', label: 'Birthday', type: 'date' },
    { name: 'age', label: 'Age', type: 'number' },
    { name: 'civil_status', label: 'Civil Status' },
    { name: 'contact_no', label: 'Contact No.' },
    { name: 'place_of_birth', label: 'Place of Birth' },
    { name: 'height', label: 'Height (cm)', type: 'number' },
    { name: 'weight', label: 'Weight (kg)', type: 'number' },
    { name: 'email_address', label: 'Email Address', type: 'email' },
];

const ADDRESS_FIELDS = [
    { name: 'house_no', label: 'House No.' },
    { name: 'street_sitio', label: 'Street / Sitio' },
];

const EDUCATION_FIELDS = [
    { name: 'year_level', label: 'Year Level' },
    { name: 'school_type', label: 'School Type' },
    { name: 'course_major', label: 'Course / Major' },
    { name: 'academic_standing', label: 'Academic Standing' },
];

export default function Profile({ profile, education, auth }) {
    const [editing, setEditing] = useState(false);
    const [form, setForm]       = useState({
        last_name:       profile?.last_name ?? '',
        given_name:      profile?.given_name ?? '',
        middle_name:     profile?.middle_name ?? '',
        birthday:        profile?.birthday ? String(profile.birthday).slice(0, 10) : '',
        age:             profile?.age ?? '',
        civil_status:    profile?.civil_status ?? '',
        contact_no:      profile?.contact_no ?? '',
        place_of_birth:  profile?.place_of_birth ?? '',
        height:          profile?.height ?? '',
        weight:          profile?.weight ?? '',
        email_address:   profile?.email_address ?? '',
        special_skills:  profile?.special_skills ?? '',
        house_no:        profile?.house_no ?? '',
        street_sitio:    profile?.street_sitio ?? '',
        barangay:        profile?.barangay ?? '',
        municipality:    profile?.municipality ?? '',
        province:        profile?.province ?? '',
        // education
        school_name:       education?.school_name ?? '',
        year_level:        education?.year_level ?? '',
        school_type:       education?.school_type ?? '',
        course_major:      education?.course_major ?? '',
        academic_standing: education?.academic_standing ?? '',
    });
    const [saving, setSaving] = useState(false);

    const handleChange = (e) => {
        setForm({ ...form, [e.target.name]: e.target.value });
    };

    // Switching municipality clears the barangay so the two stay consistent.
    const handleMunicipalityChange = (e) => {
        setForm((current) => ({ ...current, municipality: e.target.value, barangay: '' }));
    };

    const handleSave = () => {
        setSaving(true);
        const profileData = {
            last_name: form.last_name, given_name: form.given_name, middle_name: form.middle_name,
            birthday: form.birthday, age: form.age, civil_status: form.civil_status,
            contact_no: form.contact_no, place_of_birth: form.place_of_birth,
            height: form.height, weight: form.weight, email_address: form.email_address,
            special_skills: form.special_skills, house_no: form.house_no,
            street_sitio: form.street_sitio, barangay: form.barangay,
            municipality: form.municipality, province: form.province,
        };
        router.post(route('apply.profile'), profileData, {
            onFinish: () => {
                const eduData = {
                    school_name: form.school_name, year_level: form.year_level,
                    school_type: form.school_type, course_major: form.course_major,
                    academic_standing: form.academic_standing,
                };
                router.post(route('apply.education'), eduData, {
                    onFinish: () => { setSaving(false); setEditing(false); },
                });
            },
        });
    };

    const fullName = profile
        ? `${profile.given_name} ${profile.middle_name ? profile.middle_name + ' ' : ''}${profile.last_name}`
        : auth?.user?.name ?? '—';

    return (
        <StudentLayout
            title="My Profile"
            subtitle="Keep your personal, address and educational information accurate — it is printed on your official NEAP form."
            auth={auth}
        >
            <div className="w-full space-y-5">

                {/* Header card */}
                <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#0E254B] to-[#2C6BA8] flex items-center justify-center shrink-0 shadow-sm">
                            <span className="text-white text-lg font-extrabold tracking-wide">
                                {(auth?.user?.name ?? 'S').split(' ').map(w => w[0]).slice(0,2).join('').toUpperCase()}
                            </span>
                        </div>
                        <div className="min-w-0">
                            <p className="font-extrabold text-[#0E254B] text-lg leading-tight truncate">{fullName}</p>
                            <p className="text-sm text-slate-400 truncate">{auth?.user?.email}</p>
                            {auth?.user?.student_id_no && (
                                <p className="text-[11px] text-slate-400 truncate">
                                    LRN <span className="font-mono font-semibold text-slate-500">{auth.user.student_id_no}</span>
                                </p>
                            )}
                            <span className="inline-block mt-1.5 px-2 py-0.5 rounded-full bg-[#0E254B]/[0.06] text-[#0E254B] text-[10px] font-bold uppercase tracking-wider">
                                Student
                            </span>
                        </div>
                    </div>
                    {!editing && (
                        <button
                            onClick={() => setEditing(true)}
                            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-bold hover:bg-[#143D73] transition-colors shrink-0"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Z" />
                            </svg>
                            Edit Profile
                        </button>
                    )}
                </div>

                {editing ? (
                    /* ── EDIT FORM ── */
                    <div className="space-y-5">
                        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/70">
                            <div className="flex items-center justify-between gap-3 mb-5">
                                <h3 className="font-bold text-[#0E254B] text-base">Personal Information</h3>
                                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Required for the NEAP form</span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                {PERSONAL_FIELDS.map(f => (
                                    <Field key={f.name} {...f} form={form} onChange={handleChange} />
                                ))}
                                <div className="sm:col-span-2 lg:col-span-3">
                                    <label className="text-[11px] font-bold text-slate-500 uppercase tracking-[0.08em] block mb-1.5">Special Skills</label>
                                    <textarea
                                        name="special_skills"
                                        value={form.special_skills}
                                        onChange={handleChange}
                                        rows={2}
                                        className={`${inputClass} resize-y`}
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                            <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/70">
                                <h3 className="font-bold text-[#0E254B] text-base mb-5">Address</h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    {ADDRESS_FIELDS.map(f => (
                                        <Field key={f.name} {...f} form={form} onChange={handleChange} />
                                    ))}
                                    <div>
                                        <label className="text-[11px] font-bold text-slate-500 uppercase tracking-[0.08em] block mb-1.5">Barangay</label>
                                        <select
                                            name="barangay"
                                            value={form.barangay}
                                            onChange={handleChange}
                                            disabled={!form.municipality}
                                            className={`${inputClass} ${form.municipality ? '' : 'bg-slate-50 text-slate-400'}`}
                                        >
                                            <option value="">{form.municipality ? 'Select barangay' : 'Select municipality first'}</option>
                                            {withSavedOption(barangaysOf(form.municipality), form.barangay).map(name => (
                                                <option key={name} value={name}>{name}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="text-[11px] font-bold text-slate-500 uppercase tracking-[0.08em] block mb-1.5">Municipality</label>
                                        <select name="municipality" value={form.municipality} onChange={handleMunicipalityChange} className={inputClass}>
                                            <option value="">Select municipality</option>
                                            {withSavedOption(MUNICIPALITY_NAMES, form.municipality).map(name => (
                                                <option key={name} value={name}>{name}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="text-[11px] font-bold text-slate-500 uppercase tracking-[0.08em] block mb-1.5">Province</label>
                                        <select name="province" value={form.province} onChange={handleChange} className={inputClass}>
                                            <option value="">Select province</option>
                                            {withSavedOption([PROVINCE], form.province).map(name => (
                                                <option key={name} value={name}>{name}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                            </div>

                            <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/70">
                                <h3 className="font-bold text-[#0E254B] text-base mb-5">Educational Background</h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <SchoolSelect
                                        label="School Name"
                                        labelClassName="text-[11px] font-bold text-slate-500 uppercase tracking-[0.08em] block mb-1.5"
                                        className="sm:col-span-2"
                                        value={form.school_name}
                                        maxLength={120}
                                        inputClassName={inputClass}
                                        placeholder="Select or type your school"
                                        onChange={(value) => setForm((prev) => ({ ...prev, school_name: value }))}
                                        onSchoolSelect={(school) =>
                                            setForm((prev) => ({
                                                ...prev,
                                                school_name: school.name,
                                                school_type: school.type === 'public' ? 'Public' : 'Private',
                                            }))
                                        }
                                    />
                                    {EDUCATION_FIELDS.map(f => (
                                        <Field key={f.name} {...f} form={form} onChange={handleChange} />
                                    ))}
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-wrap gap-3">
                            <button
                                onClick={handleSave}
                                disabled={saving}
                                className="px-6 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-bold hover:bg-[#143D73] disabled:opacity-60 transition-colors"
                            >
                                {saving ? 'Saving…' : 'Save Changes'}
                            </button>
                            <button
                                onClick={() => setEditing(false)}
                                className="px-6 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-600 text-sm font-semibold hover:bg-slate-50 transition-colors"
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                ) : (
                    /* ── READ-ONLY VIEW ── */
                    <div className="space-y-5">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
                            <SectionCard title="Personal Information">
                                <InfoRow label="Full Name" value={fullName} />
                                <InfoRow label="Birthday" value={formatDate(profile?.birthday)} />
                                <InfoRow label="Age" value={profile?.age} />
                                <InfoRow label="Civil Status" value={profile?.civil_status} />
                                <InfoRow label="Contact No." value={profile?.contact_no} />
                                <InfoRow label="Place of Birth" value={profile?.place_of_birth} />
                                <InfoRow label="Height" value={profile?.height ? `${trimDecimal(profile.height)} cm` : null} />
                                <InfoRow label="Weight" value={profile?.weight ? `${trimDecimal(profile.weight)} kg` : null} />
                                <InfoRow label="Email" value={profile?.email_address} />
                                <InfoRow label="Special Skills" value={profile?.special_skills} />
                            </SectionCard>

                            <div className="space-y-5">
                                <SectionCard title="Address">
                                    <InfoRow label="House No." value={profile?.house_no} />
                                    <InfoRow label="Street / Sitio" value={profile?.street_sitio} />
                                    <InfoRow label="Barangay" value={profile?.barangay} />
                                    <InfoRow label="Municipality" value={profile?.municipality} />
                                    <InfoRow label="Province" value={profile?.province} />
                                </SectionCard>

                                <SectionCard title="Educational Background">
                                    <InfoRow label="School Name" value={education?.school_name} />
                                    <InfoRow label="Year Level" value={education?.year_level} />
                                    <InfoRow label="School Type" value={education?.school_type} />
                                    <InfoRow label="Course / Major" value={education?.course_major} />
                                    <InfoRow label="Academic Standing" value={education?.academic_standing} />
                                </SectionCard>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </StudentLayout>
    );
}
