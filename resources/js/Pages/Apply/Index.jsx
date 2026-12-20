import { useState } from 'react';
import { Link, useForm, router } from '@inertiajs/react';
import StudentLayout from '@/Layouts/StudentLayout';
import SchoolSelect from '@/Components/SchoolSelect';
import { DOCUMENTS } from '@/constants/scholarship';
import {
    MUNICIPALITY_NAMES,
    PROVINCE,
    barangaysOf,
    composeAddress,
    splitAddress,
    withSavedOption,
} from '@/lib/address';

const STEPS = [
    { number: 1, label: 'Personal Information' },
    { number: 2, label: 'Educational Background' },
    { number: 3, label: 'Family & Financial Background' },
    { number: 4, label: 'Documentary Requirements' },
    { number: 5, label: "Applicant's Declaration" },
    { number: 6, label: 'Review & Submit Application' },
];

const TOTAL_STEPS = STEPS.length;

const SERVICE_LABELS = {
    school_cleanup: 'School/Community Clean-up',
    coastal_cleanup: 'Coastal Clean-up',
    tree_planting: 'Tree Planting',
};

// The portal serves college applicants only.
const COLLEGE_YEAR_LEVELS = ['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year'];

// Keep typed values inside what the printed NEAP form can accept.
const cleanName = (value) => String(value ?? '').replace(/[^A-Za-zÑñ.' -]/g, '').replace(/\s{2,}/g, ' ').slice(0, 60);
const cleanText = (value, max = 120) => String(value ?? '').replace(/[^A-Za-zÑñ0-9.,&'()#\-/ ]/g, '').slice(0, max);
const cleanDigits = (value, max = 11) => String(value ?? '').replace(/[^0-9]/g, '').slice(0, max);
const cleanDecimal = (value, max = 6) => String(value ?? '').replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1').slice(0, max);

const INPUT_CLASS =
    'w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-700 bg-white focus:outline-none focus:border-[#0E254B] focus:ring-2 focus:ring-[#0E254B]/15 transition';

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

function StepHeading({ number, title, children }) {
    return (
        <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Step {number} of {TOTAL_STEPS}</p>
            <h2 className="mt-0.5 text-[17px] font-extrabold leading-snug text-[#0E254B] sm:text-lg">{title}</h2>
            {children && <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500 sm:text-sm">{children}</p>}
        </div>
    );
}

function StepFooter({ children }) {
    return (
        <div className="flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:border-t-0 sm:pt-2">
            {children}
        </div>
    );
}

function Sidebar({ step, completed }) {
    return (
        <div className="hidden lg:flex flex-col w-64 shrink-0 bg-white rounded-2xl shadow-sm border border-slate-200/70 p-5 self-start sticky top-28">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400 mb-4">Application Steps</p>
            <ul className="space-y-2">
                {STEPS.map((s) => {
                    const done = completed.includes(s.number);
                    const active = step === s.number;
                    return (
                        <li key={s.number} className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                            active ? 'bg-[#0E254B] text-white' : done ? 'text-slate-600' : 'text-slate-400'
                        }`}>
                            <span className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-xs font-bold border-2 ${
                                active ? 'border-white text-white' : done ? 'border-green-500 bg-green-500 text-white' : 'border-slate-300 text-slate-400'
                            }`}>
                                {done && !active ? (
                                    <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                    </svg>
                                ) : s.number}
                            </span>
                            {s.label}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

// ── STEP 1: Personal Information ──────────────────────────────────────────────
function Step1({ profile }) {
    const { data, setData, post, processing, errors } = useForm({
        last_name: profile?.last_name ?? '',
        given_name: profile?.given_name ?? '',
        middle_name: profile?.middle_name ?? '',
        house_no: profile?.house_no ?? '',
        street_sitio: profile?.street_sitio ?? '',
        barangay: profile?.barangay ?? '',
        municipality: profile?.municipality ?? 'Naujan',
        province: profile?.province ?? 'Oriental Mindoro',
        birthday: profile?.birthday ?? '',
        age: profile?.age ?? '',
        civil_status: profile?.civil_status ?? 'single',
        contact_no: profile?.contact_no ?? '',
        place_of_birth: profile?.place_of_birth ?? '',
        height: profile?.height ?? '',
        weight: profile?.weight ?? '',
        email_address: profile?.email_address ?? '',
        special_skills: profile?.special_skills ?? '',
        photo: profile?.photo ?? '',
    });

    const [photoPreview, setPhotoPreview] = useState(profile?.photo ? `/storage/${profile.photo}` : null);

    function handlePhoto(e) {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => setPhotoPreview(ev.target.result);
        reader.readAsDataURL(file);
        setData('photo', file);
    }

    function submit(e) {
        e.preventDefault();
        post(route('apply.profile'));
    }

    function field(label, key, type = 'text', placeholder = '', sanitize = null, extra = {}) {
        return (
            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{label}</label>
                <input
                    type={type}
                    value={data[key]}
                    onChange={(e) => setData(key, sanitize ? sanitize(e.target.value) : e.target.value)}
                    placeholder={placeholder}
                    {...extra}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-700 bg-white focus:outline-none focus:border-[#0E254B] focus:ring-2 focus:ring-[#0E254B]/15 transition"
                />
                {errors[key] && <p className="text-red-500 text-xs mt-1">{errors[key]}</p>}
            </div>
        );
    }

    function selectField(label, key, options, placeholder = 'Select…', disabled = false, onChange = null) {
        return (
            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{label}</label>
                <select
                    value={data[key] ?? ''}
                    onChange={(e) => (onChange ? onChange(e.target.value) : setData(key, e.target.value))}
                    disabled={disabled}
                    className={`w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:border-[#0E254B] focus:ring-2 focus:ring-[#0E254B]/15 transition ${
                        disabled ? 'bg-slate-50 text-slate-400' : 'text-slate-700'
                    }`}
                >
                    <option value="">{placeholder}</option>
                    {options.map((option) => (
                        <option key={option} value={option}>{option}</option>
                    ))}
                </select>
                {errors[key] && <p className="text-red-500 text-xs mt-1">{errors[key]}</p>}
            </div>
        );
    }

    return (
        <form onSubmit={submit} className="space-y-4 sm:space-y-6">
            <StepHeading number={1} title="Personal Information" />

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:gap-4">
                {field('Last Name *', 'last_name', 'text', '', cleanName, { maxLength: 60 })}
                {field('Given Name *', 'given_name', 'text', '', cleanName, { maxLength: 60 })}
                {field('Middle Name', 'middle_name', 'text', '', cleanName, { maxLength: 60 })}
            </div>

            <div>
                <p className="text-xs font-semibold text-slate-600 mb-2">Home Address</p>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
                    {field('House No.', 'house_no', 'text', '', (v) => cleanText(v, 30), { maxLength: 30 })}
                    {field('Street / Sitio', 'street_sitio', 'text', '', (v) => cleanText(v, 80), { maxLength: 80 })}
                    {selectField('Barangay *', 'barangay', withSavedOption(barangaysOf(data.municipality), data.barangay), data.municipality ? 'Select barangay' : 'Select municipality first', !data.municipality)}
                    {selectField('Municipality *', 'municipality', withSavedOption(MUNICIPALITY_NAMES, data.municipality), 'Select municipality', false, (value) => setData({ ...data, municipality: value, barangay: '' }))}
                    {selectField('Province *', 'province', withSavedOption([PROVINCE], data.province), 'Select province')}
                </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:gap-4">
                {field('Birthday *', 'birthday', 'date', '', null, { min: '1900-01-01', max: new Date().toISOString().slice(0, 10) })}
                {field('Age *', 'age', 'number', '', (v) => cleanDigits(v, 3), { maxLength: 3 })}
                <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Civil Status *</label>
                    <select
                        value={data.civil_status}
                        onChange={(e) => setData('civil_status', e.target.value)}
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-700 bg-white focus:outline-none focus:border-[#0E254B] focus:ring-2 focus:ring-[#0E254B]/15 transition"
                    >
                        {['single', 'married', 'widowed', 'others'].map((s) => (
                            <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
                        ))}
                    </select>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:gap-4">
                {field('Contact No. *', 'contact_no', 'tel', '', (v) => cleanDigits(v, 11), { maxLength: 11 })}
                {field('Place of Birth', 'place_of_birth', 'text', '', (v) => cleanText(v, 80), { maxLength: 80 })}
                {field('Email Address', 'email_address', 'email', '', (v) => String(v).trim(), { maxLength: 120 })}
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
                {field('Height (cm)', 'height', 'number', '', (v) => cleanDecimal(v, 5), { maxLength: 5, min: 100, max: 250 })}
                {field('Weight (kg)', 'weight', 'number', '', (v) => cleanDecimal(v, 5), { maxLength: 5, min: 25, max: 250 })}
            </div>

            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Special Skills</label>
                <textarea
                    value={data.special_skills}
                    maxLength={160}
                    onChange={(e) => setData('special_skills', cleanText(e.target.value, 160))}
                    rows={2}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-700 bg-white focus:outline-none focus:border-[#0E254B] focus:ring-2 focus:ring-[#0E254B]/15 transition"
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

            <div className="border-t border-slate-100 pt-4 sm:border-t-0 sm:pt-2">
                <div className="flex sm:justify-end">
                    <button
                        type="submit"
                        disabled={processing}
                        className="inline-flex w-full items-center justify-center rounded-xl bg-[#0E254B] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#143D73] disabled:opacity-60 sm:w-auto sm:py-2.5"
                    >
                        {processing ? 'Saving…' : 'Next →'}
                    </button>
                </div>
            </div>
        </form>
    );
}

// ── STEP 2: Educational Background ───────────────────────────────────────────
function Step2({ education, onBack }) {
    const { data, setData, post, processing, errors } = useForm({
        school_name: education?.school_name ?? '',
        year_level: education?.year_level ?? '',
        school_type: education?.school_type ?? 'Public',
        course_major: education?.course_major ?? '',
        academic_standing: education?.academic_standing ?? '',
    });

    function submit(e) {
        e.preventDefault();
        post(route('apply.education'));
    }

    function field(label, key, sanitize = null, maxLength) {
        return (
            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{label}</label>
                <input
                    type="text"
                    value={data[key]}
                    maxLength={maxLength}
                    onChange={(e) => setData(key, sanitize ? sanitize(e.target.value) : e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-700 bg-white focus:outline-none focus:border-[#0E254B] focus:ring-2 focus:ring-[#0E254B]/15 transition"
                />
                {errors[key] && <p className="text-red-500 text-xs mt-1">{errors[key]}</p>}
            </div>
        );
    }

    function yearSelect() {
        return (
            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Year Level *</label>
                <select
                    value={data.year_level ?? ''}
                    onChange={(e) => setData('year_level', e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-700 bg-white focus:outline-none focus:border-[#0E254B] focus:ring-2 focus:ring-[#0E254B]/15 transition"
                >
                    <option value="">Select year level</option>
                    {COLLEGE_YEAR_LEVELS.map((option) => (
                        <option key={option} value={option}>{option}</option>
                    ))}
                </select>
                {errors.year_level && <p className="text-red-500 text-xs mt-1">{errors.year_level}</p>}
            </div>
        );
    }

    return (
        <form onSubmit={submit} className="space-y-4 sm:space-y-5">
            <StepHeading number={2} title="Educational Background" />

            <SchoolSelect
                label="School Name"
                required
                value={data.school_name}
                maxLength={120}
                inputClassName={INPUT_CLASS}
                placeholder="Select or type your school"
                onChange={(v) => setData('school_name', cleanText(v, 120))}
                onSchoolSelect={(school) =>
                    setData((prev) => ({
                        ...prev,
                        school_name: school.name,
                        school_type: school.type === 'public' ? 'Public' : 'Private',
                    }))
                }
                error={errors.school_name}
            />
            {yearSelect()}

            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-2">School Type *</label>
                <div className="flex gap-6">
                    {['Public', 'Private'].map((t) => (
                        <label key={t} className="flex items-center gap-2 text-sm cursor-pointer">
                            <input
                                type="radio"
                                value={t}
                                checked={data.school_type === t}
                                onChange={() => setData('school_type', t)}
                                className="accent-[#0E254B]"
                            />
                            {t}
                        </label>
                    ))}
                </div>
            </div>

            {field('Course / Major', 'course_major', (v) => cleanText(v, 80), 80)}
            {field('Academic Standing', 'academic_standing', (v) => cleanText(v, 60), 60)}

            <StepFooter>
                <button type="button" onClick={() => onBack(1)} className="inline-flex w-full items-center justify-center rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:w-auto sm:py-2.5">
                    ← Back
                </button>
                <button type="submit" disabled={processing} className="inline-flex w-full items-center justify-center rounded-xl bg-[#0E254B] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#143D73] disabled:opacity-60 sm:w-auto sm:py-2.5">
                    {processing ? 'Saving…' : 'Next →'}
                </button>
            </StepFooter>
        </form>
    );
}

// ── STEP 4: Family Background ─────────────────────────────────────────────────
function Step4({ family, guardian, onBack }) {
    const defaultSiblings = [
        { name: '', age: '', grade_school: '' },
        { name: '', age: '', grade_school: '' },
        { name: '', age: '', grade_school: '' },
        { name: '', age: '', grade_school: '' },
    ];

    const { data, setData, post, processing, errors } = useForm({
        father_name: family?.father_name ?? '',
        father_occupation: family?.father_occupation ?? '',
        mother_name: family?.mother_name ?? '',
        mother_occupation: family?.mother_occupation ?? '',
        contact_numbers: family?.contact_numbers ?? '',
        address: family?.address ?? '',
        household_annual_income: family?.household_annual_income ?? '',
        siblings: family?.siblings ?? defaultSiblings,
        guardian_name: guardian?.name ?? '',
        guardian_relationship: guardian?.relationship ?? '',
        guardian_occupation: guardian?.occupation ?? '',
        guardian_signature: guardian?.signature ?? '',
        guardian_contact_no: guardian?.contact_no ?? '',
        guardian_address: guardian?.address ?? '',
    });

    function setSibling(index, key, value) {
        const updated = data.siblings.map((s, i) => (i === index ? { ...s, [key]: value } : s));
        setData('siblings', updated);
    }

    // Guardian/family addresses stay one printed line, but the place parts
    // come from the PSGC dropdowns; the composed string is what gets saved.
    const guardianAddress = splitAddress(data.guardian_address);
    const familyAddress = splitAddress(data.address);
    const setGuardianAddress = (patch) => setData('guardian_address', composeAddress({ ...splitAddress(data.guardian_address), ...patch }));
    const setFamilyAddress = (patch) => setData('address', composeAddress({ ...splitAddress(data.address), ...patch }));

    function addressEditor(label, address, update) {
        const input = 'w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-700 bg-white focus:outline-none focus:border-[#0E254B] focus:ring-2 focus:ring-[#0E254B]/15 transition';
        return (
            <div>
                <p className="text-xs font-semibold text-slate-600 mb-2">{label}</p>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:gap-4">
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">House No. / Street / Sitio</label>
                        <input type="text" value={address.street} maxLength={80} onChange={(e) => update({ street: cleanText(e.target.value, 80) })} className={input} />
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">Barangay</label>
                        <select
                            value={address.barangay}
                            onChange={(e) => update({ barangay: e.target.value })}
                            disabled={!address.municipality}
                            className={`${input} ${address.municipality ? '' : 'bg-slate-50 text-slate-400'}`}
                        >
                            <option value="">{address.municipality ? 'Select barangay' : 'Select municipality first'}</option>
                            {withSavedOption(barangaysOf(address.municipality), address.barangay).map((name) => (
                                <option key={name} value={name}>{name}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-slate-600 mb-1">Municipality</label>
                        <select
                            value={address.municipality}
                            onChange={(e) => update({ municipality: e.target.value, barangay: '' })}
                            className={input}
                        >
                            <option value="">Select municipality</option>
                            {withSavedOption(MUNICIPALITY_NAMES, address.municipality).map((name) => (
                                <option key={name} value={name}>{name}</option>
                            ))}
                        </select>
                    </div>
                </div>
            </div>
        );
    }

    function submit(e) {
        e.preventDefault();
        post(route('apply.family'));
    }

    function field(label, key, sanitize = null, maxLength) {
        return (
            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{label}</label>
                <input
                    type="text"
                    value={data[key]}
                    maxLength={maxLength}
                    onChange={(e) => setData(key, sanitize ? sanitize(e.target.value) : e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-700 bg-white focus:outline-none focus:border-[#0E254B] focus:ring-2 focus:ring-[#0E254B]/15 transition"
                />
                {errors[key] && <p className="text-red-500 text-xs mt-1">{errors[key]}</p>}
            </div>
        );
    }

    return (
        <form onSubmit={submit} className="space-y-4 sm:space-y-5">
            <StepHeading number={3} title="Family & Financial Background" />

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
                {field("Father's Name", 'father_name', cleanName, 60)}
                {field("Father's Occupation", 'father_occupation', (v) => cleanText(v, 60), 60)}
                {field("Mother's Name", 'mother_name', cleanName, 60)}
                {field("Mother's Occupation", 'mother_occupation', (v) => cleanText(v, 60), 60)}
            </div>

            <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 sm:p-4">
                <div>
                    <h3 className="text-sm font-bold text-[#0E254B]">Parent's / Guardian's Information</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                        This is the guardian box printed on the official NEAP application form.
                    </p>
                </div>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
                    {field('Name', 'guardian_name', cleanName, 60)}
                    {field('Relationship', 'guardian_relationship', cleanName, 40)}
                    {field('Occupation', 'guardian_occupation', (v) => cleanText(v, 60), 60)}
                    {field('Signature (printed name)', 'guardian_signature', cleanName, 60)}
                    {field('Contact No.', 'guardian_contact_no', (v) => cleanDigits(v, 11), 11)}
                </div>
                {addressEditor("Guardian's Address", guardianAddress, setGuardianAddress)}
            </div>

            {field('Contact Numbers', 'contact_numbers', (v) => String(v).replace(/[^0-9, ]/g, '').slice(0, 40), 40)}
            {addressEditor('Family Address', familyAddress, setFamilyAddress)}

            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Household Annual Income</label>
                <input
                    type="number"
                    min="0"
                    max="99999999"
                    value={data.household_annual_income}
                    onChange={(e) => setData('household_annual_income', cleanDigits(e.target.value, 8))}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-700 bg-white focus:outline-none focus:border-[#0E254B] focus:ring-2 focus:ring-[#0E254B]/15 transition"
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
                            {data.siblings.map((s, i) => (
                                <tr key={i} className="border-b border-slate-100">
                                    <td className="px-3 py-2 text-slate-400" data-label="#">{i + 1}</td>
                                    <td className="px-3 py-2" data-label="Name">
                                        <input
                                            type="text"
                                            value={s.name ?? ''}
                                            maxLength={60}
                                            onChange={(e) => setSibling(i, 'name', cleanName(e.target.value))}
                                            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-base focus:outline-none focus:ring-1 focus:ring-[#0E254B] sm:text-sm"
                                        />
                                    </td>
                                    <td className="px-3 py-2" data-label="Age">
                                        <input
                                            type="number"
                                            value={s.age ?? ''}
                                            min="0"
                                            max="99"
                                            onChange={(e) => setSibling(i, 'age', cleanDigits(e.target.value, 2))}
                                            className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-base focus:outline-none focus:ring-1 focus:ring-[#0E254B] sm:text-sm"
                                        />
                                    </td>
                                    <td className="px-3 py-2" data-label="Grade & School">
                                        <input
                                            type="text"
                                            value={s.grade_school ?? ''}
                                            maxLength={80}
                                            onChange={(e) => setSibling(i, 'grade_school', cleanText(e.target.value, 80))}
                                            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-base focus:outline-none focus:ring-1 focus:ring-[#0E254B] sm:text-sm"
                                        />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            <StepFooter>
                <button type="button" onClick={() => onBack(2)} className="inline-flex w-full items-center justify-center rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:w-auto sm:py-2.5">
                    ← Back
                </button>
                <button type="submit" disabled={processing} className="inline-flex w-full items-center justify-center rounded-xl bg-[#0E254B] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#143D73] disabled:opacity-60 sm:w-auto sm:py-2.5">
                    {processing ? 'Saving…' : 'Next →'}
                </button>
            </StepFooter>
        </form>
    );
}

// ── STEP 4: Documentary Requirements (camera + face-to-face) ─────────────────
const CAMERA_DOCUMENT_KEYS = ['birth_certificate', 'residency_cert', 'enrollment_cert', 'good_moral', 'parent_id'];
const PHYSICAL_DOCUMENT_KEYS = ['application_form', 'affidavit', 'photo'];

function Step5({ application, onBack }) {
    const onFileTypes = (application?.documents ?? [])
        .filter((doc) => doc.received_at || doc.file_path)
        .map((doc) => doc.document_type);

    const cameraDocs = DOCUMENTS.filter((doc) => CAMERA_DOCUMENT_KEYS.includes(doc.key));
    const physicalDocs = DOCUMENTS.filter((doc) => PHYSICAL_DOCUMENT_KEYS.includes(doc.key));

    function submit(e) {
        e.preventDefault();
        router.post(route('apply.documents'));
    }

    function DocumentRow({ doc, index, isCamera }) {
        const isOnFile = onFileTypes.includes(doc.key);
        return (
            <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3">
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
                    <div className="min-w-0 flex-1 text-[13px] font-medium leading-snug text-slate-700 sm:text-sm">{doc.label}</div>
                    <span className={`shrink-0 inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${
                        isOnFile
                            ? 'bg-green-100 text-green-700'
                            : isCamera
                                ? 'bg-blue-100 text-blue-700'
                                : 'bg-amber-100 text-amber-700'
                    }`}>
                        {isOnFile ? (isCamera ? 'Captured' : 'On file at NEAP') : isCamera ? 'Capture online' : 'Submit in person'}
                    </span>
                </div>
            </div>
        );
    }

    return (
        <form onSubmit={submit} className="space-y-4 sm:space-y-5">
            <StepHeading number={4} title="Documentary Requirements">
                Five requirements are captured with your camera in <strong>My Requirements</strong> after you submit this form.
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
                    <p className="text-sm font-bold text-blue-900">Camera capture for supporting documents</p>
                    <p className="text-xs text-blue-800/80 mt-1 leading-relaxed">
                        After submitting, open <strong>My Requirements</strong> and capture each document with your device camera.
                        Gallery and file uploads are not accepted. Applications are reviewed once all documents are captured and verified.
                    </p>
                    <Link
                        href={route('student.requirements')}
                        className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 hover:text-blue-900"
                    >
                        Open My Requirements
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                        </svg>
                    </Link>
                </div>
            </div>

            {/* Step 3 (family/guardian) completes the printed form — offer printing here. */}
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
                    href={route('apply.print')}
                    className="inline-flex items-center justify-center gap-1.5 shrink-0 px-4 py-2 rounded-xl bg-[#0E254B] text-white text-xs font-bold hover:bg-[#143D73] transition-colors"
                >
                    Print NEAP Form
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                    </svg>
                </Link>
            </div>

            <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400 pt-1">Captured with the camera</p>
                {cameraDocs.map((doc, index) => (
                    <DocumentRow key={doc.key} doc={doc} index={index} isCamera />
                ))}

                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400 pt-3">Submitted in person at the NEAP Office</p>
                {physicalDocs.map((doc, index) => (
                    <DocumentRow key={doc.key} doc={doc} index={index} isCamera={false} />
                ))}
            </div>
            <p className="text-xs text-slate-400">
                Bring the printed form, affidavit and your passport-size ID picture to the NEAP Office, Municipal Hall, Santiago, Naujan
                (Monday – Friday, 8:00 AM – 5:00 PM). Staff record them once received, and your Requirements page updates automatically.
            </p>

            <StepFooter>
                <button type="button" onClick={() => onBack(3)} className="inline-flex w-full items-center justify-center rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:w-auto sm:py-2.5">
                    ← Back
                </button>
                <button type="submit" className="inline-flex w-full items-center justify-center rounded-xl bg-[#0E254B] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#143D73] sm:w-auto sm:py-2.5">
                    Next →
                </button>
            </StepFooter>
        </form>
    );
}

// ── STEP 5: Applicant's Declaration ──────────────────────────────────────────
function Step6({ application, profile, onBack }) {
    const suggestedName = profile
        ? [profile.given_name, profile.middle_name, profile.last_name].filter(Boolean).join(' ')
        : '';

    const { data, setData, post, processing, errors } = useForm({
        declaration_name: application?.declaration_name ?? suggestedName,
        declaration_accepted: application?.declaration_accepted ?? false,
        service_obligation_willing: Boolean(application?.service_obligation_willing),
        service_obligation_choice: application?.service_obligation_choice ?? '',
    });

    const [serviceAgreed, setServiceAgreed] = useState(application?.declaration_accepted ?? false);
    const [privacyAgreed, setPrivacyAgreed] = useState(application?.declaration_accepted ?? false);
    const allAgreed = data.declaration_accepted && serviceAgreed && privacyAgreed;
    const serviceChoiceMissing = data.service_obligation_willing && !data.service_obligation_choice;

    function submit(e) {
        e.preventDefault();
        if (!allAgreed || serviceChoiceMissing) return;
        post(route('apply.declaration'));
    }

    const clauses = [
        {
            checked: data.declaration_accepted,
            onChange: (value) => setData('declaration_accepted', value),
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
    ];

    return (
        <form onSubmit={submit} className="space-y-4 sm:space-y-5">
            <StepHeading number={5} title="Applicant's Declaration">
                Please read the declaration carefully. Your typed full name serves as your digital signature.
            </StepHeading>

            <div>
                <p className="text-xs font-semibold text-slate-600 mb-2">Are you willing to render service obligation? *</p>
                <div className="flex gap-6">
                    {[{ label: 'Yes', value: true }, { label: 'No', value: false }].map(({ label, value }) => (
                        <label key={label} className="flex items-center gap-2 text-sm cursor-pointer">
                            <input
                                type="radio"
                                checked={data.service_obligation_willing === value}
                                onChange={() => setData('service_obligation_willing', value)}
                                className="accent-[#0E254B]"
                            />
                            {label}
                        </label>
                    ))}
                </div>
            </div>

            {data.service_obligation_willing && (
                <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Select Service Obligation</label>
                    <select
                        value={data.service_obligation_choice}
                        onChange={(e) => setData('service_obligation_choice', e.target.value)}
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-700 bg-white focus:outline-none focus:border-[#0E254B] focus:ring-2 focus:ring-[#0E254B]/15 transition"
                    >
                        <option value="">— Select —</option>
                        {[
                            { value: 'school_cleanup', label: 'School/Community Clean-up' },
                            { value: 'coastal_cleanup', label: 'Coastal Clean-up' },
                            { value: 'tree_planting', label: 'Tree Planting' },
                        ].map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                    </select>
                    {errors.service_obligation_choice && <p className="text-red-500 text-xs mt-1">{errors.service_obligation_choice}</p>}
                </div>
            )}

            <div className="space-y-3.5 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:space-y-4 sm:p-5">
                {clauses.map((clause, i) => (
                    <label key={i} className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-relaxed text-slate-700 sm:gap-3 sm:text-sm">
                        <input
                            type="checkbox"
                            checked={clause.checked}
                            onChange={(e) => clause.onChange(e.target.checked)}
                            className="mt-0.5 w-4 h-4 accent-[#0E254B] shrink-0"
                        />
                        <span>{clause.text}</span>
                    </label>
                ))}
            </div>

            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name (digital signature) *</label>
                <input
                    type="text"
                    value={data.declaration_name}
                    maxLength={60}
                    onChange={(e) => setData('declaration_name', cleanName(e.target.value))}
                    className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-700 bg-white focus:outline-none focus:border-[#0E254B] focus:ring-2 focus:ring-[#0E254B]/15 transition"
                    placeholder="Type your full name"
                />
                {errors.declaration_name && <p className="text-red-500 text-xs mt-1">{errors.declaration_name}</p>}
            </div>

            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Date</label>
                <input
                    type="text"
                    readOnly
                    value={new Date().toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })}
                    className="w-full border border-slate-200 bg-slate-50 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-slate-500"
                />
            </div>

            {errors.declaration_accepted && <p className="text-red-500 text-xs">{errors.declaration_accepted}</p>}
            {!allAgreed && (
                <p className="text-xs text-amber-600">Check all three statements above to continue.</p>
            )}
            {serviceChoiceMissing && (
                <p className="text-xs text-amber-600">Select a service obligation to continue.</p>
            )}

            <StepFooter>
                <button type="button" onClick={() => onBack(4)} className="inline-flex w-full items-center justify-center rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:w-auto sm:py-2.5">
                    ← Back
                </button>
                <button
                    type="submit"
                    disabled={processing || !allAgreed || serviceChoiceMissing}
                    className="inline-flex w-full items-center justify-center rounded-xl bg-[#0E254B] px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-[#143D73] disabled:opacity-50 sm:w-auto sm:py-2.5"
                >
                    {processing ? 'Saving…' : 'Next →'}
                </button>
            </StepFooter>
        </form>
    );
}

// ── STEP 6: Review Application / Submit ──────────────────────────────────────
function Step7({ application, profile, education, family, guardian, onBack }) {
    const { post, processing } = useForm({});

    function submit(e) {
        e.preventDefault();
        post(route('apply.submit'));
    }

    function Row({ label, value }) {
        return (
            <div className="flex flex-col gap-0.5 border-b border-slate-100 py-1.5 last:border-0 sm:flex-row sm:gap-2 sm:py-1">
                <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 sm:w-44 sm:shrink-0 sm:text-xs sm:font-normal sm:normal-case sm:tracking-normal sm:text-slate-500">{label}</span>
                <span className="min-w-0 break-words text-[13px] font-medium leading-snug text-slate-800 sm:text-sm">{value ?? '—'}</span>
            </div>
        );
    }

    function Section({ title, children }) {
        return (
            <div className="space-y-1 rounded-xl bg-slate-50 p-3.5 sm:p-4">
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#0E254B]">{title}</h3>
                {children}
            </div>
        );
    }

    return (
        <form onSubmit={submit} className="space-y-4 sm:space-y-5">
            <StepHeading number={6} title="Review & Submit Application">
                Please review all information before submitting.
            </StepHeading>

            <Section title="Personal Information">
                <Row label="Full Name" value={`${profile?.last_name ?? ''}, ${profile?.given_name ?? ''} ${profile?.middle_name ?? ''}`} />
                <Row label="Birthday" value={profile?.birthday} />
                <Row label="Age" value={profile?.age} />
                <Row label="Civil Status" value={profile?.civil_status} />
                <Row label="Contact No." value={profile?.contact_no} />
                <Row label="Email" value={profile?.email_address} />
                <Row label="Address" value={[profile?.house_no, profile?.street_sitio, profile?.barangay, profile?.municipality, profile?.province].filter(Boolean).join(', ')} />
                <Row label="Place of Birth" value={profile?.place_of_birth} />
                <Row label="Height / Weight" value={`${profile?.height ?? '—'} cm / ${profile?.weight ?? '—'} kg`} />
                <Row label="Special Skills" value={profile?.special_skills} />
            </Section>

            <Section title="Educational Background">
                <Row label="School Name" value={education?.school_name} />
                <Row label="Year Level" value={education?.year_level} />
                <Row label="School Type" value={education?.school_type} />
                <Row label="Course / Major" value={education?.course_major} />
                <Row label="Academic Standing" value={education?.academic_standing} />
            </Section>

            <Section title="Service Obligation">
                <Row label="Willing to Serve?" value={application?.service_obligation_willing ? 'Yes' : 'No'} />
                <Row label="Service Choice" value={SERVICE_LABELS[application?.service_obligation_choice] ?? application?.service_obligation_choice} />
            </Section>

            <Section title="Family Background">
                <Row label="Father's Name" value={family?.father_name} />
                <Row label="Father's Occupation" value={family?.father_occupation} />
                <Row label="Mother's Name" value={family?.mother_name} />
                <Row label="Mother's Occupation" value={family?.mother_occupation} />
                <Row label="Annual Income" value={family?.household_annual_income ? `₱${Number(family.household_annual_income).toLocaleString()}` : null} />
            </Section>

            <Section title="Parent's / Guardian's Information">
                <Row label="Name" value={guardian?.name} />
                <Row label="Relationship" value={guardian?.relationship} />
                <Row label="Occupation" value={guardian?.occupation} />
                <Row label="Signature" value={guardian?.signature} />
                <Row label="Contact No." value={guardian?.contact_no} />
                <Row label="Address" value={guardian?.address} />
            </Section>

            <Section title="Applicant's Declaration">
                <Row label="Signed by" value={application?.declaration_name} />
                <Row
                    label="Date Signed"
                    value={application?.declaration_signed_at
                        ? new Date(application.declaration_signed_at).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })
                        : null}
                />
                <Row label="Declaration Accepted" value={application?.declaration_accepted ? 'Yes' : 'No'} />
            </Section>

            <div className="flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:border-t-0 sm:pt-2">
                <button type="button" onClick={() => onBack(5)} className="inline-flex w-full items-center justify-center rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:w-auto sm:py-2.5">
                    ← Back
                </button>
                <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                    <Link
                        href={route('apply.print')}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:w-auto sm:py-2.5"
                    >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0 1 10.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0 .229 2.523a1.125 1.125 0 0 1-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0 0 21 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 0 0-1.913-.247M6.34 18H5.25A2.25 2.25 0 0 1 3 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 0 1 1.913-.247m10.5 0a48.536 48.536 0 0 0-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5Zm-3 0h.008v.008H15V10.5Z" />
                        </svg>
                        Print NEAP Form
                    </Link>
                    <button
                        type="submit"
                        disabled={processing}
                        className="inline-flex w-full items-center justify-center rounded-xl bg-[#C92A2A] px-7 py-3 text-sm font-bold text-white transition-colors hover:bg-[#AD2121] disabled:opacity-60 sm:w-auto sm:py-2.5"
                    >
                        {processing ? 'Submitting…' : 'Submit Application'}
                    </button>
                </div>
            </div>
        </form>
    );
}

// ── MAIN COMPONENT ────────────────────────────────────────────────────────────
export default function ApplyIndex({ application, profile, education, family, guardian, currentStep, auth }) {
    // step comes from server via URL ?step=N — no local useState needed for navigation
    const step = currentStep ?? 1;

    const completed = [];
    if (profile) completed.push(1);
    if (education) completed.push(2);
    if (family) {
        completed.push(3);
        completed.push(4);
    }
    if (application?.declaration_accepted) completed.push(5);
    if (['submitted', 'under_review', 'approved', 'rejected', 'incomplete'].includes(application?.status)) completed.push(6);

    // For Back button — navigate via Inertia without reloading
    function goBack(n) {
        router.get(route('apply.index'), { step: n }, { preserveScroll: false });
    }

    return (
        <StudentLayout
            title="Scholarship Application"
            subtitle="Complete all six stages of the NEAP Application Form. Progress is saved as you go."
            auth={auth}
        >
            <div className="w-full space-y-3 sm:space-y-5">

                {/* Progress summary */}
                <div className="rounded-2xl border border-slate-200/70 bg-white px-4 py-3.5 shadow-sm sm:px-6 sm:py-4">
                    <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400 sm:text-[11px] sm:tracking-[0.12em]">Application Progress</p>
                            <p className="truncate text-[13px] font-bold text-[#0E254B] sm:text-sm">{STEPS[step - 1]?.label}</p>
                        </div>
                        <span className="shrink-0 rounded-full bg-[#0E254B]/[0.06] px-2.5 py-1 text-[11px] font-bold text-[#0E254B] sm:px-3 sm:text-xs">
                            Step {step} of {TOTAL_STEPS}
                        </span>
                    </div>

                    <div className="mt-3">
                        <StepSegments current={step} completed={completed} />
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-3">
                        <span className="text-[11px] font-semibold text-slate-400 sm:text-xs">
                            {Math.round((completed.length / TOTAL_STEPS) * 100)}% complete
                        </span>
                        <Link
                            href={route('apply.print')}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#0E254B]/20 bg-[#0E254B]/[0.04] px-3 py-1.5 text-xs font-bold text-[#0E254B] transition-colors hover:bg-[#0E254B]/[0.08]"
                        >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0 1 10.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0 .229 2.523a1.125 1.125 0 0 1-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0 0 21 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 0 0-1.913-.247M6.34 18H5.25A2.25 2.25 0 0 1 3 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 0 1 1.913-.247m10.5 0a48.536 48.536 0 0 0-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5Zm-3 0h.008v.008H15V10.5Z" />
                            </svg>
                            Print NEAP Form
                        </Link>
                    </div>
                </div>

                <div className="flex items-start gap-8">
                    <Sidebar step={step} completed={completed} />
                    <div className="min-w-0 flex-1 rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm sm:p-8">
                        {step === 1 && <Step1 profile={profile} />}
                        {step === 2 && <Step2 education={education} onBack={goBack} />}
                        {step === 3 && <Step4 family={family} guardian={guardian} onBack={goBack} />}
                        {step === 4 && <Step5 application={application} onBack={goBack} />}
                        {step === 5 && <Step6 application={application} profile={profile} onBack={goBack} />}
                        {step === 6 && <Step7 application={application} profile={profile} education={education} family={family} guardian={guardian} onBack={goBack} />}
                    </div>
                </div>
            </div>
        </StudentLayout>
    );
}
