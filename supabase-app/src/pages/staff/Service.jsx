import { useCallback, useEffect, useMemo, useState } from 'react';
import StaffLayout from '@/layouts/StaffLayout';
import {
    assignServiceParticipants,
    fetchBeneficiaries,
    fetchProgramPeriods,
    fetchServiceActivities,
    fetchServiceParticipations,
    recordServiceParticipation,
    rpcErrorMessage,
    saveServiceActivity,
} from '@/lib/data';
import { SERVICE_LABELS, SERVICE_OBLIGATIONS } from '@/constants/scholarship';
import { formatDate } from '@/lib/format';
import { useRouteSearch } from '@/lib/useRouteSearch';
import { Icon, ICONS } from '@/components/icons';
import { RecordCard } from '@/components/RecordCard';
import { EmptyState, StatusChip } from '@/components/ui';
import Modal from '@/components/Modal';
import PageSkeleton from '@/components/PageSkeleton';
import Pagination from '@/components/Pagination';
import { Field, FormError, PrimaryButton, SecondaryButton, Select, SuccessNote, TextInput, Textarea } from '@/components/Form';
import { useStaffCapabilities } from './useCapabilities';

const PAGE_SIZE = 12;

const CARD = 'rounded-xl border border-[#DDE3EC] bg-white shadow-[0_1px_2px_rgba(16,41,79,0.04)]';
const INPUT =
    'block w-full rounded-xl border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 shadow-sm transition-colors placeholder:text-slate-400 focus:border-[#0E254B] focus:ring-[#0E254B]/20 disabled:bg-slate-50 disabled:text-slate-400';

const ACTIVITY_STATUS = {
    planned: { label: 'Planned', cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
    ongoing: { label: 'Ongoing', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
    completed: { label: 'Completed', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    cancelled: { label: 'Cancelled', cls: 'bg-red-50 text-red-700 ring-red-200' },
};

const PARTICIPATION_STATUS = {
    assigned: { label: 'Assigned', cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
    attended: { label: 'Attended', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
    completed: { label: 'Completed', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    absent: { label: 'Absent', cls: 'bg-red-50 text-red-700 ring-red-200' },
};

// upsert_service_activity allows: planned → ongoing|completed|cancelled,
// ongoing → completed|cancelled; completed and cancelled are terminal.
const ACTIVITY_MOVES = {
    planned: ['planned', 'ongoing', 'completed', 'cancelled'],
    ongoing: ['ongoing', 'completed', 'cancelled'],
    completed: ['completed'],
    cancelled: ['cancelled'],
};

// record_service_participation allows: assigned → attended|absent,
// attended → completed|absent; completed and absent are terminal.
const PARTICIPATION_MOVES = {
    assigned: ['attended', 'absent'],
    attended: ['completed', 'absent'],
    completed: [],
    absent: [],
};

const LEVEL_LABELS = { college: 'College', shs: 'SHS' };

const BTN = 'inline-flex items-center justify-center rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60';
const BTN_PRIMARY = `${BTN} bg-[#0E254B] text-white hover:bg-[#143D73]`;
const BTN_OUTLINE = `${BTN} border border-slate-300 bg-white text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]`;
const BTN_DANGER = `${BTN} border border-red-200 bg-white text-red-600 hover:border-red-400 hover:bg-red-50`;

function obligationLabel(type) {
    if (!type) return 'Not specified';
    return SERVICE_LABELS[type] ?? type;
}

function periodText(period) {
    if (!period) return 'No period';
    return [period.academic_year, period.semester].filter(Boolean).join(' · ') || 'No period';
}

function MetricCard({ label, value, icon, iconCls = 'text-[#718096]' }) {
    return (
        <div className={`${CARD} flex min-h-[88px] flex-col justify-between px-4 py-3.5 sm:min-h-[96px]`}>
            <div className="flex items-start justify-between gap-2">
                <p className="text-[11.5px] font-semibold leading-snug text-[#718096]">{label}</p>
                <Icon path={icon} className={`mt-0.5 h-4 w-4 shrink-0 ${iconCls}`} />
            </div>
            <p className="mt-2 text-[22px] font-bold leading-none tracking-tight text-[#10294F] tabular-nums sm:text-[24px]">{value}</p>
        </div>
    );
}

function Chip({ map, status }) {
    const meta = map[status] ?? { label: status ?? '—', cls: 'bg-slate-100 text-slate-600 ring-slate-200' };
    return <StatusChip label={meta.label} cls={meta.cls} />;
}

export default function Service() {
    const { loading: capabilitiesLoading, can } = useStaffCapabilities();
    const canManage = can('service.manage');

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');

    const [periods, setPeriods] = useState([]);
    const [activities, setActivities] = useState([]);
    const [participations, setParticipations] = useState([]);
    const [beneficiaries, setBeneficiaries] = useState([]);

    // Filters
    const [search, setSearch] = useState('');
    useRouteSearch((term) => setSearch(term));
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [statusFilter, setStatusFilter] = useState('');
    const [periodFilter, setPeriodFilter] = useState('');
    const [page, setPage] = useState(1);

    // Activity form modal
    const [actOpen, setActOpen] = useState(false);
    const [actEditing, setActEditing] = useState(null);
    const [actForm, setActForm] = useState({
        title: '',
        obligationType: '',
        activityDate: '',
        location: '',
        periodId: '',
        status: 'planned',
        description: '',
    });
    const [actSaving, setActSaving] = useState(false);
    const [actError, setActError] = useState('');

    // Participants modal
    const [manageId, setManageId] = useState(null);
    const [assignSearch, setAssignSearch] = useState('');
    const [selectedUserIds, setSelectedUserIds] = useState([]);
    const [assignSaving, setAssignSaving] = useState(false);
    const [assignError, setAssignError] = useState('');
    const [participantBusy, setParticipantBusy] = useState(null);
    const [absentFor, setAbsentFor] = useState(null);
    const [absentRemarks, setAbsentRemarks] = useState('');
    const [absentSaving, setAbsentSaving] = useState(false);
    const [absentError, setAbsentError] = useState('');

    const load = useCallback(async () => {
        const [periodRows, activityRows, participationRows, beneficiaryRows] = await Promise.all([
            fetchProgramPeriods(),
            fetchServiceActivities(),
            fetchServiceParticipations(),
            fetchBeneficiaries(),
        ]);
        setPeriods(periodRows ?? []);
        setActivities(activityRows ?? []);
        setParticipations(participationRows ?? []);
        setBeneficiaries(beneficiaryRows ?? []);
    }, []);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                await load();
            } catch (loadError) {
                if (active) setError(loadError.message ?? 'Could not load service obligations.');
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, [load]);

    useEffect(() => {
        setPage(1);
    }, [search, statusFilter, periodFilter]);

    const participantsByActivity = useMemo(() => {
        const map = new Map();
        participations.forEach((row) => {
            const list = map.get(row.service_activity_id) ?? [];
            list.push(row);
            map.set(row.service_activity_id, list);
        });
        return map;
    }, [participations]);

    const filteredActivities = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return activities.filter((activity) => {
            if (statusFilter && activity.status !== statusFilter) return false;
            if (periodFilter && String(activity.period_id ?? '') !== periodFilter) return false;
            if (!needle) return true;
            const haystack = [
                activity.title,
                activity.location,
                obligationLabel(activity.obligation_type),
                activity.description,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return haystack.includes(needle);
        });
    }, [activities, statusFilter, periodFilter, search]);

    const stats = useMemo(
        () => ({
            total: activities.length,
            planned: activities.filter((row) => row.status === 'planned').length,
            ongoing: activities.filter((row) => row.status === 'ongoing').length,
            completed: activities.filter((row) => row.status === 'completed').length,
            participations: participations.length,
        }),
        [activities, participations]
    );

    const manageActivity = activities.find((activity) => activity.id === manageId) ?? null;

    const manageParticipants = useMemo(() => {
        if (!manageActivity) return [];
        const list = participantsByActivity.get(manageActivity.id) ?? [];
        return [...list].sort((a, b) => (a.student?.full_name ?? '').localeCompare(b.student?.full_name ?? ''));
    }, [manageActivity, participantsByActivity]);

    const assignedUserIds = useMemo(
        () => new Set(manageParticipants.map((row) => row.user_id)),
        [manageParticipants]
    );

    const assignCandidates = useMemo(() => {
        if (!manageActivity) return [];
        const scoped = beneficiaries.filter(
            (row) =>
                row.status === 'active' &&
                !assignedUserIds.has(row.user_id) &&
                (manageActivity.period_id === null || manageActivity.period_id === undefined
                    ? true
                    : (row.period_id ?? null) === manageActivity.period_id)
        );
        const needle = assignSearch.trim().toLowerCase();
        return scoped
            .filter((row) => {
                if (!needle) return true;
                return [row.student?.full_name, row.student?.student_id_no]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase()
                    .includes(needle);
            })
            .sort((a, b) => (a.student?.full_name ?? '').localeCompare(b.student?.full_name ?? ''));
    }, [manageActivity, beneficiaries, assignedUserIds, assignSearch]);

    const activeFilters = [statusFilter, periodFilter].filter(Boolean).length;
    const totalPages = Math.max(1, Math.ceil(filteredActivities.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const visibleActivities = filteredActivities.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    // ── Activity form ────────────────────────────────────────────────────────

    function openActivityModal(activity = null) {
        setActError('');
        if (activity) {
            setActEditing(activity);
            setActForm({
                title: activity.title ?? '',
                obligationType: activity.obligation_type ?? '',
                activityDate: activity.activity_date ?? '',
                location: activity.location ?? '',
                periodId: activity.period_id ? String(activity.period_id) : '',
                status: activity.status ?? 'planned',
                description: activity.description ?? '',
            });
        } else {
            setActEditing(null);
            const defaultPeriod =
                periods.find((period) => period.status === 'open') ?? periods.find((period) => period.status !== 'archived');
            setActForm({
                title: '',
                obligationType: SERVICE_OBLIGATIONS[0]?.key ?? '',
                activityDate: '',
                location: '',
                periodId: defaultPeriod ? String(defaultPeriod.id) : '',
                status: 'planned',
                description: '',
            });
        }
        setActOpen(true);
    }

    function closeActivityModal() {
        if (actSaving) return;
        setActOpen(false);
        setActError('');
    }

    async function submitActivity(event) {
        event.preventDefault();
        if (!canManage) {
            setActError('You do not have permission to manage service activities.');
            return;
        }
        if (!actForm.title.trim()) {
            setActError('Enter the activity title.');
            return;
        }
        const selectedPeriod = periods.find((period) => String(period.id) === actForm.periodId) ?? null;
        const periodArg = selectedPeriod && selectedPeriod.status !== 'archived' ? selectedPeriod.id : null;
        setActSaving(true);
        setActError('');
        setMessage('');
        try {
            await saveServiceActivity({
                activityId: actEditing?.id ?? null,
                title: actForm.title,
                description: actForm.description,
                location: actForm.location,
                activityDate: actForm.activityDate || null,
                obligationType: actForm.obligationType || null,
                status: actForm.status,
                periodId: periodArg,
            });
            setActOpen(false);
            setMessage(actEditing ? 'Service activity updated.' : 'Service activity created.');
            await load();
        } catch (saveError) {
            setActError(rpcErrorMessage(saveError, 'Could not save the service activity.'));
            await load().catch(() => {});
        } finally {
            setActSaving(false);
        }
    }

    // ── Participants modal ───────────────────────────────────────────────────

    function openManage(activity) {
        setManageId(activity.id);
        setAssignSearch('');
        setSelectedUserIds([]);
        setAssignError('');
        setAbsentFor(null);
        setAbsentRemarks('');
        setAbsentError('');
    }

    function closeManage() {
        if (assignSaving || absentSaving) return;
        setManageId(null);
        setAbsentFor(null);
        setAbsentError('');
    }

    function toggleCandidate(userId) {
        setSelectedUserIds((current) =>
            current.includes(userId) ? current.filter((id) => id !== userId) : [...current, userId]
        );
    }

    async function submitAssign() {
        if (!manageActivity || selectedUserIds.length === 0) return;
        if (!canManage) {
            setAssignError('You do not have permission to assign participants.');
            return;
        }
        setAssignSaving(true);
        setAssignError('');
        setMessage('');
        try {
            const added = await assignServiceParticipants(manageActivity.id, selectedUserIds);
            const count = Array.isArray(added) ? added.length : 0;
            setSelectedUserIds([]);
            setAssignSearch('');
            setMessage(
                count > 0
                    ? `${count} participant${count === 1 ? '' : 's'} assigned to “${manageActivity.title}”.`
                    : 'No new participants were assigned.'
            );
            await load();
        } catch (assignSaveError) {
            setAssignError(rpcErrorMessage(assignSaveError, 'Could not assign the selected participants.'));
            await load().catch(() => {});
        } finally {
            setAssignSaving(false);
        }
    }

    async function applyParticipation(participation, status, remarks = null) {
        if (!canManage) return;
        setParticipantBusy(participation.id);
        setError('');
        setMessage('');
        try {
            await recordServiceParticipation(participation.id, status, remarks);
            setAbsentFor(null);
            setAbsentRemarks('');
            setAbsentError('');
            setMessage(
                `${participation.student?.full_name ?? 'Participant'} marked ${status} for “${manageActivity?.title ?? 'the activity'}”.`
            );
            await load();
        } catch (partError) {
            const text = rpcErrorMessage(partError, 'Could not record the participation.');
            if (status === 'absent') setAbsentError(text);
            else setError(text);
            await load().catch(() => {});
        } finally {
            setParticipantBusy(null);
            setAbsentSaving(false);
        }
    }

    function openAbsent(participation) {
        setAbsentFor(participation.id);
        setAbsentRemarks(participation.remarks ?? '');
        setAbsentError('');
    }

    async function confirmAbsent(participation) {
        if (!absentRemarks.trim() && !String(participation.remarks ?? '').trim()) {
            setAbsentError('Enter remarks explaining the absence.');
            return;
        }
        setAbsentSaving(true);
        setAbsentError('');
        await applyParticipation(participation, 'absent', absentRemarks);
    }

    // ── Render helpers ───────────────────────────────────────────────────────

    const statusChoices = actEditing ? ACTIVITY_MOVES[actEditing.status] ?? [actEditing.status] : ['planned', 'ongoing', 'completed', 'cancelled'];
    const obligationOptions =
        actForm.obligationType && !SERVICE_OBLIGATIONS.some((item) => item.key === actForm.obligationType)
            ? [...SERVICE_OBLIGATIONS, { key: actForm.obligationType, label: actForm.obligationType }]
            : SERVICE_OBLIGATIONS;

    function participantCounts(activity) {
        const list = participantsByActivity.get(activity.id) ?? [];
        return {
            assigned: list.length,
            attended: list.filter((row) => ['attended', 'completed'].includes(row.status)).length,
            completed: list.filter((row) => row.status === 'completed').length,
            absent: list.filter((row) => row.status === 'absent').length,
        };
    }

    function renderActivityActions(activity, fullWidth = false) {
        const width = fullWidth ? 'w-full' : '';
        return (
            <>
                <button type="button" className={`${BTN_OUTLINE} ${width}`} onClick={() => openManage(activity)}>
                    Participants
                </button>
                {canManage && (
                    <button type="button" className={`${BTN_OUTLINE} ${width}`} onClick={() => openActivityModal(activity)}>
                        Edit
                    </button>
                )}
            </>
        );
    }

    function renderParticipantActions(participation) {
        if (!canManage) return null;
        const moves = PARTICIPATION_MOVES[participation.status] ?? [];
        if (moves.length === 0) return null;
        const busy = participantBusy === participation.id;
        return (
            <div className="flex flex-wrap items-center gap-1.5">
                {moves.includes('attended') && (
                    <button type="button" disabled={busy} className={BTN_PRIMARY} onClick={() => applyParticipation(participation, 'attended')}>
                        Mark attended
                    </button>
                )}
                {moves.includes('completed') && (
                    <button type="button" disabled={busy} className={BTN_PRIMARY} onClick={() => applyParticipation(participation, 'completed')}>
                        Mark completed
                    </button>
                )}
                {moves.includes('absent') && (
                    <button
                        type="button"
                        disabled={busy}
                        className={BTN_DANGER}
                        onClick={() => (absentFor === participation.id ? setAbsentFor(null) : openAbsent(participation))}
                    >
                        {absentFor === participation.id ? 'Close' : 'Mark absent'}
                    </button>
                )}
            </div>
        );
    }

    if (loading || capabilitiesLoading) {
        return (
            <StaffLayout
                title="Service Obligations"
                subtitle="Community service activities and the participation records of every assigned scholar."
            >
                <PageSkeleton rows={4} />
            </StaffLayout>
        );
    }

    return (
        <StaffLayout
            title="Service Obligations"
            subtitle="Community service activities and the participation records of every assigned scholar."
        >
            <div className="panel-table-page w-full space-y-4">
                <FormError>{error}</FormError>
                {message && <SuccessNote>{message}</SuccessNote>}
                {!canManage && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[12px] leading-relaxed text-slate-600">
                        <Icon path={ICONS.eye} className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        <span>
                            You have read-only access to service obligations. Creating activities, assigning scholars and recording
                            participation requires the service-manage capability — ask an administrator if you need to take action.
                        </span>
                    </div>
                )}

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                    <MetricCard label="Activities" value={stats.total} icon={ICONS.heart} iconCls="text-[#B83A3A]" />
                    <MetricCard label="Planned" value={stats.planned} icon={ICONS.calendar} iconCls="text-[#718096]" />
                    <MetricCard label="Ongoing" value={stats.ongoing} icon={ICONS.refresh} iconCls="text-[#9A6A10]" />
                    <MetricCard label="Completed" value={stats.completed} icon={ICONS.check} iconCls="text-[#2F7D4F]" />
                    <MetricCard label="Participation records" value={stats.participations} icon={ICONS.users} iconCls="text-[#315B91]" />
                </div>

                {canManage && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[12px] leading-relaxed text-slate-500">
                            Activities move planned → ongoing → completed; participants move assigned → attended → completed (or absent with remarks).
                        </p>
                        <PrimaryButton type="button" onClick={() => openActivityModal()}>
                            <Icon path={ICONS.plus} className="h-4 w-4" />
                            New activity
                        </PrimaryButton>
                    </div>
                )}

                <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                    <div className="flex items-center gap-2">
                        <div className="relative min-w-0 flex-1">
                            <Icon path={ICONS.search} className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Search title, location, obligation type…"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-700 focus:border-[#0E254B] focus:outline-none focus:ring-2 focus:ring-[#0E254B]/20"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={() => setFiltersOpen((open) => !open)}
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                                activeFilters > 0 || filtersOpen
                                    ? 'border-[#0E254B] bg-[#0E254B] text-white'
                                    : 'border-slate-200 text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                            }`}
                        >
                            <Icon path={ICONS.filter} className="h-4 w-4" />
                            Filters
                            {activeFilters > 0 && <span className="rounded-full bg-white/20 px-1.5 text-[10px]">{activeFilters}</span>}
                        </button>
                    </div>

                    {filtersOpen && (
                        <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                            <div className="grid gap-2 sm:grid-cols-2">
                                <Select value={periodFilter} onChange={(event) => setPeriodFilter(event.target.value)} aria-label="Filter activities by period">
                                    <option value="">All periods</option>
                                    {periods.map((period) => (
                                        <option key={period.id} value={String(period.id)}>
                                            {period.academic_year} · {period.semester}
                                        </option>
                                    ))}
                                </Select>
                                <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter activities by status">
                                    <option value="">All statuses</option>
                                    <option value="planned">Planned</option>
                                    <option value="ongoing">Ongoing</option>
                                    <option value="completed">Completed</option>
                                    <option value="cancelled">Cancelled</option>
                                </Select>
                            </div>
                            {activeFilters > 0 && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPeriodFilter('');
                                        setStatusFilter('');
                                    }}
                                    className="text-xs font-semibold text-slate-500 underline-offset-2 hover:text-[#0E254B] hover:underline"
                                >
                                    Clear filters
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {filteredActivities.length === 0 ? (
                    <EmptyState
                        title="No service activities yet"
                        message="Create an activity, assign scholars from the active beneficiaries, then record attendance and completion."
                        icon={<Icon path={ICONS.heart} className="h-5 w-5" />}
                    />
                ) : (
                    <>
                        <div className="space-y-3 md:hidden">
                            {visibleActivities.map((activity) => {
                                const meta = ACTIVITY_STATUS[activity.status] ?? { label: activity.status ?? '—' };
                                const counts = participantCounts(activity);
                                return (
                                    <RecordCard
                                        key={activity.id}
                                        code={activity.activity_date ? formatDate(activity.activity_date) : 'No date'}
                                        codeIcon="calendar"
                                        status={meta.label}
                                        statusClass={meta.cls}
                                        title={activity.title}
                                        subtitle={`${obligationLabel(activity.obligation_type)}${activity.location ? ` · ${activity.location}` : ''}`}
                                        meta={[
                                            { icon: 'book', text: periodText(activity.period) },
                                            { icon: 'users', text: `${counts.assigned} assigned · ${counts.attended} attended · ${counts.completed} completed${counts.absent ? ` · ${counts.absent} absent` : ''}` },
                                        ]}
                                        actions={renderActivityActions(activity, true)}
                                    >
                                        {activity.description && (
                                            <p className="mt-3 border-t border-dashed border-slate-200 pt-3 text-[12.5px] leading-relaxed text-slate-500">
                                                {activity.description}
                                            </p>
                                        )}
                                    </RecordCard>
                                );
                            })}
                        </div>

                        <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
                            <div className="overflow-x-auto">
                                <table className="data-table w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 bg-slate-50">
                                            {['Activity', 'Type', 'Date', 'Location', 'Participants', 'Status', 'Actions'].map((heading) => (
                                                <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                                                    {heading}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {visibleActivities.map((activity) => {
                                            const counts = participantCounts(activity);
                                            return (
                                                <tr key={activity.id} className="transition-colors hover:bg-slate-50">
                                                    <td data-label="Activity" className="max-w-[280px] px-5 py-3">
                                                        <p className="font-semibold text-slate-800">{activity.title}</p>
                                                        <p className="text-[11px] text-slate-400">{periodText(activity.period)}</p>
                                                        {activity.description && (
                                                            <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-500" title={activity.description}>
                                                                {activity.description}
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td data-label="Type" className="px-5 py-3 text-slate-600">{obligationLabel(activity.obligation_type)}</td>
                                                    <td data-label="Date" className="px-5 py-3 text-xs text-slate-500">
                                                        {activity.activity_date ? formatDate(activity.activity_date) : '—'}
                                                    </td>
                                                    <td data-label="Location" className="px-5 py-3 text-xs text-slate-500">{activity.location || '—'}</td>
                                                    <td data-label="Participants" className="px-5 py-3 text-xs text-slate-600">
                                                        <span className="font-semibold text-slate-800">{counts.assigned}</span> assigned
                                                        <span className="mt-0.5 block text-[11px] text-slate-400">
                                                            {counts.attended} attended · {counts.completed} completed{counts.absent ? ` · ${counts.absent} absent` : ''}
                                                        </span>
                                                    </td>
                                                    <td data-label="Status" className="px-5 py-3">
                                                        <Chip map={ACTIVITY_STATUS} status={activity.status} />
                                                    </td>
                                                    <td data-label="Actions" className="px-5 py-3">
                                                        <div className="flex flex-wrap items-center gap-1.5">{renderActivityActions(activity)}</div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                            <Pagination
                                page={currentPage}
                                pageSize={PAGE_SIZE}
                                total={filteredActivities.length}
                                onPageChange={setPage}
                                noun="activity"
                                nounPlural="activities"
                                extra={`${activities.length} total`}
                            />
                        </div>
                    </>
                )}
            </div>

            {/* Activity create/edit modal */}
            <Modal
                open={actOpen}
                onClose={closeActivityModal}
                title={actEditing ? 'Edit service activity' : 'New service activity'}
                subtitle="Planned, ongoing or completed community service work for a program period."
                maxWidth="max-w-xl"
            >
                <form onSubmit={submitActivity} className="space-y-4">
                    <Field label="Title" htmlFor="activity-title" required>
                        <TextInput
                            id="activity-title"
                            type="text"
                            value={actForm.title}
                            onChange={(event) => setActForm((current) => ({ ...current, title: event.target.value }))}
                            disabled={actSaving}
                            placeholder="e.g. Coastal clean-up drive"
                        />
                    </Field>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Obligation type" htmlFor="activity-type">
                            <Select
                                id="activity-type"
                                value={actForm.obligationType}
                                onChange={(event) => setActForm((current) => ({ ...current, obligationType: event.target.value }))}
                                disabled={actSaving}
                            >
                                <option value="">Not specified</option>
                                {obligationOptions.map((item) => (
                                    <option key={item.key} value={item.key}>
                                        {item.label}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                        <Field label="Activity date" htmlFor="activity-date">
                            <input
                                id="activity-date"
                                type="date"
                                value={actForm.activityDate}
                                onChange={(event) => setActForm((current) => ({ ...current, activityDate: event.target.value }))}
                                disabled={actSaving}
                                className={INPUT}
                            />
                        </Field>
                    </div>

                    <Field label="Location" htmlFor="activity-location">
                        <TextInput
                            id="activity-location"
                            type="text"
                            value={actForm.location}
                            onChange={(event) => setActForm((current) => ({ ...current, location: event.target.value }))}
                            disabled={actSaving}
                            placeholder="Venue or area"
                        />
                    </Field>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field
                            label="Program period"
                            htmlFor="activity-period"
                            hint={actEditing?.period_id && periods.find((p) => p.id === actEditing.period_id)?.status === 'archived' ? 'Archived period is kept as-is' : undefined}
                        >
                            <Select
                                id="activity-period"
                                value={actForm.periodId}
                                onChange={(event) => setActForm((current) => ({ ...current, periodId: event.target.value }))}
                                disabled={actSaving}
                            >
                                <option value="">No period</option>
                                {periods.map((period) => (
                                    <option key={period.id} value={String(period.id)} disabled={period.status === 'archived'}>
                                        {period.academic_year} · {period.semester}
                                        {period.status === 'archived' ? ' (archived)' : period.status ? ` (${period.status})` : ''}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                        <Field
                            label="Status"
                            htmlFor="activity-status"
                            required
                            hint={actEditing ? 'Planned → ongoing|completed|cancelled' : undefined}
                        >
                            <Select
                                id="activity-status"
                                value={actForm.status}
                                onChange={(event) => setActForm((current) => ({ ...current, status: event.target.value }))}
                                disabled={actSaving}
                            >
                                {statusChoices.map((status) => (
                                    <option key={status} value={status}>
                                        {ACTIVITY_STATUS[status]?.label ?? status}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                    </div>

                    <Field label="Description (optional)" htmlFor="activity-description">
                        <Textarea
                            id="activity-description"
                            rows={3}
                            value={actForm.description}
                            onChange={(event) => setActForm((current) => ({ ...current, description: event.target.value }))}
                            disabled={actSaving}
                            placeholder="What scholars will do, what to bring, assembly details…"
                        />
                    </Field>

                    <FormError>{actError}</FormError>

                    <div className="flex justify-end gap-2">
                        <SecondaryButton type="button" onClick={closeActivityModal} disabled={actSaving}>
                            Cancel
                        </SecondaryButton>
                        <PrimaryButton type="submit" busy={actSaving} disabled={!canManage}>
                            {actEditing ? 'Save changes' : 'Create activity'}
                        </PrimaryButton>
                    </div>
                </form>
            </Modal>

            {/* Participants modal */}
            <Modal
                open={Boolean(manageActivity)}
                onClose={closeManage}
                title="Participants"
                subtitle={manageActivity ? manageActivity.title : ''}
                maxWidth="max-w-3xl"
            >
                {manageActivity && (
                    <div className="space-y-4">
                        <dl className="grid gap-x-4 gap-y-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                            <div>
                                <dt className="font-semibold text-slate-400">Status</dt>
                                <dd className="mt-1"><Chip map={ACTIVITY_STATUS} status={manageActivity.status} /></dd>
                            </div>
                            <div>
                                <dt className="font-semibold text-slate-400">Date</dt>
                                <dd className="mt-0.5 font-semibold text-slate-700">
                                    {manageActivity.activity_date ? formatDate(manageActivity.activity_date) : 'Not set'}
                                </dd>
                            </div>
                            <div>
                                <dt className="font-semibold text-slate-400">Location</dt>
                                <dd className="mt-0.5 text-slate-700">{manageActivity.location || '—'}</dd>
                            </div>
                            <div>
                                <dt className="font-semibold text-slate-400">Period</dt>
                                <dd className="mt-0.5 text-slate-700">{periodText(manageActivity.period)}</dd>
                            </div>
                        </dl>

                        {manageActivity.description && (
                            <p className="rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-[12.5px] leading-relaxed text-slate-600">
                                {manageActivity.description}
                            </p>
                        )}

                        <div>
                            <h3 className="text-sm font-extrabold text-[#0E254B]">
                                Assigned scholars <span className="font-semibold text-slate-400">({manageParticipants.length})</span>
                            </h3>
                            {manageParticipants.length === 0 ? (
                                <div className="mt-2">
                                    <EmptyState
                                        title="No participants assigned yet"
                                        message={
                                            canManage
                                                ? 'Assign active beneficiaries of the activity period below.'
                                                : 'Once a staff member assigns scholars, their participation records appear here.'
                                        }
                                        icon={<Icon path={ICONS.users} className="h-5 w-5" />}
                                    />
                                </div>
                            ) : (
                                <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                                    {manageParticipants.map((participation) => {
                                        const busy = participantBusy === participation.id;
                                        const showAbsent = absentFor === participation.id;
                                        return (
                                            <li key={participation.id} className="px-3.5 py-3">
                                                <div className="flex flex-wrap items-start justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <p className="text-[13px] font-bold text-slate-800">
                                                            {participation.student?.full_name ?? 'Unknown scholar'}
                                                        </p>
                                                        <p className="text-[11px] text-slate-400">
                                                            {[
                                                                participation.student?.student_id_no ? `ID: ${participation.student.student_id_no}` : null,
                                                                participation.application?.reference_no ? `Ref: ${participation.application.reference_no}` : null,
                                                            ]
                                                                .filter(Boolean)
                                                                .join(' · ') || 'No student ID on file'}
                                                        </p>
                                                        {participation.remarks && (
                                                            <p className="mt-1 text-[11.5px] leading-snug text-slate-500">Remarks: {participation.remarks}</p>
                                                        )}
                                                    </div>
                                                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                                                        <Chip map={PARTICIPATION_STATUS} status={participation.status} />
                                                        {renderParticipantActions(participation)}
                                                    </div>
                                                </div>

                                                {showAbsent && (
                                                    <div className="mt-3 space-y-2 rounded-xl border border-red-200 bg-red-50/60 p-3">
                                                        <Field label="Reason for absence" htmlFor={`absent-remarks-${participation.id}`} required>
                                                            <Textarea
                                                                id={`absent-remarks-${participation.id}`}
                                                                rows={2}
                                                                value={absentRemarks}
                                                                onChange={(event) => setAbsentRemarks(event.target.value)}
                                                                disabled={absentSaving || busy}
                                                                placeholder="Why was the scholar absent?"
                                                            />
                                                        </Field>
                                                        {absentError && <FormError>{absentError}</FormError>}
                                                        <div className="flex justify-end gap-2">
                                                            <SecondaryButton
                                                                type="button"
                                                                onClick={() => {
                                                                    setAbsentFor(null);
                                                                    setAbsentError('');
                                                                }}
                                                                disabled={absentSaving || busy}
                                                            >
                                                                Back
                                                            </SecondaryButton>
                                                            <PrimaryButton
                                                                type="button"
                                                                busy={absentSaving || busy}
                                                                onClick={() => confirmAbsent(participation)}
                                                                disabled={!canManage}
                                                                className="!bg-red-600 hover:!bg-red-700"
                                                            >
                                                                Confirm absent
                                                            </PrimaryButton>
                                                        </div>
                                                    </div>
                                                )}
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </div>

                        {canManage && (
                            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                                <h3 className="text-sm font-extrabold text-[#0E254B]">Assign scholars</h3>
                                {['planned', 'ongoing'].includes(manageActivity.status) ? (
                                    <>
                                        <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">
                                            Active beneficiaries {manageActivity.period_id ? 'of this activity period' : 'across all periods'} who are not yet assigned. Already-assigned scholars are skipped by the server.
                                        </p>
                                        <div className="relative mt-2.5">
                                            <Icon path={ICONS.search} className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                            <input
                                                type="text"
                                                placeholder="Search scholar by name or student ID…"
                                                value={assignSearch}
                                                onChange={(event) => setAssignSearch(event.target.value)}
                                                disabled={assignSaving}
                                                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 focus:border-[#0E254B] focus:outline-none focus:ring-2 focus:ring-[#0E254B]/20 disabled:bg-slate-50"
                                            />
                                        </div>

                                        {assignCandidates.length === 0 ? (
                                            <p className="mt-2.5 rounded-xl border border-dashed border-slate-300 bg-white px-3.5 py-3 text-[12px] leading-relaxed text-slate-500">
                                                {assignSearch.trim()
                                                    ? 'No unassigned beneficiaries match your search.'
                                                    : 'Every eligible active beneficiary is already assigned to this activity.'}
                                            </p>
                                        ) : (
                                            <ul className="mt-2.5 max-h-56 space-y-1.5 overflow-y-auto pr-1">
                                                {assignCandidates.map((beneficiary) => {
                                                    const checked = selectedUserIds.includes(beneficiary.user_id);
                                                    return (
                                                        <li key={beneficiary.id}>
                                                            <label
                                                                className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 transition-colors ${
                                                                    checked
                                                                        ? 'border-[#0E254B] bg-[#EAF1F9]'
                                                                        : 'border-slate-200 bg-white hover:border-slate-300'
                                                                }`}
                                                            >
                                                                <input
                                                                    type="checkbox"
                                                                    checked={checked}
                                                                    onChange={() => toggleCandidate(beneficiary.user_id)}
                                                                    disabled={assignSaving}
                                                                    className="h-4 w-4 shrink-0 rounded border-slate-300 text-[#0E254B] focus:ring-[#0E254B]/30"
                                                                />
                                                                <span className="min-w-0 flex-1">
                                                                    <span className="block truncate text-[13px] font-semibold text-slate-800">
                                                                        {beneficiary.student?.full_name ?? 'Unknown scholar'}
                                                                    </span>
                                                                    <span className="block truncate text-[11px] text-slate-400">
                                                                        {[
                                                                            beneficiary.student?.student_id_no,
                                                                            periodText(beneficiary.period),
                                                                            LEVEL_LABELS[beneficiary.level] ?? null,
                                                                        ]
                                                                            .filter(Boolean)
                                                                            .join(' · ')}
                                                                    </span>
                                                                </span>
                                                            </label>
                                                        </li>
                                                    );
                                                })}
                                            </ul>
                                        )}

                                        <FormError>{assignError}</FormError>

                                        <div className="mt-3 flex items-center justify-between gap-2">
                                            <span className="text-[11.5px] text-slate-500">
                                                {selectedUserIds.length} selected
                                            </span>
                                            <PrimaryButton
                                                type="button"
                                                busy={assignSaving}
                                                onClick={submitAssign}
                                                disabled={selectedUserIds.length === 0}
                                            >
                                                Assign selected
                                            </PrimaryButton>
                                        </div>
                                    </>
                                ) : (
                                    <p className="mt-1 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-[12px] leading-relaxed text-slate-500">
                                        Participants can only be assigned while the activity is planned or ongoing.
                                    </p>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </Modal>
        </StaffLayout>
    );
}
