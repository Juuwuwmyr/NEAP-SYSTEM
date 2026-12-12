import { useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';

// ── Sidebar ───────────────────────────────────────────────────────────────────
function Sidebar() {
    const links = [
        { key: 'dashboard',    label: 'Dashboard',    href: route('staff.dashboard') },
        { key: 'applications', label: 'Applications', href: route('staff.applications') },
    ];
    return (
        <aside className="w-64 shrink-0 min-h-screen bg-[#0E254B] flex flex-col py-6 px-4 shadow-xl">
            <div className="flex items-center gap-3 mb-10 px-2">
                <img src="/images/logo.png" alt="E-NEAP" className="w-10 h-10 object-contain" />
                <div>
                    <div className="font-extrabold text-white text-[15px] leading-tight">E-NEAP</div>
                    <div className="text-[11px] text-blue-200/70">Staff Console</div>
                </div>
            </div>
            <nav className="flex-1 space-y-1">
                {links.map(({ key, label, href }) => (
                    <Link
                        key={key}
                        href={href}
                        className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-blue-200/80 hover:bg-white/10 hover:text-white transition-colors"
                    >
                        {key === 'dashboard' ? (
                            <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z" />
                            </svg>
                        ) : (
                            <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25ZM6.75 12h.008v.008H6.75V12Zm0 3h.008v.008H6.75V15Zm0 3h.008v.008H6.75V18Z" />
                            </svg>
                        )}
                        {label}
                    </Link>
                ))}
            </nav>
            <Link
                href={route('logout')}
                method="post"
                as="button"
                className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-blue-200/80 hover:bg-white/10 hover:text-white transition-colors w-full text-left mt-4"
            >
                <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9" />
                </svg>
                Logout
            </Link>
        </aside>
    );
}

function StatusBadge({ status }) {
    const cfg = {
        draft:        'bg-slate-100 text-slate-600',
        submitted:    'bg-blue-100 text-blue-700',
        under_review: 'bg-amber-100 text-amber-700',
        approved:     'bg-green-100 text-green-700',
        rejected:     'bg-red-100 text-red-700',
        incomplete:   'bg-orange-100 text-orange-700',
    };
    const labels = {
        draft: 'Draft', submitted: 'Submitted', under_review: 'Under Review',
        approved: 'Approved', rejected: 'Rejected', incomplete: 'Incomplete',
    };
    return (
        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${cfg[status] ?? 'bg-slate-100 text-slate-600'}`}>
            {labels[status] ?? status}
        </span>
    );
}

function InfoRow({ label, value }) {
    return (
        <div>
            <dt className="text-xs font-medium text-slate-500 uppercase tracking-wide">{label}</dt>
            <dd className="mt-0.5 text-sm text-slate-800 font-medium">{value || '—'}</dd>
        </div>
    );
}

function SectionCard({ title, children }) {
    return (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50">
                <h3 className="text-sm font-bold text-[#0E254B]">{title}</h3>
            </div>
            <div className="p-5">{children}</div>
        </div>
    );
}

// ── Document row with verify toggle ──────────────────────────────────────────
function DocumentRow({ doc }) {
    const [verified, setVerified] = useState(doc.is_verified ?? false);
    const [loading, setLoading]   = useState(false);

    function toggle() {
        setLoading(true);
        router.patch(
            route('staff.document.verify', doc.id),
            { is_verified: !verified },
            {
                preserveState: true,
                onSuccess: () => { setVerified(!verified); setLoading(false); },
                onError: () => setLoading(false),
            }
        );
    }

    const sizeKb = doc.file_size ? Math.round(doc.file_size / 1024) : null;

    return (
        <div className="flex items-start justify-between gap-4 py-3 border-b border-slate-100 last:border-0">
            <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-800 truncate">{doc.file_name ?? doc.document_type}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                    {doc.document_type}{sizeKb ? ` · ${sizeKb} KB` : ''}
                </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
                {doc.file_path && (
                    <a
                        href={`/storage/${doc.file_path}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-[#0E254B] hover:underline"
                    >
                        View
                    </a>
                )}
                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                        type="checkbox"
                        checked={verified}
                        onChange={toggle}
                        disabled={loading}
                        className="w-4 h-4 rounded accent-green-600 cursor-pointer"
                    />
                    {verified ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-700">Verified</span>
                    ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-500">Pending</span>
                    )}
                </label>
            </div>
        </div>
    );
}

// ── Status update form ────────────────────────────────────────────────────────
function StatusUpdateCard({ application }) {
    const { data, setData, patch, processing, errors } = useForm({
        status:  application.status ?? 'submitted',
        remarks: application.remarks ?? '',
    });

    function submit(e) {
        e.preventDefault();
        patch(route('staff.application.status', application.id));
    }

    return (
        <SectionCard title="Update Status">
            <form onSubmit={submit} className="space-y-4">
                <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Status</label>
                    <select
                        value={data.status}
                        onChange={e => setData('status', e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                    >
                        <option value="submitted">Submitted</option>
                        <option value="under_review">Under Review</option>
                        <option value="approved">Approved</option>
                        <option value="rejected">Rejected</option>
                        <option value="incomplete">Incomplete</option>
                    </select>
                    {errors.status && <p className="mt-1 text-xs text-red-600">{errors.status}</p>}
                </div>
                <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Remarks (optional)</label>
                    <textarea
                        value={data.remarks}
                        onChange={e => setData('remarks', e.target.value)}
                        rows={4}
                        placeholder="Enter remarks or notes…"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B] resize-none"
                    />
                </div>
                <button
                    type="submit"
                    disabled={processing}
                    className="w-full py-2.5 rounded-lg bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#1a3a6b] transition-colors disabled:opacity-60"
                >
                    {processing ? 'Updating…' : 'Update Status'}
                </button>
            </form>
        </SectionCard>
    );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function ApplicationDetail({ application, profile, education, family, documents = [], auth }) {
    const name = profile
        ? `${profile.last_name}, ${profile.given_name}${profile.middle_name ? ' ' + profile.middle_name : ''}`
        : (application.user?.name ?? '—');
    const barangay  = profile?.barangay ?? '—';
    const submitted = application.submitted_at
        ? new Date(application.submitted_at).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })
        : '—';

    return (
        <>
            <Head title={`Application ${application.reference_no} – E-NEAP`} />
            <div className="flex min-h-screen bg-[#F4F6F9]" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>
                <Sidebar />

                <main className="flex-1 flex flex-col overflow-hidden">
                    {/* Header */}
                    <header className="bg-white border-b border-slate-200 px-8 py-4 flex items-center gap-4">
                        <Link
                            href={route('staff.applications')}
                            className="flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-[#0E254B] transition-colors"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" />
                            </svg>
                            Back to Applications
                        </Link>
                        <span className="text-slate-300">|</span>
                        <h1 className="text-[18px] font-extrabold text-[#0E254B]">Application Detail</h1>
                    </header>

                    <div className="flex-1 overflow-y-auto p-8 space-y-6">
                        {/* Summary card */}
                        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-wrap items-center justify-between gap-4">
                            <div>
                                <h2 className="text-lg font-extrabold text-[#0E254B]">{name}</h2>
                                <p className="text-xs text-slate-500 mt-1 font-mono">{application.reference_no}</p>
                                <p className="text-sm text-slate-600 mt-0.5">Barangay {barangay}</p>
                            </div>
                            <div className="flex flex-col items-end gap-2">
                                <StatusBadge status={application.status} />
                                <span className="text-xs text-slate-400">Submitted: {submitted}</span>
                            </div>
                        </div>

                        {/* Two-column layout */}
                        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                            {/* LEFT — applicant data */}
                            <div className="xl:col-span-2 space-y-5">
                                {/* Personal Information */}
                                {profile && (
                                    <SectionCard title="Personal Information">
                                        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                                            <InfoRow label="Last Name"      value={profile.last_name} />
                                            <InfoRow label="Given Name"     value={profile.given_name} />
                                            <InfoRow label="Middle Name"    value={profile.middle_name} />
                                            <InfoRow label="Birthday"       value={profile.birthday} />
                                            <InfoRow label="Age"            value={profile.age} />
                                            <InfoRow label="Civil Status"   value={profile.civil_status} />
                                            <InfoRow label="Place of Birth" value={profile.place_of_birth} />
                                            <InfoRow label="Height"         value={profile.height} />
                                            <InfoRow label="Weight"         value={profile.weight} />
                                            <InfoRow label="Contact No."    value={profile.contact_no} />
                                            <InfoRow label="Email"          value={profile.email_address} />
                                            <InfoRow label="Special Skills" value={profile.special_skills} />
                                            <div className="col-span-full">
                                                <InfoRow
                                                    label="Address"
                                                    value={[profile.house_no, profile.street_sitio, profile.barangay, profile.municipality, profile.province].filter(Boolean).join(', ')}
                                                />
                                            </div>
                                        </dl>
                                    </SectionCard>
                                )}

                                {/* Educational Background */}
                                {education && (
                                    <SectionCard title="Educational Background">
                                        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                                            <InfoRow label="School Name"       value={education.school_name} />
                                            <InfoRow label="Year Level"        value={education.year_level} />
                                            <InfoRow label="School Type"       value={education.school_type} />
                                            <InfoRow label="Course / Major"    value={education.course_major} />
                                            <InfoRow label="Academic Standing" value={education.academic_standing} />
                                        </dl>
                                    </SectionCard>
                                )}

                                {/* Family Background */}
                                {family && (
                                    <SectionCard title="Family Background">
                                        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                                            {Object.entries(family)
                                                .filter(([k]) => !['id','user_id','created_at','updated_at'].includes(k))
                                                .map(([key, val]) => (
                                                    <InfoRow
                                                        key={key}
                                                        label={key.replace(/_/g, ' ')}
                                                        value={val}
                                                    />
                                                ))
                                            }
                                        </dl>
                                    </SectionCard>
                                )}

                                {/* Essay */}
                                {application.essay && (
                                    <SectionCard title="Essay / Service Obligation">
                                        <blockquote className="border-l-4 border-[#0E254B] pl-4 text-sm text-slate-700 italic leading-relaxed whitespace-pre-wrap">
                                            {application.essay}
                                        </blockquote>
                                        {application.service_obligation_willing !== null && (
                                            <p className="mt-3 text-xs text-slate-500">
                                                Willing to serve: <span className="font-semibold">{application.service_obligation_willing ? 'Yes' : 'No'}</span>
                                                {application.service_obligation_choice && ` — ${application.service_obligation_choice}`}
                                            </p>
                                        )}
                                    </SectionCard>
                                )}
                            </div>

                            {/* RIGHT — status + documents */}
                            <div className="space-y-5">
                                <StatusUpdateCard application={application} />

                                {/* Document Verification */}
                                <SectionCard title="Document Verification">
                                    {documents.length === 0 ? (
                                        <p className="text-sm text-slate-400 text-center py-4">No documents uploaded.</p>
                                    ) : (
                                        <div>
                                            {documents.map((doc) => (
                                                <DocumentRow key={doc.id} doc={doc} />
                                            ))}
                                        </div>
                                    )}
                                </SectionCard>
                            </div>
                        </div>
                    </div>
                </main>
            </div>
        </>
    );
}
