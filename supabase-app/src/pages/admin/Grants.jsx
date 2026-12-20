import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import AdminLayout from '@/layouts/AdminLayout';
import {
    allocateGrant,
    fetchAdminGrantPrograms,
    fetchGrantAllocations,
    fetchProgramPeriods,
    peekAdminGrantPrograms,
    peekGrantAllocations,
    peekProgramPeriods,
    rpcErrorMessage,
    upsertGrantLevel,
    upsertGrantProgram,
} from '@/lib/data';
import { formatMoney } from '@/lib/format';
import useWindowsDesktop from '@/lib/useWindowsDesktop';
import useAjaxList from '@/lib/useAjaxList';
import { Icon, ICONS } from '@/components/icons';
import { EmptyState } from '@/components/ui';
import Modal from '@/components/Modal';
import PageSkeleton from '@/components/PageSkeleton';
import Pagination from '@/components/Pagination';
import { Field, FormError, PrimaryButton, SecondaryButton, Select, SuccessNote, Textarea, TextInput } from '@/components/Form';
import {
    InfoNotice,
    PeriodSelect,
    ReadOnlyNotice,
    ToggleRow,
    periodLabel,
    periodStatusLabel,
    useConfigAccess,
    usePeriodPicker,
} from '@/components/ConfigControls';

const PAGE_SIZE = 4;

const LEVELS = [
    { value: 'college', label: 'College' },
    { value: 'shs', label: 'Senior High School (SHS)' },
];

const LEVEL_LABEL = LEVELS.reduce((map, item) => {
    map[item.value] = item.label;
    return map;
}, {});

const EMPTY_PROGRAM = { code: '', name: '', level: 'college', is_active: true };
const EMPTY_LEVEL = { code: '', label: '', amount: '', currency: 'PHP', slots: '', sort_order: 0, is_active: true };
const EMPTY_ALLOCATION = { totalAmount: '', status: 'open', notes: '' };

const ALLOCATION_STATUS = {
    draft: { label: 'Draft', tone: 'slate' },
    open: { label: 'Open', tone: 'green' },
    closed: { label: 'Closed', tone: 'blue' },
    cancelled: { label: 'Cancelled', tone: 'red' },
};

// Mirrors allocate_grant rules: draft → open|cancelled, open → closed|cancelled;
// closed and cancelled allocations are immutable.
const ALLOCATION_MOVES = {
    draft: ['draft', 'open', 'cancelled'],
    open: ['open', 'closed', 'cancelled'],
    closed: ['closed'],
    cancelled: ['cancelled'],
};

function allocationIsActive(allocation) {
    return allocation?.status === 'draft' || allocation?.status === 'open';
}

function Chip({ children, tone = 'slate' }) {
    const tones = {
        slate: 'bg-slate-100 text-slate-600',
        green: 'bg-emerald-50 text-emerald-700',
        amber: 'bg-amber-50 text-amber-700',
        blue: 'bg-blue-50 text-blue-700',
        red: 'bg-red-50 text-red-700',
        gray: 'bg-slate-200 text-slate-500',
    };
    return <span className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold ${tones[tone] ?? tones.slate}`}>{children}</span>;
}

function formatAmount(amount, currency) {
    const number = Number(amount);
    if (!Number.isFinite(number)) return '—';
    const code = String(currency ?? 'PHP').trim().toUpperCase() || 'PHP';
    if (code === 'PHP') return formatMoney(number);
    try {
        return number.toLocaleString('en-PH', { style: 'currency', currency: code });
    } catch {
        return `${code} ${number.toFixed(2)}`;
    }
}

export default function AdminGrants() {
    const windowsDesktop = useWindowsDesktop();
    const { loading: accessLoading, canManage } = useConfigAccess();
    const [message, setMessage] = useState('');
    const [page, setPage] = useState(1);

    const {
        rows: periods,
        loading: loadingPeriods,
        error: periodsError,
    } = useAjaxList('periods', fetchProgramPeriods, peekProgramPeriods);

    const { periodId, setPeriodId, selected: selectedPeriod } = usePeriodPicker(periods);

    const {
        rows: programs,
        loading: loadingRows,
        refreshing: refreshingRows,
        error: rowsError,
        reload: reloadPrograms,
    } = useAjaxList(periodId, fetchAdminGrantPrograms, peekAdminGrantPrograms);

    // Program editor
    const [programOpen, setProgramOpen] = useState(false);
    const [editingProgram, setEditingProgram] = useState(null);
    const [programForm, setProgramForm] = useState(EMPTY_PROGRAM);
    // Level editor
    const [levelOpen, setLevelOpen] = useState(false);
    const [editingLevel, setEditingLevel] = useState(null);
    const [levelProgram, setLevelProgram] = useState(null);
    const [levelForm, setLevelForm] = useState(EMPTY_LEVEL);

    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');

    // Budget allocations (grant_allocations, via allocate_grant RPC)
    const [allocations, setAllocations] = useState(() => peekGrantAllocations() ?? []);
    const [allocError, setAllocError] = useState('');
    const [allocOpen, setAllocOpen] = useState(false);
    const [allocTarget, setAllocTarget] = useState(null);
    const [allocEditing, setAllocEditing] = useState(null);
    const [allocForm, setAllocForm] = useState(EMPTY_ALLOCATION);
    const [allocSaving, setAllocSaving] = useState(false);
    const [allocFormError, setAllocFormError] = useState('');

    const archived = selectedPeriod?.status === 'archived';
    const editable = canManage && !archived;

    useEffect(() => {
        let active = true;
        fetchGrantAllocations()
            .then((rows) => {
                if (!active) return;
                setAllocations(rows ?? []);
                setAllocError('');
            })
            .catch((loadError) => {
                if (active) setAllocError(rpcErrorMessage(loadError, 'Could not load grant allocations.'));
            });
        return () => {
            active = false;
        };
    }, []);

    const sortedPrograms = useMemo(
        () => [...programs].sort((a, b) => (a.level === b.level ? 0 : a.level === 'college' ? -1 : 1) || a.id - b.id),
        [programs]
    );

    const levelCount = useMemo(
        () => programs.reduce((sum, program) => sum + (program.levels?.length ?? 0), 0),
        [programs]
    );

    const periodAllocations = useMemo(
        () => allocations.filter((row) => periodId && String(row.period_id ?? '') === String(periodId)),
        [allocations, periodId]
    );

    // One allocation per level: the active (draft/open) row wins; otherwise the
    // newest closed/cancelled row is shown as history (a new one can still be set).
    const allocationByLevel = useMemo(() => {
        const map = new Map();
        periodAllocations.forEach((row) => {
            if (!row.grant_level_id) return;
            const current = map.get(row.grant_level_id);
            if (!current) {
                map.set(row.grant_level_id, row);
                return;
            }
            if (allocationIsActive(row) && !allocationIsActive(current)) {
                map.set(row.grant_level_id, row);
            }
        });
        return map;
    }, [periodAllocations]);

    const periodAllocatedTotal = useMemo(
        () =>
            periodAllocations
                .filter((row) => row.status !== 'cancelled')
                .reduce((sum, row) => sum + Number(row.total_amount ?? 0), 0),
        [periodAllocations]
    );

    const allocStatusChoices = allocEditing
        ? ALLOCATION_MOVES[allocEditing.status] ?? [allocEditing.status]
        : ['draft', 'open'];

    useEffect(() => {
        setPage(1);
    }, [periodId, sortedPrograms.length]);

    const totalPages = Math.max(1, Math.ceil(sortedPrograms.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const pagedPrograms = sortedPrograms.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    function sortedLevels(program) {
        return [...(program.levels ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id);
    }

    function openCreateProgram() {
        setEditingProgram(null);
        setProgramForm(EMPTY_PROGRAM);
        setFormError('');
        setProgramOpen(true);
    }

    function openEditProgram(program) {
        setEditingProgram(program);
        setProgramForm({
            code: program.code ?? '',
            name: program.name ?? '',
            level: program.level ?? 'college',
            is_active: !!program.is_active,
        });
        setFormError('');
        setProgramOpen(true);
    }

    function openCreateLevel(program) {
        const existing = program.levels ?? [];
        const nextSort = existing.length
            ? Math.max(...existing.map((row) => Number(row.sort_order) || 0)) + 1
            : 0;
        setLevelProgram(program);
        setEditingLevel(null);
        setLevelForm({ ...EMPTY_LEVEL, currency: 'PHP', sort_order: nextSort });
        setFormError('');
        setLevelOpen(true);
    }

    function openEditLevel(program, level) {
        setLevelProgram(program);
        setEditingLevel(level);
        setLevelForm({
            code: level.code ?? '',
            label: level.label ?? '',
            amount: level.amount === null || level.amount === undefined ? '' : String(level.amount),
            currency: String(level.currency ?? 'PHP').trim() || 'PHP',
            slots: level.slots === null || level.slots === undefined ? '' : String(level.slots),
            sort_order: level.sort_order ?? 0,
            is_active: !!level.is_active,
        });
        setFormError('');
        setLevelOpen(true);
    }

    async function submitProgram(event) {
        event.preventDefault();
        setSaving(true);
        setFormError('');
        try {
            await upsertGrantProgram({
                id: editingProgram?.id ?? null,
                period_id: periodId ? Number(periodId) : null,
                code: programForm.code.trim(),
                name: programForm.name.trim(),
                level: programForm.level,
                is_active: !!programForm.is_active,
            });
            await reloadPrograms();
            setMessage(
                editingProgram
                    ? `Grant program updated for ${periodLabel(selectedPeriod)}.`
                    : `Grant program added to ${periodLabel(selectedPeriod)}.`
            );
            setProgramOpen(false);
        } catch (saveError) {
            setFormError(rpcErrorMessage(saveError, 'Could not save the grant program. Check the values and try again.'));
        } finally {
            setSaving(false);
        }
    }

    async function submitLevel(event) {
        event.preventDefault();
        setSaving(true);
        setFormError('');
        try {
            const amountNumber = Number(levelForm.amount);
            if (levelForm.amount === '' || !Number.isFinite(amountNumber)) {
                setFormError('A grant amount is required and must be a number.');
                return;
            }
            const slotsRaw = String(levelForm.slots ?? '').trim();
            let slots = null;
            if (slotsRaw !== '') {
                const slotsNumber = Number(slotsRaw);
                if (!Number.isFinite(slotsNumber)) {
                    setFormError('Slots must be a whole number or left blank for unlimited.');
                    return;
                }
                slots = Math.trunc(slotsNumber);
            }
            await upsertGrantLevel({
                id: editingLevel?.id ?? null,
                program_id: levelProgram?.id ?? null,
                code: levelForm.code.trim(),
                label: levelForm.label.trim(),
                amount: amountNumber,
                currency: levelForm.currency.trim().toUpperCase() || 'PHP',
                slots,
                sort_order: Number.isFinite(Number(levelForm.sort_order)) ? Math.trunc(Number(levelForm.sort_order)) : 0,
                is_active: !!levelForm.is_active,
            });
            await reloadPrograms();
            setMessage(
                editingLevel
                    ? `Grant level updated under ${levelProgram?.name ?? 'program'}.`
                    : `Grant level added under ${levelProgram?.name ?? 'program'}.`
            );
            setLevelOpen(false);
        } catch (saveError) {
            setFormError(rpcErrorMessage(saveError, 'Could not save the grant level. Check the values and try again.'));
        } finally {
            setSaving(false);
        }
    }

    function openAllocModal(program, level, allocation = null) {
        if (!periodId) return;
        setAllocTarget({ program, level, periodId: Number(periodId) });
        setAllocEditing(allocation);
        setAllocForm(
            allocation
                ? {
                      totalAmount:
                          allocation.total_amount === null || allocation.total_amount === undefined
                              ? ''
                              : String(allocation.total_amount),
                      status: allocation.status,
                      notes: allocation.notes ?? '',
                  }
                : EMPTY_ALLOCATION
        );
        setAllocFormError('');
        setAllocOpen(true);
    }

    function closeAllocModal() {
        if (allocSaving) return;
        setAllocOpen(false);
        setAllocFormError('');
    }

    function allocationActionLabel(allocation) {
        if (!allocation) return 'Set allocation';
        return allocationIsActive(allocation) ? 'Edit allocation' : 'New allocation';
    }

    function openAllocationFor(program, level) {
        const allocation = allocationByLevel.get(level.id) ?? null;
        // Closed/cancelled allocations are immutable — a new allocation starts fresh.
        openAllocModal(program, level, allocation && allocationIsActive(allocation) ? allocation : null);
    }

    async function submitAllocation(event) {
        event.preventDefault();
        if (!allocTarget) return;
        const amountNumber = Number(allocForm.totalAmount);
        if (String(allocForm.totalAmount ?? '').trim() === '' || !Number.isFinite(amountNumber) || amountNumber < 0) {
            setAllocFormError('Enter a total amount of zero or greater.');
            return;
        }
        setAllocSaving(true);
        setAllocFormError('');
        try {
            await allocateGrant({
                allocationId: allocEditing?.id ?? null,
                periodId: allocTarget.periodId,
                grantLevelId: allocTarget.level.id,
                totalAmount: amountNumber,
                status: allocForm.status,
                notes: allocForm.notes,
            });
            try {
                const rows = await fetchGrantAllocations();
                setAllocations(rows ?? []);
                setAllocError('');
            } catch (loadError) {
                setAllocError(rpcErrorMessage(loadError, 'Could not refresh grant allocations.'));
            }
            setMessage(
                allocEditing
                    ? `Grant allocation updated for ${allocTarget.level.label}.`
                    : `Grant allocation recorded for ${allocTarget.level.label}.`
            );
            setAllocOpen(false);
        } catch (saveError) {
            setAllocFormError(
                rpcErrorMessage(saveError, 'Could not save the grant allocation. Check the values and try again.')
            );
        } finally {
            setAllocSaving(false);
        }
    }

    if (loadingPeriods || accessLoading) {
        return (
            <AdminLayout title="Grant Configuration" subtitle="Grant programs, amount levels and budget allocations per program period.">
                <PageSkeleton rows={4} />
            </AdminLayout>
        );
    }

    return (
        <AdminLayout
            title="Grant Configuration"
            subtitle="Grant programs, amount levels and budget allocations for each program period."
        >
            <div className="panel-table-page w-full space-y-4">
                <FormError>{periodsError}</FormError>
                <FormError>{allocError}</FormError>
                <SuccessNote>{message}</SuccessNote>

                {!canManage && <ReadOnlyNotice />}

                <InfoNotice>
                    This is the single place to manage <span className="font-bold">grant programs, award amounts, slots and
                    budget allocations</span>. Scholarship Settings only controls the global academic year, semester, deadline,
                    office hours and re-application availability. Grant programs and levels apply to the{' '}
                    <span className="font-bold">selected period only</span> and never change existing grant allocations.
                    Each grant level can hold one budget allocation (draft or open) per period; it feeds the Admin Console
                    Budget &amp; Allocation Overview. There is no delete action — deactivate a program or level instead,
                    or cancel an open allocation. Archived periods are read-only.
                </InfoNotice>

                <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                        <PeriodSelect periods={periods} value={periodId} onChange={setPeriodId} disabled={!periods.length} />
                        {editable && (
                            <PrimaryButton type="button" onClick={openCreateProgram} disabled={!periodId} className="w-full sm:w-auto">
                                <Icon path={ICONS.plus} className="h-4 w-4" /> New grant program
                            </PrimaryButton>
                        )}
                    </div>
                    {selectedPeriod && (
                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                            <span className="font-bold uppercase tracking-wide text-[10px] text-slate-400">Selected</span>
                            <span className="font-semibold text-slate-700">{periodLabel(selectedPeriod)}</span>
                            <Chip tone={selectedPeriod.status === 'open' ? 'green' : selectedPeriod.status === 'archived' ? 'gray' : selectedPeriod.status === 'closed' ? 'blue' : 'amber'}>
                                {periodStatusLabel(selectedPeriod.status)}
                            </Chip>
                            {archived && <span className="text-[11px] font-semibold text-slate-400">Archived periods cannot be modified.</span>}
                            {!archived && !canManage && (
                                <span className="text-[11px] font-semibold text-slate-400">Editing requires administrator permission.</span>
                            )}
                            {programs.length > 0 && (
                                <span className="ml-auto flex flex-wrap gap-1.5">
                                    <Chip>{programs.length} program(s)</Chip>
                                    <Chip tone="blue">{levelCount} level(s)</Chip>
                                    <Chip tone={periodAllocatedTotal > 0 ? 'green' : 'gray'}>
                                        Allocated {formatMoney(periodAllocatedTotal)}
                                    </Chip>
                                </span>
                            )}
                        </div>
                    )}
                </div>

                {!periodId ? (
                    <EmptyState
                        title="No program period selected"
                        message="Create a program period first; grant programs are configured per period."
                        icon={<Icon path={ICONS.calendar} className="h-5 w-5" />}
                    />
                ) : windowsDesktop ? (
                    rowsError && sortedPrograms.length === 0 ? (
                        <FormError>{rowsError}</FormError>
                    ) : !loadingRows && sortedPrograms.length === 0 ? (
                        <EmptyState
                            title="No grant programs for this period"
                            message={
                                editable
                                    ? 'Create a grant program for college or senior high school, then add its amount levels.'
                                    : 'No grant programs have been configured for this period yet.'
                            }
                            icon={<Icon path={ICONS.money} className="h-5 w-5" />}
                        />
                    ) : (
                        <>
                            {rowsError && <FormError>{rowsError}</FormError>}
                            <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                                {refreshingRows && <div className="ajax-loader-bar" aria-hidden="true" />}
                                <div className={`overflow-x-auto transition-opacity duration-200 ${refreshingRows ? 'pointer-events-none opacity-60 delay-150' : ''}`}>
                                    <table className="data-table w-full text-sm">
                                        <thead>
                                            <tr className="border-b border-slate-200 bg-slate-50">
                                                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Grant program</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Grant level</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Amount</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Slots</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Order</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Status</th>
                                                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Budget allocation</th>
                                                <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-500">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {sortedPrograms.length === 0 ? (
                                                <tr>
                                                    <td colSpan={8} data-label="" className="px-5 py-10 text-center text-xs text-slate-500">
                                                        Loading grant programs…
                                                    </td>
                                                </tr>
                                            ) : pagedPrograms.map((program) => {
                                            const levels = sortedLevels(program);
                                            const programCell = (
                                                <td
                                                    data-label="Grant program"
                                                    rowSpan={Math.max(levels.length, 1)}
                                                    className={`min-w-[220px] border-r border-slate-100 px-5 py-3 align-top ${program.is_active ? '' : 'opacity-75'}`}
                                                >
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <Chip tone={program.is_active ? 'green' : 'gray'}>{program.is_active ? 'Active' : 'Inactive'}</Chip>
                                                        <Chip tone="blue">{LEVEL_LABEL[program.level] ?? 'Other level'}</Chip>
                                                    </div>
                                                    <p className="mt-2 font-semibold text-slate-800">{program.name}</p>
                                                    {editable && (
                                                        <div className="mt-2.5 flex flex-wrap gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => openEditProgram(program)}
                                                                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                                            >
                                                                <Icon path={ICONS.edit} className="h-3.5 w-3.5" /> Edit program
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => openCreateLevel(program)}
                                                                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#0E254B] bg-[#0E254B] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#143D73]"
                                                            >
                                                                <Icon path={ICONS.plus} className="h-3.5 w-3.5" /> Add level
                                                            </button>
                                                        </div>
                                                    )}
                                                </td>
                                            );
                                            if (levels.length === 0) {
                                                return (
                                                    <tr key={program.id} className="transition-colors hover:bg-slate-50">
                                                        {programCell}
                                                        <td colSpan={7} className="px-5 py-3 text-xs text-slate-400">
                                                            No grant levels yet for this program.
                                                            {!editable && (archived ? ' Archived period — read-only.' : ' Editing requires administrator permission.')}
                                                        </td>
                                                    </tr>
                                                );
                                            }
                                            return (
                                                <Fragment key={program.id}>
                                                    {levels.map((level, index) => {
                                                        const allocation = allocationByLevel.get(level.id) ?? null;
                                                        const allocationMeta = allocation
                                                            ? ALLOCATION_STATUS[allocation.status] ?? { label: 'Recorded', tone: 'slate' }
                                                            : null;
                                                        return (
                                                        <tr key={level.id} className={`transition-colors hover:bg-slate-50 ${level.is_active ? '' : 'opacity-75'}`}>
                                                            {index === 0 && programCell}
                                                            <td data-label="Grant level" className="px-5 py-3 align-top">
                                                                <p className="font-semibold text-slate-800">{level.label}</p>
                                                            </td>
                                                            <td data-label="Amount" className="whitespace-nowrap px-5 py-3 align-top">
                                                                <span className="font-bold tabular-nums text-[#0E254B]">{formatAmount(level.amount, level.currency)}</span>
                                                            </td>
                                                            <td data-label="Slots" className="whitespace-nowrap px-5 py-3 align-top text-xs">
                                                                {level.slots === null || level.slots === undefined ? 'Unlimited slots' : `${level.slots} slot${level.slots === 1 ? '' : 's'}`}
                                                            </td>
                                                            <td data-label="Order" className="px-5 py-3 align-top font-mono text-xs text-slate-500">#{level.sort_order ?? 0}</td>
                                                            <td data-label="Status" className="px-5 py-3 align-top">
                                                                <Chip tone={level.is_active ? 'green' : 'gray'}>{level.is_active ? 'Active' : 'Inactive'}</Chip>
                                                            </td>
                                                            <td data-label="Budget allocation" className="px-5 py-3 align-top">
                                                                {allocation ? (
                                                                    <div className="min-w-[130px]">
                                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                                            <Chip tone={allocationMeta.tone}>{allocationMeta.label}</Chip>
                                                                        </div>
                                                                        <p className="mt-1 text-xs font-bold tabular-nums text-[#0E254B]">
                                                                            {formatAmount(allocation.total_amount, allocation.currency)}
                                                                        </p>
                                                                        {allocation.notes && (
                                                                            <p className="mt-0.5 max-w-[200px] truncate text-[11px] text-slate-400" title={allocation.notes}>
                                                                                {allocation.notes}
                                                                            </p>
                                                                        )}
                                                                    </div>
                                                                ) : (
                                                                    <span className="text-xs font-semibold text-slate-400">Not allocated</span>
                                                                )}
                                                            </td>
                                                            <td data-label="Actions" className="px-5 py-3 text-right align-top">
                                                                {editable ? (
                                                                    <div className="flex flex-wrap justify-end gap-2">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => openAllocationFor(program, level)}
                                                                            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                                                        >
                                                                            <Icon path={ICONS.money} className="h-3.5 w-3.5" /> {allocationActionLabel(allocation)}
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => openEditLevel(program, level)}
                                                                            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                                                        >
                                                                            <Icon path={ICONS.edit} className="h-3.5 w-3.5" /> Edit level
                                                                        </button>
                                                                    </div>
                                                                ) : (
                                                                    <span className="text-[11px] font-semibold text-slate-400">—</span>
                                                                )}
                                                            </td>
                                                        </tr>
                                                        );
                                                    })}
                                                </Fragment>
                                            );
                                        })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                            {sortedPrograms.length > 0 && (
                                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                                    <Pagination
                                        page={currentPage}
                                        pageSize={PAGE_SIZE}
                                        total={sortedPrograms.length}
                                        onPageChange={setPage}
                                        noun="grant program"
                                        extra={`${levelCount} level(s) configured`}
                                    />
                                </div>
                            )}
                        </>
                    )
                ) : loadingRows ? (
                    <PageSkeleton variant="list" rows={3} />
                ) : rowsError ? (
                    <FormError>{rowsError}</FormError>
                ) : sortedPrograms.length === 0 ? (
                    <EmptyState
                        title="No grant programs for this period"
                        message={
                            editable
                                ? 'Create a grant program for college or senior high school, then add its amount levels.'
                                : 'No grant programs have been configured for this period yet.'
                        }
                        icon={<Icon path={ICONS.money} className="h-5 w-5" />}
                    />
                ) : (
                    <>
                        <div className="space-y-4">
                            {pagedPrograms.map((program) => {
                            const levels = sortedLevels(program);
                            return (
                                <section key={program.id} className={`rounded-2xl border border-slate-200 bg-white shadow-sm ${program.is_active ? '' : 'opacity-80'}`}>
                                    <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:px-5">
                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <Chip tone={program.is_active ? 'green' : 'gray'}>{program.is_active ? 'Active' : 'Inactive'}</Chip>
                                                <Chip tone="blue">{LEVEL_LABEL[program.level] ?? 'Other level'}</Chip>
                                            </div>
                                            <h3 className="mt-2 text-base font-extrabold leading-snug text-[#0E254B]">{program.name}</h3>
                                        </div>
                                        {editable && (
                                            <div className="flex shrink-0 flex-wrap gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => openEditProgram(program)}
                                                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                                >
                                                    <Icon path={ICONS.edit} className="h-3.5 w-3.5" /> Edit program
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => openCreateLevel(program)}
                                                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#0E254B] bg-[#0E254B] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#143D73]"
                                                >
                                                    <Icon path={ICONS.plus} className="h-3.5 w-3.5" /> Add level
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    <div className="p-4 sm:p-5">
                                        {levels.length === 0 ? (
                                            <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-6 text-center text-xs text-slate-400">
                                                No grant levels yet for this program.
                                                {!editable && (archived ? ' Archived period — read-only.' : ' Editing requires administrator permission.')}
                                            </p>
                                        ) : (
                                            <ul className="space-y-2.5">
                                                {levels.map((level) => {
                                                    const allocation = allocationByLevel.get(level.id) ?? null;
                                                    const allocationMeta = allocation
                                                        ? ALLOCATION_STATUS[allocation.status] ?? { label: 'Recorded', tone: 'slate' }
                                                        : null;
                                                    return (
                                                    <li
                                                        key={level.id}
                                                        className={`flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3 sm:flex-row sm:items-center sm:justify-between ${level.is_active ? '' : 'opacity-75'}`}
                                                    >
                                                        <div className="min-w-0">
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                <span className="text-sm font-bold text-slate-800">{level.label}</span>
                                                                <Chip tone={level.is_active ? 'green' : 'gray'}>{level.is_active ? 'Active' : 'Inactive'}</Chip>
                                                            </div>
                                                            <p className="mt-1 text-xs text-slate-500">
                                                                <span className="font-bold text-[#0E254B]">{formatAmount(level.amount, level.currency)}</span>
                                                                <span className="mx-1.5 text-slate-300">·</span>
                                                                {level.slots === null || level.slots === undefined ? 'Unlimited slots' : `${level.slots} slot${level.slots === 1 ? '' : 's'}`}
                                                                <span className="mx-1.5 text-slate-300">·</span>
                                                                Order #{level.sort_order ?? 0}
                                                            </p>
                                                            <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                                                                <span className="font-semibold text-slate-600">Budget allocation:</span>
                                                                {allocation ? (
                                                                    <>
                                                                        <Chip tone={allocationMeta.tone}>{allocationMeta.label}</Chip>
                                                                        <span className="font-bold tabular-nums text-[#0E254B]">
                                                                            {formatAmount(allocation.total_amount, allocation.currency)}
                                                                        </span>
                                                                    </>
                                                                ) : (
                                                                    <span className="font-semibold text-slate-400">Not allocated</span>
                                                                )}
                                                            </p>
                                                        </div>
                                                        {editable && (
                                                            <div className="flex shrink-0 flex-wrap gap-2">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openAllocationFor(program, level)}
                                                                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                                                >
                                                                    <Icon path={ICONS.money} className="h-3.5 w-3.5" /> {allocationActionLabel(allocation)}
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openEditLevel(program, level)}
                                                                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                                                >
                                                                    <Icon path={ICONS.edit} className="h-3.5 w-3.5" /> Edit level
                                                                </button>
                                                            </div>
                                                        )}
                                                    </li>
                                                    );
                                                })}
                                            </ul>
                                        )}
                                        {!editable && (
                                            <p className="mt-3 text-[11px] font-semibold text-slate-400">
                                                {archived ? 'Archived period — read-only.' : 'Read-only — administrator permission required to edit.'}
                                            </p>
                                        )}
                                    </div>
                                </section>
                            );
                        })}
                        </div>

                        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                            <Pagination
                                page={currentPage}
                                pageSize={PAGE_SIZE}
                                total={sortedPrograms.length}
                                onPageChange={setPage}
                                noun="grant program"
                                extra={`${levelCount} level(s) configured`}
                            />
                        </div>
                    </>
                )}
            </div>

            <Modal
                open={programOpen && editable}
                onClose={() => setProgramOpen(false)}
                title={editingProgram ? 'Edit grant program' : 'New grant program'}
                subtitle={`Applies to ${periodLabel(selectedPeriod)} only.`}
                maxWidth="max-w-lg"
            >
                <form onSubmit={submitProgram} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field label="Program code" required hint="Short reference, e.g. college">
                            <TextInput
                                value={programForm.code}
                                onChange={(event) => setProgramForm((prev) => ({ ...prev, code: event.target.value }))}
                                placeholder="e.g. college"
                                maxLength={64}
                                required
                            />
                        </Field>
                        <Field label="Level" required>
                            <Select
                                value={programForm.level}
                                onChange={(event) => setProgramForm((prev) => ({ ...prev, level: event.target.value }))}
                            >
                                {LEVELS.map((item) => (
                                    <option key={item.value} value={item.value}>{item.label}</option>
                                ))}
                            </Select>
                        </Field>
                    </div>

                    <Field label="Name" required hint={`${programForm.name.length}/200`}>
                        <TextInput
                            value={programForm.name}
                            onChange={(event) => setProgramForm((prev) => ({ ...prev, name: event.target.value }))}
                            placeholder="e.g. College Scholarship Grant"
                            maxLength={200}
                            required
                        />
                    </Field>

                    <ToggleRow
                        label="Active"
                        hint="Inactive programs stay stored but are not offered for new awards."
                        checked={programForm.is_active}
                        onChange={(value) => setProgramForm((prev) => ({ ...prev, is_active: value }))}
                    />

                    <FormError>{formError}</FormError>

                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <SecondaryButton type="button" onClick={() => setProgramOpen(false)}>Cancel</SecondaryButton>
                        <PrimaryButton type="submit" disabled={saving}>
                            {saving ? 'Saving…' : editingProgram ? 'Save changes' : 'Create program'}
                        </PrimaryButton>
                    </div>
                </form>
            </Modal>

            <Modal
                open={levelOpen && editable}
                onClose={() => setLevelOpen(false)}
                title={editingLevel ? 'Edit grant level' : 'Add grant level'}
                subtitle={levelProgram ? `${levelProgram.name} · ${periodLabel(selectedPeriod)}` : periodLabel(selectedPeriod)}
                maxWidth="max-w-lg"
            >
                <form onSubmit={submitLevel} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field label="Level code" required hint="Short reference, unique within the program">
                            <TextInput
                                value={levelForm.code}
                                onChange={(event) => setLevelForm((prev) => ({ ...prev, code: event.target.value }))}
                                placeholder="e.g. standard"
                                maxLength={64}
                                required
                            />
                        </Field>
                        <Field label="Label" required hint={`${levelForm.label.length}/200`}>
                            <TextInput
                                value={levelForm.label}
                                onChange={(event) => setLevelForm((prev) => ({ ...prev, label: event.target.value }))}
                                placeholder="e.g. Standard grant"
                                maxLength={200}
                                required
                            />
                        </Field>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_7rem]">
                        <Field label="Amount" required hint="Per semester benefit">
                            <TextInput
                                type="number"
                                min="0"
                                step="0.01"
                                value={levelForm.amount}
                                onChange={(event) => setLevelForm((prev) => ({ ...prev, amount: event.target.value }))}
                                placeholder="0.00"
                                required
                            />
                        </Field>
                        <Field label="Currency" required hint="3-letter code">
                            <TextInput
                                value={levelForm.currency}
                                onChange={(event) => setLevelForm((prev) => ({ ...prev, currency: event.target.value.toUpperCase().slice(0, 3) }))}
                                placeholder="PHP"
                                maxLength={3}
                                className="font-mono uppercase"
                                required
                            />
                        </Field>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field label="Slots" hint="Blank = unlimited">
                            <TextInput
                                type="number"
                                min="0"
                                step="1"
                                value={levelForm.slots}
                                onChange={(event) => setLevelForm((prev) => ({ ...prev, slots: event.target.value }))}
                                placeholder="Unlimited"
                            />
                        </Field>
                        <Field label="Sort order" hint="Lower numbers appear first">
                            <TextInput
                                type="number"
                                step="1"
                                value={levelForm.sort_order}
                                onChange={(event) => setLevelForm((prev) => ({ ...prev, sort_order: event.target.value }))}
                            />
                        </Field>
                    </div>
                    <p className="-mt-2 text-[11px] leading-relaxed text-slate-400">
                        Clearing slots stores “no slot limit”; existing allocations keep their recorded amounts.
                    </p>

                    <ToggleRow
                        label="Active"
                        hint="Inactive levels stay stored but are not offered for new awards."
                        checked={levelForm.is_active}
                        onChange={(value) => setLevelForm((prev) => ({ ...prev, is_active: value }))}
                    />

                    <FormError>{formError}</FormError>

                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <SecondaryButton type="button" onClick={() => setLevelOpen(false)}>Cancel</SecondaryButton>
                        <PrimaryButton type="submit" disabled={saving}>
                            {saving ? 'Saving…' : editingLevel ? 'Save changes' : 'Add level'}
                        </PrimaryButton>
                    </div>
                </form>
            </Modal>

            <Modal
                open={allocOpen && editable}
                onClose={closeAllocModal}
                title={allocEditing ? 'Edit grant allocation' : 'Set grant allocation'}
                subtitle={
                    allocTarget
                        ? `${allocTarget.program?.name ?? 'Grant program'} · ${allocTarget.level?.label ?? 'Grant level'} · ${periodLabel(selectedPeriod)}`
                        : periodLabel(selectedPeriod)
                }
                maxWidth="max-w-lg"
            >
                <form onSubmit={submitAllocation} className="space-y-4">
                    {allocTarget && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-xs leading-relaxed text-slate-600">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <Chip tone="blue">{LEVEL_LABEL[allocTarget.program?.level] ?? 'Other level'}</Chip>
                                <span className="font-bold text-slate-800">{allocTarget.level?.label}</span>
                            </div>
                            <p className="mt-1.5">
                                Award amount{' '}
                                <span className="font-bold text-[#0E254B]">
                                    {formatAmount(allocTarget.level?.amount, allocTarget.level?.currency)}
                                </span>{' '}
                                per scholar. The allocation records the total budget for this grant level and feeds the Admin
                                Console Budget &amp; Allocation Overview.
                            </p>
                        </div>
                    )}

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <Field label="Total amount (PHP)" required hint="Required for an open allocation">
                            <TextInput
                                type="number"
                                min="0"
                                step="0.01"
                                inputMode="decimal"
                                value={allocForm.totalAmount}
                                onChange={(event) => setAllocForm((prev) => ({ ...prev, totalAmount: event.target.value }))}
                                placeholder="0.00"
                                className="tabular-nums"
                                required
                            />
                        </Field>
                        <Field
                            label="Status"
                            required
                            hint={
                                allocEditing
                                    ? `Current: ${ALLOCATION_STATUS[allocEditing.status]?.label ?? 'Recorded'}`
                                    : 'New allocations start as draft or open'
                            }
                        >
                            <Select
                                value={allocForm.status}
                                onChange={(event) => setAllocForm((prev) => ({ ...prev, status: event.target.value }))}
                            >
                                {allocStatusChoices.map((status) => (
                                    <option key={status} value={status}>
                                        {ALLOCATION_STATUS[status]?.label ?? 'Recorded'}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                    </div>
                    <p className="-mt-2 text-[11px] leading-relaxed text-slate-400">
                        Draft → open or cancelled; open → closed or cancelled. Closed and cancelled allocations are immutable —
                        set a new allocation for the next period.
                    </p>

                    <Field label="Notes (optional)" hint={`${allocForm.notes.length}/300`}>
                        <Textarea
                            rows={3}
                            maxLength={300}
                            value={allocForm.notes}
                            onChange={(event) => setAllocForm((prev) => ({ ...prev, notes: event.target.value }))}
                            placeholder="Funding source, ordinance, or remarks…"
                        />
                    </Field>

                    <FormError>{allocFormError}</FormError>

                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <SecondaryButton type="button" onClick={closeAllocModal} disabled={allocSaving}>
                            Cancel
                        </SecondaryButton>
                        <PrimaryButton type="submit" disabled={allocSaving}>
                            {allocSaving ? 'Saving…' : allocEditing ? 'Save changes' : 'Record allocation'}
                        </PrimaryButton>
                    </div>
                </form>
            </Modal>
        </AdminLayout>
    );
}
