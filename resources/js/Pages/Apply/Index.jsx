import { Head, Link, useForm, router } from '@inertiajs/react';

const STEPS = [
    { number: 1, label: 'Personal Information' },
    { number: 2, label: 'Educational Background' },
    { number: 3, label: 'Family Background' },
    { number: 4, label: 'Essay & Service Obligation' },
    { number: 5, label: 'Document Upload' },
    { number: 6, label: 'Review & Submit' },
];

const DOC_TYPES = [
    'Accomplished Application Form (with passport photo)',
    'Affidavit of Undertaking',
    'Copy of PSA/LCR Birth Certificate',
    'Recent Certificate of Residency',
    "Parent's/Guardian's Government ID",
    'Certificate of Enrollment',
    'Certificate of Good Moral Character',
    'Copy of Recent Transcript of Records/Grades',
];

function ProgressBar({ step }) {
    const pct = Math.round((step / 6) * 100);
    return (
        <div className="w-full bg-slate-200 rounded-full h-2 mb-6">
            <div
                className="bg-[#C92A2A] h-2 rounded-full transition-all duration-500"
                style={{ width: `${pct}%` }}
            />
        </div>
    );
}

function Sidebar({ step, completed }) {
    return (
        <div className="hidden lg:flex flex-col w-64 shrink-0 bg-white rounded-2xl shadow p-6 self-start sticky top-24">
            <div className="flex items-center gap-3 mb-8">
                <img src="/images/logo.png" alt="E-NEAP" className="w-10 h-10 object-contain" />
                <div>
                    <div className="font-extrabold text-[#0E254B] text-sm">E-NEAP</div>
                    <div className="text-[11px] text-slate-500 leading-tight">Application Form</div>
                </div>
            </div>
            <ul className="space-y-2">
                {STEPS.map((s) => {
                    const done = completed.includes(s.number);
                    const active = step === s.number;
                    return (
                        <li key={s.number} className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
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
        municipality: profile?.municipality ?? '',
        province: profile?.province ?? '',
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

    function field(label, key, type = 'text', placeholder = '') {
        return (
            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{label}</label>
                <input
                    type={type}
                    value={data[key]}
                    onChange={(e) => setData(key, e.target.value)}
                    placeholder={placeholder}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]"
                />
                {errors[key] && <p className="text-red-500 text-xs mt-1">{errors[key]}</p>}
            </div>
        );
    }

    return (
        <form onSubmit={submit} className="space-y-6">
            <h2 className="text-lg font-bold text-[#0E254B]">Step 1 — Personal Information</h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {field('Last Name *', 'last_name')}
                {field('Given Name *', 'given_name')}
                {field('Middle Name', 'middle_name')}
            </div>

            <div>
                <p className="text-xs font-semibold text-slate-600 mb-2">Home Address</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {field('House No.', 'house_no')}
                    {field('Street / Sitio', 'street_sitio')}
                    {field('Barangay *', 'barangay')}
                    {field('Municipality *', 'municipality')}
                    {field('Province *', 'province')}
                </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {field('Birthday *', 'birthday', 'date')}
                {field('Age *', 'age', 'number')}
                <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Civil Status *</label>
                    <select
                        value={data.civil_status}
                        onChange={(e) => setData('civil_status', e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]"
                    >
                        {['single', 'married', 'widowed', 'others'].map((s) => (
                            <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
                        ))}
                    </select>
                </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {field('Contact No. *', 'contact_no', 'tel')}
                {field('Place of Birth', 'place_of_birth')}
                {field('Email Address', 'email_address', 'email')}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {field('Height (cm)', 'height', 'number')}
                {field('Weight (kg)', 'weight', 'number')}
            </div>

            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Special Skills</label>
                <textarea
                    value={data.special_skills}
                    onChange={(e) => setData('special_skills', e.target.value)}
                    rows={2}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]"
                />
            </div>

            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Passport Photo</label>
                <input type="file" accept="image/*" onChange={handlePhoto} className="text-sm" />
                {photoPreview && (
                    <img src={photoPreview} alt="Preview" className="mt-3 w-28 h-28 object-cover rounded-lg border border-slate-300" />
                )}
            </div>

            <div className="flex justify-end pt-2">
                <button
                    type="submit"
                    disabled={processing}
                    className="px-6 py-2.5 rounded-lg bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#143D73] disabled:opacity-60 transition-colors"
                >
                    {processing ? 'Saving…' : 'Next →'}
                </button>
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

    function field(label, key) {
        return (
            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{label}</label>
                <input
                    type="text"
                    value={data[key]}
                    onChange={(e) => setData(key, e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]"
                />
                {errors[key] && <p className="text-red-500 text-xs mt-1">{errors[key]}</p>}
            </div>
        );
    }

    return (
        <form onSubmit={submit} className="space-y-5">
            <h2 className="text-lg font-bold text-[#0E254B]">Step 2 — Educational Background</h2>

            {field('School Name *', 'school_name')}
            {field('Year Level *', 'year_level')}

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

            {field('Course / Major', 'course_major')}
            {field('Academic Standing', 'academic_standing')}

            <div className="flex justify-between pt-2">
                <button type="button" onClick={() => onBack(1)} className="px-5 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors">
                    ← Back
                </button>
                <button type="submit" disabled={processing} className="px-6 py-2.5 rounded-lg bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#143D73] disabled:opacity-60 transition-colors">
                    {processing ? 'Saving…' : 'Next →'}
                </button>
            </div>
        </form>
    );
}

// ── STEP 3: Family Background ─────────────────────────────────────────────────
function Step3({ family, onBack }) {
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
    });

    function setSibling(index, key, value) {
        const updated = data.siblings.map((s, i) => (i === index ? { ...s, [key]: value } : s));
        setData('siblings', updated);
    }

    function submit(e) {
        e.preventDefault();
        post(route('apply.family'));
    }

    function field(label, key) {
        return (
            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{label}</label>
                <input
                    type="text"
                    value={data[key]}
                    onChange={(e) => setData(key, e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]"
                />
                {errors[key] && <p className="text-red-500 text-xs mt-1">{errors[key]}</p>}
            </div>
        );
    }

    return (
        <form onSubmit={submit} className="space-y-5">
            <h2 className="text-lg font-bold text-[#0E254B]">Step 3 — Family Background</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {field("Father's Name", 'father_name')}
                {field("Father's Occupation", 'father_occupation')}
                {field("Mother's Name", 'mother_name')}
                {field("Mother's Occupation", 'mother_occupation')}
            </div>

            {field('Contact Numbers', 'contact_numbers')}
            {field('Address', 'address')}

            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Household Annual Income</label>
                <input
                    type="number"
                    value={data.household_annual_income}
                    onChange={(e) => setData('household_annual_income', e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]"
                />
            </div>

            <div>
                <p className="text-xs font-semibold text-slate-600 mb-2">Siblings (up to 4)</p>
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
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
                                    <td className="px-3 py-2 text-slate-400">{i + 1}</td>
                                    <td className="px-3 py-2">
                                        <input
                                            type="text"
                                            value={s.name}
                                            onChange={(e) => setSibling(i, 'name', e.target.value)}
                                            className="w-full border border-slate-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#0E254B]"
                                        />
                                    </td>
                                    <td className="px-3 py-2">
                                        <input
                                            type="number"
                                            value={s.age}
                                            onChange={(e) => setSibling(i, 'age', e.target.value)}
                                            className="w-20 border border-slate-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#0E254B]"
                                        />
                                    </td>
                                    <td className="px-3 py-2">
                                        <input
                                            type="text"
                                            value={s.grade_school}
                                            onChange={(e) => setSibling(i, 'grade_school', e.target.value)}
                                            className="w-full border border-slate-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#0E254B]"
                                        />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            <div className="flex justify-between pt-2">
                <button type="button" onClick={() => onBack(2)} className="px-5 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors">
                    ← Back
                </button>
                <button type="submit" disabled={processing} className="px-6 py-2.5 rounded-lg bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#143D73] disabled:opacity-60 transition-colors">
                    {processing ? 'Saving…' : 'Next →'}
                </button>
            </div>
        </form>
    );
}

// ── STEP 4: Essay & Service Obligation ───────────────────────────────────────
function Step4({ application, onBack, onNext }) {
    const { data, setData, post, processing, errors } = useForm({
        essay: application?.essay ?? '',
        service_obligation_willing: application?.service_obligation_willing ?? false,
        service_obligation_choice: application?.service_obligation_choice ?? '',
    });

    function submit(e) {
        e.preventDefault();
        post(route('apply.essay'), { onSuccess: () => onNext(5) });
    }

    return (
        <form onSubmit={submit} className="space-y-5">
            <h2 className="text-lg font-bold text-[#0E254B]">Step 4 — Essay &amp; Service Obligation</h2>

            <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Essay <span className="font-normal text-slate-400">(minimum 100 characters)</span>
                </label>
                <textarea
                    value={data.essay}
                    onChange={(e) => setData('essay', e.target.value)}
                    rows={6}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]"
                    placeholder="Write about your educational goals and why you need this assistance…"
                />
                <p className="text-xs text-slate-400 mt-1">{data.essay.length} characters</p>
                {errors.essay && <p className="text-red-500 text-xs">{errors.essay}</p>}
            </div>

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
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]"
                    >
                        <option value="">— Select —</option>
                        {['School/Community Clean-up', 'Coastal Clean-up', 'Tree Planting'].map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                        ))}
                    </select>
                    {errors.service_obligation_choice && <p className="text-red-500 text-xs mt-1">{errors.service_obligation_choice}</p>}
                </div>
            )}

            <div className="flex justify-between pt-2">
                <button type="button" onClick={() => onBack(3)} className="px-5 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors">
                    ← Back
                </button>
                <button type="submit" disabled={processing} className="px-6 py-2.5 rounded-lg bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#143D73] disabled:opacity-60 transition-colors">
                    {processing ? 'Saving…' : 'Next →'}
                </button>
            </div>
        </form>
    );
}

// ── STEP 5: Document Upload ───────────────────────────────────────────────────
function Step5({ application, onBack, onNext }) {
    const uploadedTypes = (application?.documents ?? []).map((d) => d.document_type);
    const [files, setFiles] = useState({});

    function handleFile(docType, file) {
        setFiles((prev) => ({ ...prev, [docType]: file }));
    }

    function submit(e) {
        e.preventDefault();
        const formData = new FormData();
        let idx = 0;
        for (const [docType, file] of Object.entries(files)) {
            formData.append(`documents[${idx}]`, file);
            formData.append(`document_types[${idx}]`, docType);
            idx++;
        }
        router.post(route('apply.documents'), formData, {
            forceFormData: true,
            onSuccess: () => onNext(6),
        });
    }

    return (
        <form onSubmit={submit} className="space-y-5">
            <h2 className="text-lg font-bold text-[#0E254B]">Step 5 — Document Upload</h2>
            <p className="text-sm text-slate-500">Upload all 8 required documents. Max 10 MB each.</p>

            <div className="space-y-3">
                {DOC_TYPES.map((docType) => {
                    const isUploaded = uploadedTypes.includes(docType);
                    return (
                        <div key={docType} className="flex flex-col sm:flex-row sm:items-center gap-2 p-3 bg-white border border-slate-200 rounded-xl">
                            <div className="flex-1 text-sm font-medium text-slate-700">{docType}</div>
                            <div className="flex items-center gap-3">
                                {isUploaded ? (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-green-100 text-green-700">
                                        <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
                                        Uploaded
                                    </span>
                                ) : files[docType] ? (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-700">
                                        Ready
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-500">
                                        Pending
                                    </span>
                                )}
                                {!isUploaded && (
                                    <input
                                        type="file"
                                        accept=".pdf,.jpg,.jpeg,.png"
                                        onChange={(e) => handleFile(docType, e.target.files[0])}
                                        className="text-xs"
                                    />
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>

            <div className="flex justify-between pt-2">
                <button type="button" onClick={() => onBack(4)} className="px-5 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors">
                    ← Back
                </button>
                <button type="submit" className="px-6 py-2.5 rounded-lg bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#143D73] transition-colors">
                    Next →
                </button>
            </div>
        </form>
    );
}

// ── STEP 6: Review & Submit ───────────────────────────────────────────────────
function Step6({ application, profile, education, family, onBack }) {
    const { post, processing } = useForm({});

    function submit(e) {
        e.preventDefault();
        post(route('apply.submit'));
    }

    function Row({ label, value }) {
        return (
            <div className="flex gap-2 py-1 border-b border-slate-100 last:border-0">
                <span className="text-xs text-slate-500 w-44 shrink-0">{label}</span>
                <span className="text-sm font-medium text-slate-800">{value ?? '—'}</span>
            </div>
        );
    }

    function Section({ title, children }) {
        return (
            <div className="bg-slate-50 rounded-xl p-4 space-y-1">
                <h3 className="text-xs font-bold text-[#0E254B] uppercase tracking-wide mb-2">{title}</h3>
                {children}
            </div>
        );
    }

    return (
        <form onSubmit={submit} className="space-y-5">
            <h2 className="text-lg font-bold text-[#0E254B]">Step 6 — Review &amp; Submit</h2>
            <p className="text-sm text-slate-500">Please review all information before submitting.</p>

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

            <Section title="Family Background">
                <Row label="Father's Name" value={family?.father_name} />
                <Row label="Father's Occupation" value={family?.father_occupation} />
                <Row label="Mother's Name" value={family?.mother_name} />
                <Row label="Mother's Occupation" value={family?.mother_occupation} />
                <Row label="Annual Income" value={family?.household_annual_income ? `₱${Number(family.household_annual_income).toLocaleString()}` : null} />
            </Section>

            <Section title="Essay & Service Obligation">
                <Row label="Willing to Serve?" value={application?.service_obligation_willing ? 'Yes' : 'No'} />
                <Row label="Service Choice" value={application?.service_obligation_choice} />
                <div className="pt-2">
                    <p className="text-xs text-slate-500 mb-1">Essay</p>
                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{application?.essay ?? '—'}</p>
                </div>
            </Section>

            <div className="flex justify-between pt-2">
                <button type="button" onClick={() => onBack(5)} className="px-5 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors">
                    ← Back
                </button>
                <button
                    type="submit"
                    disabled={processing}
                    className="px-7 py-2.5 rounded-lg bg-[#C92A2A] text-white text-sm font-bold hover:bg-[#AD2121] disabled:opacity-60 transition-colors"
                >
                    {processing ? 'Submitting…' : 'Submit Application'}
                </button>
            </div>
        </form>
    );
}

// ── MAIN COMPONENT ────────────────────────────────────────────────────────────
export default function ApplyIndex({ application, profile, education, family, currentStep, auth }) {
    // step comes from server via URL ?step=N — no local useState needed for navigation
    const step = currentStep ?? 1;

    const completed = [];
    if (profile) completed.push(1);
    if (education) completed.push(2);
    if (family) completed.push(3);
    if (application?.essay) completed.push(4);
    if (application?.documents?.length) completed.push(5);

    // For Back button — navigate via Inertia without reloading
    function goBack(n) {
        router.get(route('apply.index'), { step: n }, { preserveScroll: false });
    }

    return (
        <>
            <Head title="E-NEAP — Application Form" />
            <div className="min-h-screen bg-[#F4F6F9]" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>

                {/* ── TOP NAVIGATION ── */}
                <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-sm">
                    <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
                        {/* Left: logo + title */}
                        <div className="flex items-center gap-3">
                            <img src="/images/logo.png" alt="E-NEAP" className="w-7 h-7 object-contain" />
                            <div className="hidden sm:block">
                                <span className="font-extrabold text-[#0E254B] text-sm">E-NEAP</span>
                                <span className="text-slate-300 mx-2">|</span>
                                <span className="text-slate-500 text-sm">Application Form</span>
                            </div>
                        </div>

                        {/* Center: step indicator */}
                        <div className="flex items-center gap-1.5">
                            {[1,2,3,4,5,6].map(n => (
                                <div
                                    key={n}
                                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                                        n === step
                                            ? 'bg-[#0E254B] text-white'
                                            : completed.includes(n)
                                            ? 'bg-green-500 text-white'
                                            : 'bg-slate-100 text-slate-400'
                                    }`}
                                >
                                    {completed.includes(n) && n !== step ? (
                                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5"/>
                                        </svg>
                                    ) : n}
                                </div>
                            ))}
                            <span className="ml-2 text-xs text-slate-500 font-medium hidden sm:block">Step {step} of 6</span>
                        </div>

                        {/* Right: dashboard link + user */}
                        <div className="flex items-center gap-4">
                            <Link
                                href={route('dashboard')}
                                className="text-xs font-semibold text-slate-500 hover:text-[#0E254B] transition-colors hidden sm:block"
                            >
                                ← Dashboard
                            </Link>
                            <span className="text-xs text-slate-400 hidden md:block">
                                {auth?.user?.name}
                            </span>
                            <Link
                                href={route('logout')}
                                method="post"
                                as="button"
                                className="text-xs font-semibold text-slate-400 hover:text-red-600 transition-colors"
                            >
                                Sign Out
                            </Link>
                        </div>
                    </div>
                </header>

                <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
                    <ProgressBar step={step} />
                    <div className="flex gap-8 items-start">
                        <Sidebar step={step} completed={completed} />
                        <div className="flex-1 bg-white rounded-2xl shadow p-6 sm:p-8">
                            {step === 1 && <Step1 profile={profile} />}
                            {step === 2 && <Step2 education={education} onBack={goBack} />}
                            {step === 3 && <Step3 family={family} onBack={goBack} />}
                            {step === 4 && <Step4 application={application} onBack={goBack} />}
                            {step === 5 && <Step5 application={application} onBack={goBack} />}
                            {step === 6 && <Step6 application={application} profile={profile} education={education} family={family} onBack={goBack} />}
                        </div>
                    </div>
                </main>
            </div>
        </>
    );
}
