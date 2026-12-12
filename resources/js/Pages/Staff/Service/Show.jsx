import { useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import StaffLayout from '@/Layouts/StaffLayout';
import { RecordCard } from '@/Components/RecordCard';
import Modal from '@/Components/Modal';
import { SERVICE_OBLIGATIONS, SERVICE_LABELS } from '@/constants/scholarship';

const PARTICIPATION_STATUS = {
    assigned:  { label: 'Assigned',  cls: 'bg-slate-100 text-slate-600' },
    attended:  { label: 'Attended',  cls: 'bg-blue-100 text-blue-700' },
    completed: { label: 'Completed', cls: 'bg-emerald-100 text-emerald-700' },
    absent:    { label: 'Absent',    cls: 'bg-red-100 text-red-700' },
};

const ACTIVITY_STATUS = ['planned', 'ongoing', 'completed', 'cancelled'];

function formatDate(value) {
    return value ? new Date(value).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
}

function scholarName(user) {
    const profile = user?.applicant_profile;
    return profile
        ? [profile.given_name, profile.middle_name, profile.last_name].filter(Boolean).join(' ')
        : (user?.name ?? '—');
}

function ParticipationRow({ participation, onEdit, onRemove }) {
    const cfg = PARTICIPATION_STATUS[participation.status] ?? PARTICIPATION_STATUS.assigned;

    return (
        <tr className="align-middle hover:bg-slate-50 transition-colors">
            <td className="px-5 py-3" data-label="Scholar">
                <p className="font-semibold text-slate-800">{scholarName(participation.user)}</p>
                <p className="text-xs text-slate-400">
                    {[participation.user?.applicant_profile?.barangay, participation.user?.educational_background?.school_name]
                        .filter(Boolean).join(' · ') || '—'}
                </p>
            </td>
            <td className="px-5 py-3" data-label="Status">
                <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-semibold ${cfg.cls}`}>{cfg.label}</span>
            </td>
            <td className="px-5 py-3 text-xs text-slate-500 max-w-[220px]" data-label="Remarks">
                {participation.remarks || '—'}
            </td>
            <td className="px-5 py-3 text-xs text-slate-500" data-label="Verified">
                {participation.status === 'completed' && participation.verified_at ? (
                    <>
                        <p className="font-semibold text-emerald-600">Verified</p>
                        <p>{formatDate(participation.verified_at)}</p>
                    </>
                ) : '—'}
            </td>
            <td className="px-5 py-3 text-right whitespace-nowrap" data-label="Actions">
                <button
                    type="button"
                    onClick={() => onEdit(participation)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0E254B] text-white hover:bg-[#1a3a6b] transition-colors"
                >
                    Update
                </button>
                <button
                    type="button"
                    onClick={() => onRemove(participation)}
                    className="ml-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors"
                >
                    Remove
                </button>
            </td>
        </tr>
    );
}

function ParticipationCard({ participation, onEdit, onRemove }) {
    const cfg = PARTICIPATION_STATUS[participation.status] ?? PARTICIPATION_STATUS.assigned;

    return (
        <RecordCard
            code={`PAR-${String(participation.id).padStart(4, '0')}`}
            codeIcon="users"
            status={cfg.label}
            statusClass={cfg.cls}
            title={scholarName(participation.user)}
            subtitle={[participation.user?.applicant_profile?.barangay, participation.user?.educational_background?.school_name]
                .filter(Boolean).join(' · ') || 'Barangay / school not set'}
            meta={[
                participation.remarks ? { icon: 'document', text: participation.remarks } : null,
                participation.status === 'completed' && participation.verified_at
                    ? { icon: 'check', text: `Verified ${formatDate(participation.verified_at)}` }
                    : null,
            ]}
            actions={(
                <>
                    <button
                        type="button"
                        onClick={() => onEdit(participation)}
                        className="inline-flex flex-1 items-center justify-center px-3 py-2 rounded-lg text-xs font-semibold bg-[#0E254B] text-white hover:bg-[#1a3a6b] transition-colors"
                    >
                        Update attendance
                    </button>
                    <button
                        type="button"
                        onClick={() => onRemove(participation)}
                        className="inline-flex items-center justify-center px-3 py-2 rounded-lg text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors"
                    >
                        Remove
                    </button>
                </>
            )}
        />
    );
}

export default function ServiceShow({ activity, available = [] }) {
    const [selected, setSelected] = useState('');
    const [assignOpen, setAssignOpen] = useState(false);
    const [activityOpen, setActivityOpen] = useState(false);
    const [editingParticipation, setEditingParticipation] = useState(null);

    const participationForm = useForm({ status: 'assigned', remarks: '' });

    const activityForm = useForm({
        title: activity.title ?? '',
        description: activity.description ?? '',
        location: activity.location ?? '',
        activity_date: activity.activity_date ? String(activity.activity_date).slice(0, 10) : '',
        obligation_type: activity.obligation_type ?? '',
        status: activity.status ?? 'planned',
    });

    function saveActivity(e) {
        e.preventDefault();
        activityForm.patch(route('staff.service.update', activity.id), { preserveScroll: true });
    }

    function assign(e) {
        e.preventDefault();
        if (!selected) return;
        router.post(route('staff.service.assign', activity.id), { user_id: selected }, {
            preserveScroll: true,
            onSuccess: () => {
                setSelected('');
                setAssignOpen(false);
            },
        });
    }

    function remove(participation) {
        if (!confirm(`Remove ${scholarName(participation.user)} from this activity?`)) return;
        router.delete(route('staff.service.participation.destroy', participation.id), { preserveScroll: true });
    }

    function openParticipation(participation) {
        participationForm.setData({
            status: participation.status ?? 'assigned',
            remarks: participation.remarks ?? '',
        });
        participationForm.clearErrors();
        setEditingParticipation(participation);
    }

    function saveParticipation(e) {
        e.preventDefault();
        if (participationForm.processing) return;
        participationForm.patch(route('staff.service.participation.update', editingParticipation.id), {
            preserveScroll: true,
            onSuccess: () => setEditingParticipation(null),
        });
    }

    const participations = activity.participations ?? [];
    const completed = participations.filter((p) => p.status === 'completed').length;

    return (
        <>
            <Head title={`${activity.title} – Service Obligations`} />
            <StaffLayout
                title={activity.title}
                subtitle={`Service activity · ${formatDate(activity.activity_date)}${activity.location ? ` · ${activity.location}` : ''}`}
                active="service"
                headerExtra={
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setActivityOpen(true)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#C92A2A] text-white text-sm font-semibold hover:bg-[#a82323] transition-colors"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Z" />
                            </svg>
                            Edit Activity
                        </button>
                        <Link
                            href={route('staff.service.index')}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-600 hover:text-[#0E254B] hover:border-[#0E254B] transition-colors"
                        >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" />
                            </svg>
                            All Activities
                        </Link>
                    </div>
                }
            >
                <div className="stat-strip grid grid-cols-2 xl:grid-cols-4 gap-4">
                    {[
                        { label: 'Assigned', value: participations.length, tone: 'text-[#0E254B]' },
                        { label: 'Attended', value: participations.filter((p) => p.status === 'attended').length, tone: 'text-blue-600' },
                        { label: 'Completed', value: completed, tone: 'text-emerald-600' },
                        { label: 'Absent', value: participations.filter((p) => p.status === 'absent').length, tone: 'text-red-600' },
                    ].map((card) => (
                        <div key={card.label} className="bg-white rounded-2xl border border-slate-200 shadow-sm px-5 py-4">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{card.label}</p>
                            <p className={`text-2xl font-extrabold mt-1 ${card.tone}`}>{card.value}</p>
                        </div>
                    ))}
                </div>

                <div className="grid xl:grid-cols-3 gap-6 items-start">
                    <div className="xl:col-span-2">
                        {/* Roster */}
                        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
                                <div>
                                    <h2 className="text-sm font-bold text-[#0E254B]">Participant roster</h2>
                                    <p className="text-xs text-slate-400 mt-0.5">Update attendance and verify completed obligations.</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setAssignOpen(true)}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0E254B] text-white text-xs font-bold hover:bg-[#1a3a6b] transition-colors"
                                >
                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                                    </svg>
                                    Assign Scholar
                                </button>
                            </div>
                            <div className="space-y-3 p-3 md:hidden">
                                {participations.length === 0 ? (
                                    <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-400">
                                        No scholars assigned yet.
                                    </p>
                                ) : participations.map((p) => (
                                    <ParticipationCard key={p.id} participation={p} onEdit={openParticipation} onRemove={remove} />
                                ))}
                            </div>
                            <div className="hidden overflow-x-auto md:block">
                                <table className="data-table w-full text-sm">
                                    <thead>
                                        <tr className="bg-slate-50 border-b border-slate-200">
                                            <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Scholar</th>
                                            <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                                            <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Remarks</th>
                                            <th className="px-5 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Verified</th>
                                            <th className="px-5 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {participations.length === 0 ? (
                                            <tr>
                                                <td colSpan={5} className="px-5 py-12 text-center text-sm text-slate-400">
                                                    No scholars assigned yet.
                                                </td>
                                            </tr>
                                        ) : participations.map((p) => (
                                            <ParticipationRow key={p.id} participation={p} onEdit={openParticipation} onRemove={remove} />
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>

                    {/* Activity summary */}
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                        <div className="flex items-center justify-between gap-3 mb-3">
                            <h2 className="text-sm font-bold text-[#0E254B] uppercase tracking-wider">Activity details</h2>
                            <button
                                type="button"
                                onClick={() => setActivityOpen(true)}
                                className="text-xs font-bold text-[#0E254B] hover:underline"
                            >
                                Edit
                            </button>
                        </div>
                        <dl className="space-y-3 text-sm">
                            <div>
                                <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Status</dt>
                                <dd className="mt-0.5">
                                    <span className="inline-flex px-2.5 py-0.5 rounded-full bg-slate-100 text-xs font-semibold capitalize text-slate-600">
                                        {activity.status}
                                    </span>
                                </dd>
                            </div>
                            <div>
                                <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Obligation type</dt>
                                <dd className="mt-0.5 text-slate-700">
                                    {activity.obligation_type ? (SERVICE_LABELS[activity.obligation_type] ?? activity.obligation_type) : 'Not set'}
                                </dd>
                            </div>
                            <div>
                                <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Date</dt>
                                <dd className="mt-0.5 text-slate-700">{formatDate(activity.activity_date)}</dd>
                            </div>
                            <div>
                                <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Location</dt>
                                <dd className="mt-0.5 text-slate-700">{activity.location || 'Not set'}</dd>
                            </div>
                            <div>
                                <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Description</dt>
                                <dd className="mt-0.5 text-slate-600 leading-relaxed whitespace-pre-line">{activity.description || 'No description provided.'}</dd>
                            </div>
                        </dl>
                    </div>
                </div>
            </StaffLayout>

            {/* Assign scholar modal */}
            <Modal
                open={assignOpen}
                onClose={() => setAssignOpen(false)}
                eyebrow="Participant roster"
                title="Assign a scholar"
                subtitle="Add an approved beneficiary to this service activity."
            >
                <form onSubmit={assign} className="space-y-4">
                    <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Approved beneficiary</label>
                        <select
                            value={selected}
                            onChange={(e) => setSelected(e.target.value)}
                            className="w-full px-3 py-2.5 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                        >
                            <option value="">Select approved beneficiary…</option>
                            {available.map((b) => (
                                <option key={b.id} value={b.id}>
                                    {b.name}{b.barangay ? ` — ${b.barangay}` : ''}
                                </option>
                            ))}
                        </select>
                        {available.length === 0 && (
                            <p className="text-xs text-slate-400 mt-2">All approved beneficiaries are already assigned to this activity.</p>
                        )}
                    </div>
                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <button
                            type="button"
                            onClick={() => setAssignOpen(false)}
                            className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={!selected}
                            className="px-5 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#1a3a6b] disabled:opacity-40 transition-colors"
                        >
                            Assign Scholar
                        </button>
                    </div>
                </form>
            </Modal>

            {/* Edit activity modal */}
            <Modal
                open={activityOpen}
                onClose={() => setActivityOpen(false)}
                eyebrow={`ACT-${String(activity.id).padStart(4, '0')}`}
                title="Edit activity details"
                subtitle="Update the schedule, obligation type or description of this service activity."
                maxWidth="max-w-2xl"
            >
                <form onSubmit={saveActivity} className="space-y-4">
                    <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Title *</label>
                        <input
                            type="text"
                            value={activityForm.data.title}
                            onChange={(e) => activityForm.setData('title', e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                        />
                        {activityForm.errors.title && <p className="text-xs text-red-600 mt-1">{activityForm.errors.title}</p>}
                    </div>

                    <div className="grid sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Status</label>
                            <select
                                value={activityForm.data.status}
                                onChange={(e) => activityForm.setData('status', e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white capitalize focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                            >
                                {ACTIVITY_STATUS.map((s) => (
                                    <option key={s} value={s} className="capitalize">{s}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Obligation Type</label>
                            <select
                                value={activityForm.data.obligation_type}
                                onChange={(e) => activityForm.setData('obligation_type', e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                            >
                                <option value="">Select obligation…</option>
                                {SERVICE_OBLIGATIONS.map((o) => (
                                    <option key={o.key} value={o.key}>{o.label}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Date</label>
                            <input
                                type="date"
                                value={activityForm.data.activity_date}
                                onChange={(e) => activityForm.setData('activity_date', e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Location</label>
                            <input
                                type="text"
                                value={activityForm.data.location}
                                onChange={(e) => activityForm.setData('location', e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">Description</label>
                        <textarea
                            rows={3}
                            value={activityForm.data.description}
                            onChange={(e) => activityForm.setData('description', e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                        />
                    </div>

                    <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                        <button
                            type="button"
                            onClick={() => setActivityOpen(false)}
                            className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={activityForm.processing}
                            className="px-5 py-2.5 rounded-xl bg-[#C92A2A] text-white text-sm font-semibold hover:bg-[#a82323] disabled:opacity-50 transition-colors"
                        >
                            {activityForm.processing ? 'Saving…' : 'Save Activity'}
                        </button>
                    </div>
                </form>
            </Modal>

            {/* Update participation modal */}
            <Modal
                open={Boolean(editingParticipation)}
                onClose={() => setEditingParticipation(null)}
                eyebrow="Participant roster"
                title={editingParticipation ? scholarName(editingParticipation.user) : 'Update participation'}
                subtitle="Record attendance status and remarks for this scholar."
            >
                {editingParticipation && (
                    <form onSubmit={saveParticipation} className="space-y-4">
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Status</label>
                            <select
                                value={participationForm.data.status}
                                onChange={(e) => participationForm.setData('status', e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white capitalize focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                            >
                                {Object.entries(PARTICIPATION_STATUS).map(([value, cfg]) => (
                                    <option key={value} value={value}>{cfg.label}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-slate-500 mb-1">Remarks</label>
                            <textarea
                                rows={3}
                                value={participationForm.data.remarks}
                                onChange={(e) => participationForm.setData('remarks', e.target.value)}
                                placeholder="Attendance notes, reason for absence…"
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 resize-none"
                            />
                        </div>
                        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                            <button
                                type="button"
                                onClick={() => setEditingParticipation(null)}
                                className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={participationForm.processing}
                                className="px-5 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#1a3a6b] disabled:opacity-50 transition-colors"
                            >
                                {participationForm.processing ? 'Saving…' : 'Save Update'}
                            </button>
                        </div>
                    </form>
                )}
            </Modal>
        </>
    );
}
