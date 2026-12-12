import { useState } from 'react';
import { router } from '@inertiajs/react';
import StudentLayout from '@/Layouts/StudentLayout';

function InfoRow({ label, value }) {
    return (
        <div className="py-2.5 border-b border-slate-100 last:border-0 flex flex-col sm:flex-row sm:items-center gap-1">
            <span className="text-xs text-slate-400 font-semibold uppercase tracking-wide sm:w-48 shrink-0">{label}</span>
            <span className="text-sm text-slate-700 font-medium">{value || <span className="text-slate-300 italic">Not provided</span>}</span>
        </div>
    );
}

export default function Profile({ profile, education, auth }) {
    const [editing, setEditing] = useState(false);
    const [form, setForm]       = useState({
        last_name:       profile?.last_name ?? '',
        given_name:      profile?.given_name ?? '',
        middle_name:     profile?.middle_name ?? '',
        birthday:        profile?.birthday ?? '',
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
        <StudentLayout title="My Profile" auth={auth}>
            <div className="max-w-3xl space-y-5">

                {/* Header card */}
                <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <div className="w-14 h-14 rounded-full bg-[#0E254B] flex items-center justify-center">
                            <span className="text-white text-xl font-bold">
                                {(auth?.user?.name ?? 'S').split(' ').map(w => w[0]).slice(0,2).join('').toUpperCase()}
                            </span>
                        </div>
                        <div>
                            <p className="font-extrabold text-[#0E254B] text-lg">{fullName}</p>
                            <p className="text-sm text-slate-400">{auth?.user?.email}</p>
                        </div>
                    </div>
                    {!editing && (
                        <button
                            onClick={() => setEditing(true)}
                            className="px-4 py-2 rounded-lg bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#1a3a6b] transition-colors"
                        >
                            Edit Profile
                        </button>
                    )}
                </div>

                {editing ? (
                    /* ── EDIT FORM ── */
                    <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 space-y-6">
                        <h3 className="font-bold text-[#0E254B] text-base">Personal Information</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {[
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
                            ].map(f => (
                                <div key={f.name}>
                                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">{f.label}</label>
                                    <input
                                        name={f.name}
                                        type={f.type ?? 'text'}
                                        value={form[f.name]}
                                        onChange={handleChange}
                                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                                    />
                                </div>
                            ))}
                            <div className="sm:col-span-2">
                                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">Special Skills</label>
                                <textarea
                                    name="special_skills"
                                    value={form.special_skills}
                                    onChange={handleChange}
                                    rows={2}
                                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                                />
                            </div>
                        </div>

                        <h3 className="font-bold text-[#0E254B] text-base">Address</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {[
                                { name: 'house_no', label: 'House No.' },
                                { name: 'street_sitio', label: 'Street / Sitio' },
                                { name: 'barangay', label: 'Barangay' },
                                { name: 'municipality', label: 'Municipality' },
                                { name: 'province', label: 'Province' },
                            ].map(f => (
                                <div key={f.name}>
                                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">{f.label}</label>
                                    <input
                                        name={f.name}
                                        value={form[f.name]}
                                        onChange={handleChange}
                                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                                    />
                                </div>
                            ))}
                        </div>

                        <h3 className="font-bold text-[#0E254B] text-base">Educational Background</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {[
                                { name: 'school_name', label: 'School Name' },
                                { name: 'year_level', label: 'Year Level' },
                                { name: 'school_type', label: 'School Type' },
                                { name: 'course_major', label: 'Course / Major' },
                                { name: 'academic_standing', label: 'Academic Standing' },
                            ].map(f => (
                                <div key={f.name}>
                                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">{f.label}</label>
                                    <input
                                        name={f.name}
                                        value={form[f.name]}
                                        onChange={handleChange}
                                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                                    />
                                </div>
                            ))}
                        </div>

                        <div className="flex gap-3 pt-2">
                            <button
                                onClick={handleSave}
                                disabled={saving}
                                className="px-5 py-2 rounded-lg bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#1a3a6b] disabled:opacity-60 transition-colors"
                            >
                                {saving ? 'Saving…' : 'Save Changes'}
                            </button>
                            <button
                                onClick={() => setEditing(false)}
                                className="px-5 py-2 rounded-lg bg-slate-100 text-slate-600 text-sm font-semibold hover:bg-slate-200 transition-colors"
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                ) : (
                    /* ── READ-ONLY VIEW ── */
                    <>
                        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
                            <h3 className="font-bold text-[#0E254B] text-sm uppercase tracking-wider mb-3">Personal Information</h3>
                            <InfoRow label="Full Name" value={fullName} />
                            <InfoRow label="Birthday" value={profile?.birthday} />
                            <InfoRow label="Age" value={profile?.age} />
                            <InfoRow label="Civil Status" value={profile?.civil_status} />
                            <InfoRow label="Contact No." value={profile?.contact_no} />
                            <InfoRow label="Place of Birth" value={profile?.place_of_birth} />
                            <InfoRow label="Height" value={profile?.height ? `${profile.height} cm` : null} />
                            <InfoRow label="Weight" value={profile?.weight ? `${profile.weight} kg` : null} />
                            <InfoRow label="Email" value={profile?.email_address} />
                            <InfoRow label="Special Skills" value={profile?.special_skills} />
                        </div>
                        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
                            <h3 className="font-bold text-[#0E254B] text-sm uppercase tracking-wider mb-3">Address</h3>
                            <InfoRow label="House No." value={profile?.house_no} />
                            <InfoRow label="Street / Sitio" value={profile?.street_sitio} />
                            <InfoRow label="Barangay" value={profile?.barangay} />
                            <InfoRow label="Municipality" value={profile?.municipality} />
                            <InfoRow label="Province" value={profile?.province} />
                        </div>
                        <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
                            <h3 className="font-bold text-[#0E254B] text-sm uppercase tracking-wider mb-3">Educational Background</h3>
                            <InfoRow label="School Name" value={education?.school_name} />
                            <InfoRow label="Year Level" value={education?.year_level} />
                            <InfoRow label="School Type" value={education?.school_type} />
                            <InfoRow label="Course / Major" value={education?.course_major} />
                            <InfoRow label="Academic Standing" value={education?.academic_standing} />
                        </div>
                    </>
                )}
            </div>
        </StudentLayout>
    );
}
