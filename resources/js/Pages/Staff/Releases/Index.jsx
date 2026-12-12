import { useState } from 'react';
import { Head, router, useForm } from '@inertiajs/react';
import StaffLayout from '@/Layouts/StaffLayout';
import { RecordCard } from '@/Components/RecordCard';
import Modal from '@/Components/Modal';
import FilterPanel from '@/Components/FilterPanel';
import { SEMESTERS, SCHOOL_YEARS } from '@/constants/scholarship';

const RELEASE_STATUS = {
    scheduled: { label: 'Scheduled', cls: 'bg-slate-100 text-slate-600' },
    released:  { label: 'Released',  cls: 'bg-blue-100 text-blue-700' },
    claimed:   { label: 'Claimed',   cls: 'bg-emerald-100 text-emerald-700' },
    cancelled: { label: 'Cancelled', cls: 'bg-red-100 text-red-700' },
};

function peso(value) {
    return `₱${Number(value ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(value) {
    return value ? new Date(value).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
}

function scholarName(user) {
    const profile = user?.applicant_profile;
    return profile
        ? [profile.given_name, profile.middle_name, profile.last_name].filter(Boolean).join(' ')
        : (user?.name ?? '—');
}

function ReleaseRow({ release, onEdit }) {
    const [status, setStatus] = useState(release.status);
    const [saving, setSaving] = useState(false);

    function changeStatus(value) {
        setStatus(value);
        setSaving(true);
        router.patch(route('staff.releases.update', release.id), { status: value }, {
            preserveScroll: true,
            onFinish: () => setSaving(false),
        });
    }

    const cfg = RELEASE_STATUS[status] ?? RELEASE_STATUS.scheduled;

    return (
        <tr className="hover:bg-slate-50 transition-colors align-top">
            <td className="px-5 py-3 text-slate-600 whitespace-nowrap" data-label="Release Date">{formatDate(release.release_date)}</td>
            <td className="px-5 py-3" data-label="Scholar">
                <p className="font-semibold text-slate-800">{scholarName(release.user)}</p>
                <p className="text-xs text-slate-400">
                    {[release.user?.applicant_profile?.barangay, release.application?.reference_no].filter(Boolean).join(' · ') || '—'}
                </p>
            </td>
            <td className="px-5 py-3 text-slate-600" data-label="Term">
                <p>{release.school_year}</p>
                <p className="text-xs text-slate-400">{release.semester}</p>
            </td>
            <td className="px-5 py-3" data-label="Amount">
                <p className="font-semibold text-slate-800">{peso(release.amount)}</p>
            </td>
            <td className="px-5 py-3" data-label="Status">
                <select
                    value={status}
                    onChange={(e) => changeStatus(e.target.value)}
                    disabled={saving}
                    className={`px-2.5 py-1.5 rounded-full border-0 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 disabled:opacity-60 ${cfg.cls}`}
                >
                    {Object.entries(RELEASE_STATUS).map(([value, c]) => (
                        <option key={value} value={value}>{c.label}</option>
                    ))}
                </select>
            </td>
            <td className="px-5 py-3 text-xs text-slate-500 max-w-[200px]" data-label="Notes">
                {release.notes || '—'}
            </td>
            <td className="px-5 py-3 text-right whitespace-nowrap" data-label="Actions">
                <button
                    type="button"
                    onClick={() => onEdit(release)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B] transition-colors"
                >
                    Edit
                </button>
            </td>
        </tr>
    );
}

function ReleaseCard({ release, onEdit }) {
    const [status, setStatus] = useState(release.status);
    const [saving, setSaving] = useState(false);

    function changeStatus(value) {
        setStatus(value);
        setSaving(true);
        router.patch(route('staff.releases.update', release.id), { status: value }, {
            preserveScroll: true,
            onFinish: () => setSaving(false),
        });
    }

    const cfg = RELEASE_STATUS[status] ?? RELEASE_STATUS.scheduled;
    const reference = release.application?.reference_no ?? `REL-${String(release.id).padStart(4, '0')}`;

    return (
        <RecordCard
            code={reference}
            status={cfg.label}
            statusClass={cfg.cls}
            accent={status === 'scheduled'}
            title={scholarName(release.user)}
            subtitle={[release.school_year, release.semester].filter(Boolean).join(' · ')}
            meta={[
                { icon: 'calendar', text: `Release date: ${formatDate(release.release_date)}` },
                { icon: 'money', text: peso(release.amount) },
                release.user?.applicant_profile?.barangay ? { icon: 'pin', text: `Brgy. ${release.user.applicant_profile.barangay}` } : null,
                release.notes ? { icon: 'document', text: release.notes } : null,
            ]}
        >
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                <select
                    value={status}
                    onChange={(e) => changeStatus(e.target.value)}
                    disabled={saving}
                    aria-label="Release status"
                    className={`rounded-full border-0 px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 disabled:opacity-60 ${cfg.cls}`}
                >
                    {Object.entries(RELEASE_STATUS).map(([value, c]) => (
                        <option key={value} value={value}>{c.label}</option>
                    ))}
                </select>

                <button
                    type="button"
                    onClick={() => onEdit(release)}
                    className="ml-auto rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                >
                    Edit
                </button>
            </div>
        </RecordCard>
    );
}

export default function ReleasesIndex({ releases = [], beneficiaries = [], filters = {}, summary = {} }) {
    const [search, setSearch] = useState(filters.search ?? '');
    const [showForm, setShowForm] = useState(false);
    const [editingRelease, setEditingRelease] = useState(null);

    const { data, setData, post, processing, errors, reset } = useForm({
        user_id: '',
        school_year: SCHOOL_YEARS[0],
        semester: SEMESTERS[0],
        amount: '',
        status: 'scheduled',
        release_date: '',
        notes: '',
    });

    const editForm = useForm({
        amount: '',
        status: 'scheduled',
        release_date: '',
        notes: '',
    });

    function applyFilters(overrides = {}) {
        const params = {
            search: overrides.search ?? search,
            school_year: overrides.school_year ?? filters.school_year ?? '',
            semester: overrides.semester ?? filters.semester ?? '',
            status: overrides.status ?? filters.status ?? '',
        };
        Object.keys(params).forEach((key) => {
            if (!params[key]) delete params[key];
        });
        router.get(route('staff.releases.index'), params, { preserveState: true, replace: true });
    }

    function clearFilters() {
        setSearch('');
        router.get(route('staff.releases.index'), {}, { preserveState: true, replace: true });
    }

    function openEdit(release) {
        editForm.setData({
            amount: release.amount ?? '',
            status: release.status ?? 'scheduled',
            release_date: release.release_date ? String(release.release_date).slice(0, 10) : '',
            notes: release.notes ?? '',
        });
        editForm.clearErrors();
        setEditingRelease(release);
    }

    function saveEdit(event) {
        event.preventDefault();
        if (editForm.processing) return;
        editForm.patch(route('staff.releases.update', editingRelease.id), {
            preserveScroll: true,
            onSuccess: () => setEditingRelease(null),
        });
    }

    function submit(e) {
        e.preventDefault();
        post(route('staff.releases.store'), {
            preserveScroll: true,
            onSuccess: () => {
                reset();
                setShowForm(false);
            },
        });
    }

    return (
        <>
            <Head title="Scholarship Releases – E-NEAP Staff" />
            <StaffLayout
                title="Scholarship Release Management"
                subtitle="Record educational assistance per semester, update release status and review release history."
                active="releases"
                headerExtra={
                    <button
                        type="button"
                        onClick={() => setShowForm(true)}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C92A2A] text-white text-sm font-semibold hover:bg-[#a82323] transition-colors"
                    >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                        </svg>
                        Record Release
                    </button>
                }
            >
                <div className="stat-strip grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm px-5 py-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Release Records</p>
                        <p className="text-2xl font-extrabold mt-1 text-[#0E254B]">{summary.count ?? 0}</p>
                    </div>
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm px-5 py-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Released Total</p>
                        <p className="text-2xl font-extrabold mt-1 text-emerald-600">{peso(summary.released)}</p>
                    </div>
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm px-5 py-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Scheduled Amount</p>
                        <p className="text-2xl font-extrabold mt-1 text-amber-600">{peso(summary.scheduled)}</p>
                    </div>
                </div>

                {/* Filters: search always visible, extra filters behind the toggle */}
                <FilterPanel
                    activeCount={[filters.search, filters.school_year, filters.semester, filters.status].filter(Boolean).length}
                    onClear={clearFilters}
                    label="Toggle release filters"
                    search={
                        <div className="relative">
                            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                            </svg>
                            <input
                                type="text"
                                placeholder="Search scholar name or email…"
                                value={search}
                                onChange={(e) => {
                                    setSearch(e.target.value);
                                    applyFilters({ search: e.target.value });
                                }}
                                className="w-full pl-9 pr-4 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                            />
                        </div>
                    }
                >
                    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                        <select
                            value={filters.school_year ?? ''}
                            onChange={(e) => applyFilters({ school_year: e.target.value })}
                            className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                        >
                            <option value="">All school years</option>
                            {SCHOOL_YEARS.map((sy) => <option key={sy} value={sy}>{sy}</option>)}
                        </select>
                        <select
                            value={filters.semester ?? ''}
                            onChange={(e) => applyFilters({ semester: e.target.value })}
                            className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-600 focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                        >
                            <option value="">All semesters</option>
                            {SEMESTERS.map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                        <div className="flex flex-wrap gap-2">
                            {[{ value: '', label: 'All' }, ...Object.entries(RELEASE_STATUS).map(([value, c]) => ({ value, label: c.label }))].map(({ value, label }) => (
                                <button
                                    key={value || 'all'}
                                    type="button"
                                    onClick={() => applyFilters({ status: value })}
                                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                                        (filters.status ?? '') === value
                                            ? 'bg-[#0E254B] text-white'
                                            : 'bg-white border border-slate-200 text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                                    }`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>
                </FilterPanel>

                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="space-y-3 p-3 md:hidden">
                        {releases.length === 0 ? (
                            <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-400">
                                No release records found.
                            </p>
                        ) : releases.map((release) => (
                            <ReleaseCard key={release.id} release={release} onEdit={openEdit} />
                        ))}
                    </div>

                    <div className="hidden overflow-x-auto md:block">
                        <table className="data-table w-full text-sm">
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200">
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Release Date</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Scholar</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Term</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Amount</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                                    <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Notes</th>
                                    <th className="px-5 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {releases.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="px-5 py-12 text-center text-sm text-slate-400">
                                            No release records found.
                                        </td>
                                    </tr>
                                ) : releases.map((release) => (
                                    <ReleaseRow key={release.id} release={release} onEdit={openEdit} />
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </StaffLayout>

            <Modal
                open={showForm}
                onClose={() => setShowForm(false)}
                eyebrow="Scholarship Releases"
                title="Record educational assistance release"
                subtitle="Create a release record for an approved beneficiary."
                maxWidth="max-w-2xl"
            >
                <form onSubmit={submit} className="space-y-4">
                    <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Beneficiary *</label>
                        <select
                            value={data.user_id}
                            onChange={(e) => setData('user_id', e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                        >
                            <option value="">Select approved beneficiary…</option>
                            {beneficiaries.map((b) => (
                                <option key={b.id} value={b.id}>
                                    {b.name}{b.barangay ? ` — ${b.barangay}` : ''}
                                </option>
                            ))}
                        </select>
                        {errors.user_id && <p className="text-xs text-red-600 mt-1">{errors.user_id}</p>}
                    </div>

                    <div className="grid sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Amount (₱) *</label>
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={data.amount}
                                onChange={(e) => setData('amount', e.target.value)}
                                placeholder="0.00"
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                            />
                            {errors.amount && <p className="text-xs text-red-600 mt-1">{errors.amount}</p>}
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Release Date</label>
                            <input
                                type="date"
                                value={data.release_date}
                                onChange={(e) => setData('release_date', e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">School Year *</label>
                            <select
                                value={data.school_year}
                                onChange={(e) => setData('school_year', e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                            >
                                {SCHOOL_YEARS.map((sy) => <option key={sy} value={sy}>{sy}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Semester *</label>
                            <select
                                value={data.semester}
                                onChange={(e) => setData('semester', e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                            >
                                {SEMESTERS.map((s) => <option key={s} value={s}>{s}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Status *</label>
                            <select
                                value={data.status}
                                onChange={(e) => setData('status', e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                            >
                                {Object.entries(RELEASE_STATUS).map(([value, c]) => (
                                    <option key={value} value={value}>{c.label}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Notes</label>
                            <input
                                type="text"
                                value={data.notes}
                                onChange={(e) => setData('notes', e.target.value)}
                                placeholder="Payroll batch, voucher no., etc."
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                            />
                        </div>
                    </div>

                    <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                        <button
                            type="button"
                            onClick={() => setShowForm(false)}
                            className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={processing}
                            className="px-5 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#1a3a6b] disabled:opacity-50 transition-colors"
                        >
                            {processing ? 'Recording…' : 'Record Release'}
                        </button>
                    </div>
                </form>
            </Modal>

            <Modal
                open={Boolean(editingRelease)}
                onClose={() => setEditingRelease(null)}
                eyebrow={editingRelease ? `Release record · ${editingRelease.school_year ?? ''} ${editingRelease.semester ?? ''}`.trim() : undefined}
                title={editingRelease ? scholarName(editingRelease.user) : 'Edit Release'}
                subtitle="Update the amount, release date, status or notes for this record."
            >
                {editingRelease && (
                    <form onSubmit={saveEdit} className="space-y-4">
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Amount (₱)</label>
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={editForm.data.amount}
                                onChange={(e) => editForm.setData('amount', e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                            />
                            {editForm.errors.amount && <p className="text-xs text-red-600 mt-1">{editForm.errors.amount}</p>}
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-1">Release Date</label>
                                <input
                                    type="date"
                                    value={editForm.data.release_date}
                                    onChange={(e) => editForm.setData('release_date', e.target.value)}
                                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-1">Status</label>
                                <select
                                    value={editForm.data.status}
                                    onChange={(e) => editForm.setData('status', e.target.value)}
                                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                                >
                                    {Object.entries(RELEASE_STATUS).map(([value, c]) => (
                                        <option key={value} value={value}>{c.label}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Notes</label>
                            <input
                                type="text"
                                value={editForm.data.notes}
                                onChange={(e) => editForm.setData('notes', e.target.value)}
                                placeholder="Notes…"
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                            />
                            {editForm.errors.notes && <p className="text-xs text-red-600 mt-1">{editForm.errors.notes}</p>}
                        </div>
                        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                            <button
                                type="button"
                                onClick={() => setEditingRelease(null)}
                                className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={editForm.processing}
                                className="px-5 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#1a3a6b] disabled:opacity-50 transition-colors"
                            >
                                {editForm.processing ? 'Saving…' : 'Save Changes'}
                            </button>
                        </div>
                    </form>
                )}
            </Modal>
        </>
    );
}
