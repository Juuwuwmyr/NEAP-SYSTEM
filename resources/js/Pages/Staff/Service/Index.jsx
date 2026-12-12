import { useState } from 'react';
import { Head, Link, useForm } from '@inertiajs/react';
import StaffLayout from '@/Layouts/StaffLayout';
import { RecordCard } from '@/Components/RecordCard';
import Modal from '@/Components/Modal';
import { SERVICE_OBLIGATIONS, SERVICE_LABELS } from '@/constants/scholarship';

const ACTIVITY_STATUS = {
    planned:   { label: 'Planned',   cls: 'bg-slate-100 text-slate-600' },
    ongoing:   { label: 'Ongoing',   cls: 'bg-blue-100 text-blue-700' },
    completed: { label: 'Completed', cls: 'bg-emerald-100 text-emerald-700' },
    cancelled: { label: 'Cancelled', cls: 'bg-red-100 text-red-700' },
};

function formatDate(value) {
    return value ? new Date(value).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' }) : 'No date set';
}

export default function ServiceIndex({ activities = [], pendingStudents = [], summary = {} }) {
    const [showForm, setShowForm] = useState(false);

    const { data, setData, post, processing, errors, reset } = useForm({
        title: '',
        description: '',
        location: '',
        activity_date: '',
        obligation_type: '',
        status: 'planned',
    });

    function submit(e) {
        e.preventDefault();
        post(route('staff.service.store'), {
            preserveScroll: true,
            onSuccess: () => {
                reset();
                setShowForm(false);
            },
        });
    }

    return (
        <>
            <Head title="Service Obligations – E-NEAP Staff" />
            <StaffLayout
                title="Service Obligation Management"
                subtitle="Create service activities, assign scholars, verify completed obligations and monitor pending students."
                active="service"
                headerExtra={
                    <button
                        type="button"
                        onClick={() => setShowForm(true)}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C92A2A] text-white text-sm font-semibold hover:bg-[#a82323] transition-colors"
                    >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                        </svg>
                        New Activity
                    </button>
                }
            >
                <div className="stat-strip grid grid-cols-2 xl:grid-cols-4 gap-4">
                    {[
                        { label: 'Activities', value: summary.activities ?? 0, tone: 'text-[#0E254B]' },
                        { label: 'Assignments', value: summary.participants ?? 0, tone: 'text-[#0E254B]' },
                        { label: 'Verified Completions', value: summary.completed ?? 0, tone: 'text-emerald-600' },
                        { label: 'Students Without Completion', value: summary.pendingStudents ?? 0, tone: summary.pendingStudents ? 'text-red-600' : 'text-[#0E254B]' },
                    ].map((card) => (
                        <div key={card.label} className="bg-white rounded-2xl border border-slate-200 shadow-sm px-5 py-4">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{card.label}</p>
                            <p className={`text-2xl font-extrabold mt-1 ${card.tone}`}>{card.value}</p>
                        </div>
                    ))}
                </div>

                {showForm && (
                    <Modal
                        open
                        onClose={() => setShowForm(false)}
                        eyebrow="Service Obligations"
                        title="Create service activity"
                        subtitle="Set the schedule and obligation type, then assign scholars from the activity page."
                        maxWidth="max-w-2xl"
                    >
                    <form onSubmit={submit} className="space-y-4">
                        <div className="grid md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-1">Title *</label>
                                <input
                                    type="text"
                                    value={data.title}
                                    onChange={(e) => setData('title', e.target.value)}
                                    placeholder="e.g. Coastal Clean-up – Brgy. Bacawan"
                                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                                />
                                {errors.title && <p className="text-xs text-red-600 mt-1">{errors.title}</p>}
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-1">Obligation Type</label>
                                <select
                                    value={data.obligation_type}
                                    onChange={(e) => setData('obligation_type', e.target.value)}
                                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                                >
                                    <option value="">Select obligation…</option>
                                    {SERVICE_OBLIGATIONS.map((o) => (
                                        <option key={o.key} value={o.key}>{o.label}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-500 mb-1">Location</label>
                                <input
                                    type="text"
                                    value={data.location}
                                    onChange={(e) => setData('location', e.target.value)}
                                    placeholder="Venue / barangay"
                                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-500 mb-1">Activity Date</label>
                                    <input
                                        type="date"
                                        value={data.activity_date}
                                        onChange={(e) => setData('activity_date', e.target.value)}
                                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 focus:border-[#0E254B]"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-slate-500 mb-1">Status</label>
                                    <select
                                        value={data.status}
                                        onChange={(e) => setData('status', e.target.value)}
                                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30"
                                    >
                                        {Object.entries(ACTIVITY_STATUS).map(([value, cfg]) => (
                                            <option key={value} value={value}>{cfg.label}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                            <div className="md:col-span-2">
                                <label className="block text-xs font-semibold text-slate-500 mb-1">Description</label>
                                <textarea
                                    rows={2}
                                    value={data.description}
                                    onChange={(e) => setData('description', e.target.value)}
                                    placeholder="Instructions, assembly time, things to bring…"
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
                                {processing ? 'Creating…' : 'Create Activity'}
                            </button>
                        </div>
                    </form>
                    </Modal>
                )}

                <div className="grid xl:grid-cols-3 gap-6 items-start">
                    {/* Activities */}
                    <div className="xl:col-span-2 space-y-3">
                        <h2 className="text-sm font-bold text-[#0E254B] uppercase tracking-wider">Service activities</h2>
                        {activities.length === 0 ? (
                            <div className="bg-white rounded-2xl border border-dashed border-slate-300 px-6 py-12 text-center text-sm text-slate-400">
                                No service activities yet. Create one to start assigning scholars.
                            </div>
                        ) : activities.map((activity) => {
                            const total = activity.participations_count ?? 0;
                            const completed = activity.completed_count ?? 0;
                            const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
                            const cfg = ACTIVITY_STATUS[activity.status] ?? ACTIVITY_STATUS.planned;

                            return (
                                <Link key={activity.id} href={route('staff.service.show', activity.id)} className="block group">
                                    <RecordCard
                                        code={`ACT-${String(activity.id).padStart(4, '0')}`}
                                        codeIcon="calendar"
                                        status={cfg.label}
                                        statusClass={cfg.cls}
                                        title={activity.title}
                                        subtitle={activity.obligation_type ? (SERVICE_LABELS[activity.obligation_type] ?? activity.obligation_type) : undefined}
                                        meta={[
                                            { icon: 'calendar', text: formatDate(activity.activity_date) },
                                            activity.location ? { icon: 'pin', text: activity.location } : null,
                                        ]}
                                        className="transition-all group-hover:border-[#0E254B]/40"
                                    >
                                        <div className="mt-3 grid grid-cols-3 gap-3 text-center">
                                            <div className="rounded-xl bg-slate-50 py-2">
                                                <p className="text-lg font-extrabold text-[#0E254B]">{total}</p>
                                                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Assigned</p>
                                            </div>
                                            <div className="rounded-xl bg-slate-50 py-2">
                                                <p className="text-lg font-extrabold text-amber-600">{activity.attended_count ?? 0}</p>
                                                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Attended</p>
                                            </div>
                                            <div className="rounded-xl bg-slate-50 py-2">
                                                <p className="text-lg font-extrabold text-emerald-600">{completed}</p>
                                                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Completed</p>
                                            </div>
                                        </div>

                                        <div className="mt-3 flex items-center gap-2">
                                            <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                                                <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                                            </div>
                                            <span className="text-[11px] font-semibold text-slate-400">{pct}%</span>
                                        </div>
                                    </RecordCard>
                                </Link>
                            );
                        })}
                    </div>

                    {/* Pending scholars */}
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                        <div className="px-5 py-4 border-b border-slate-100">
                            <h2 className="text-sm font-bold text-[#0E254B]">Students without completed obligation</h2>
                            <p className="text-xs text-slate-400 mt-0.5">No verified completion on record.</p>
                        </div>
                        <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
                            {pendingStudents.length === 0 ? (
                                <p className="px-5 py-10 text-center text-sm text-slate-400">All scholars have completed an obligation.</p>
                            ) : pendingStudents.map((student) => (
                                <div key={student.id} className="px-5 py-3 flex items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold text-slate-800 truncate">{student.name}</p>
                                        <p className="text-xs text-slate-400 truncate">
                                            {[student.barangay, student.school].filter(Boolean).join(' · ') || '—'}
                                        </p>
                                    </div>
                                    <span className={`shrink-0 inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                        student.assigned > 0 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'
                                    }`}>
                                        {student.assigned > 0 ? `${student.assigned} assigned` : 'Unassigned'}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </StaffLayout>
        </>
    );
}
