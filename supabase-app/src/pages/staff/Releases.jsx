import { useCallback, useEffect, useMemo, useState } from 'react';
import StaffLayout from '@/layouts/StaffLayout';
import {
    allocateGrant,
    fetchBeneficiaries,
    fetchGrantAllocations,
    fetchGrantPrograms,
    fetchProgramPeriods,
    fetchScholarshipReleasesDetailed,
    recordGrantRelease,
    rpcErrorMessage,
    transitionGrantRelease,
} from '@/lib/data';
import { formatDate, formatMoney } from '@/lib/format';
import { useRouteSearch } from '@/lib/useRouteSearch';
import { Icon, ICONS } from '@/components/icons';
import { RecordCard } from '@/components/RecordCard';
import { EmptyState, StatusChip } from '@/components/ui';
import Modal from '@/components/Modal';
import PageSkeleton from '@/components/PageSkeleton';
import Pagination from '@/components/Pagination';
import { Field, FormError, PrimaryButton, SecondaryButton, Select, SuccessNote, Textarea } from '@/components/Form';
import { useStaffCapabilities } from './useCapabilities';

const PAGE_SIZE = 12;
const TODAY = () => new Date().toISOString().slice(0, 10);

const CARD = 'rounded-xl border border-[#DDE3EC] bg-white shadow-[0_1px_2px_rgba(16,41,79,0.04)]';

const ALLOCATION_STATUS = {
    draft: { label: 'Draft', cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
    open: { label: 'Open', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    closed: { label: 'Closed', cls: 'bg-sky-50 text-sky-700 ring-sky-200' },
    cancelled: { label: 'Cancelled', cls: 'bg-red-50 text-red-700 ring-red-200' },
};

const RELEASE_STATUS = {
    scheduled: { label: 'Scheduled', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
    released: { label: 'Released', cls: 'bg-sky-50 text-sky-700 ring-sky-200' },
    claimed: { label: 'Claimed', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    cancelled: { label: 'Cancelled', cls: 'bg-red-50 text-red-700 ring-red-200' },
};

// allocate_grant allows: draft → open|cancelled, open → closed|cancelled;
// closed and cancelled allocations are immutable.
const ALLOCATION_MOVES = {
    draft: ['draft', 'open', 'cancelled'],
    open: ['open', 'closed', 'cancelled'],
    closed: ['closed'],
    cancelled: ['cancelled'],
};

const LEVEL_LABELS = { college: 'College', shs: 'SHS' };

const BTN = 'inline-flex items-center justify-center rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60';
const BTN_PRIMARY = `${BTN} bg-[#0E254B] text-white hover:bg-[#143D73]`;
const BTN_OUTLINE = `${BTN} border border-slate-300 bg-white text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]`;
const BTN_DANGER = `${BTN} border border-red-200 bg-white text-red-600 hover:border-red-400 hover:bg-red-50`;

function levelLabel(level) {
    if (!level) return 'Not set';
    return LEVEL_LABELS[level] ?? level;
}

function periodText(period, fallbackYear, fallbackSemester) {
    const year = period?.academic_year ?? fallbackYear ?? '';
    const semester = period?.semester ?? fallbackSemester ?? '';
    return [year, semester].filter(Boolean).join(' · ') || 'No period';
}

function MetricCard({ label, value, icon, iconCls = 'text-[#718096]' }) {
    return (
        <div className={`${CARD} flex min-h-[88px] flex-col justify-between px-4 py-3.5 sm:min-h-[96px]`}>
            <div className="flex items-start justify-between gap-2">
                <p className="text-[11.5px] font-semibold leading-snug text-[#718096]">{label}</p>
                <Icon path={icon} className={`mt-0.5 h-4 w-4 shrink-0 ${iconCls}`} />
            </div>
            <p className="mt-2 text-[19px] font-bold leading-none tracking-tight text-[#10294F] tabular-nums sm:text-[21px]">{value}</p>
        </div>
    );
}

function sumAmount(rows) {
    return rows.reduce((total, row) => total + Number(row.amount ?? 0), 0);
}

export default function Releases() {
    const { loading: capabilitiesLoading, can } = useStaffCapabilities();
    const canManage = can('release.manage');

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [tab, setTab] = useState('releases');

    const [periods, setPeriods] = useState([]);
    const [programs, setPrograms] = useState([]);
    const [allocations, setAllocations] = useState([]);
    const [releases, setReleases] = useState([]);
    const [beneficiaries, setBeneficiaries] = useState([]);

    // Filters
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [allocSearch, setAllocSearch] = useState('');
    const [allocPeriod, setAllocPeriod] = useState('');
    const [allocStatus, setAllocStatus] = useState('');
    const [relSearch, setRelSearch] = useState('');
    const [relPeriod, setRelPeriod] = useState('');
    const [relStatus, setRelStatus] = useState('');
    const [relLevel, setRelLevel] = useState('');
    useRouteSearch((term, seed) => {
        if (seed.tab === 'allocations') {
            setTab('allocations');
            setAllocSearch(term);
        } else {
            setTab('releases');
            setRelSearch(term);
        }
    });
    const [allocPage, setAllocPage] = useState(1);
    const [relPage, setRelPage] = useState(1);

    // Allocation form modal
    const [allocModalOpen, setAllocModalOpen] = useState(false);
    const [allocEditing, setAllocEditing] = useState(null);
    const [allocForm, setAllocForm] = useState({ periodId: '', grantLevelId: '', totalAmount: '', status: 'open', notes: '' });
    const [allocSaving, setAllocSaving] = useState(false);
    const [allocError, setAllocError] = useState('');

    // Record release modal
    const [releaseOpen, setReleaseOpen] = useState(false);
    const [relBeneficiaryId, setRelBeneficiaryId] = useState('');
    const [relAllocationId, setRelAllocationId] = useState('');
    const [relAmount, setRelAmount] = useState('');
    const [relFormStatus, setRelFormStatus] = useState('scheduled');
    const [relDate, setRelDate] = useState(TODAY());
    const [relNotes, setRelNotes] = useState('');
    const [relSaving, setRelSaving] = useState(false);
    const [relError, setRelError] = useState('');

    // Transition state + cancel modal
    const [transitioning, setTransitioning] = useState(null);
    const [cancelRelease, setCancelRelease] = useState(null);
    const [cancelReason, setCancelReason] = useState('');
    const [cancelError, setCancelError] = useState('');
    const [cancelBusy, setCancelBusy] = useState(false);

    const load = useCallback(async () => {
        const [periodRows, programRows, allocationRows, releaseRows, beneficiaryRows] = await Promise.all([
            fetchProgramPeriods(),
            fetchGrantPrograms(),
            fetchGrantAllocations(),
            fetchScholarshipReleasesDetailed(),
            fetchBeneficiaries(),
        ]);
        setPeriods(periodRows ?? []);
        setPrograms(programRows ?? []);
        setAllocations(allocationRows ?? []);
        setReleases(releaseRows ?? []);
        setBeneficiaries(beneficiaryRows ?? []);
    }, []);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                await load();
            } catch (loadError) {
                if (active) setError(loadError.message ?? 'Could not load grant allocations and releases.');
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, [load]);

    useEffect(() => {
        setAllocPage(1);
    }, [allocSearch, allocPeriod, allocStatus, tab]);

    useEffect(() => {
        setRelPage(1);
    }, [relSearch, relPeriod, relStatus, relLevel, tab]);

    // Grant level catalogue keyed by grant_levels.id.
    const levelById = useMemo(() => {
        const map = new Map();
        (programs ?? []).forEach((program) => {
            [...(program.levels ?? [])]
                .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id)
                .forEach((level) => {
                    map.set(level.id, {
                        id: level.id,
                        code: level.code,
                        label: level.label,
                        level: program.level ?? level.level ?? null,
                        amount: level.amount,
                        is_active: level.is_active !== false,
                        programId: program.id,
                        programName: program.name,
                        programActive: program.is_active !== false,
                        periodId: program.period_id,
                    });
                });
        });
        return map;
    }, [programs]);

    const levelText = useCallback(
        (allocation) => {
            const level = allocation?.grant_level_id ? levelById.get(allocation.grant_level_id) : null;
            return level?.label ?? allocation?.grant_level?.label ?? '—';
        },
        [levelById]
    );

    const levelKind = useCallback(
        (allocation) => {
            const level = allocation?.grant_level_id ? levelById.get(allocation.grant_level_id) : null;
            return level?.level ?? allocation?.grant_level?.program?.level ?? allocation?.grant_level?.level ?? allocation?.beneficiary?.level ?? null;
        },
        [levelById]
    );

    const programNameText = useCallback(
        (allocation) => {
            const level = allocation?.grant_level_id ? levelById.get(allocation.grant_level_id) : null;
            return level?.programName ?? '—';
        },
        [levelById]
    );

    // Sum of non-cancelled releases charged to each allocation.
    const chargedByAllocation = useMemo(() => {
        const map = new Map();
        releases.forEach((release) => {
            if (!release.grant_allocation_id || release.status === 'cancelled') return;
            map.set(release.grant_allocation_id, (map.get(release.grant_allocation_id) ?? 0) + Number(release.amount ?? 0));
        });
        return map;
    }, [releases]);

    const remainingFor = useCallback(
        (allocation) => Number(allocation?.total_amount ?? 0) - (chargedByAllocation.get(allocation?.id) ?? 0),
        [chargedByAllocation]
    );

    const allocScoped = useMemo(
        () => allocations.filter((row) => !allocPeriod || String(row.period_id ?? '') === allocPeriod),
        [allocations, allocPeriod]
    );

    const filteredAllocations = useMemo(() => {
        const needle = allocSearch.trim().toLowerCase();
        return allocations.filter((row) => {
            if (allocPeriod && String(row.period_id ?? '') !== allocPeriod) return false;
            if (allocStatus && row.status !== allocStatus) return false;
            if (!needle) return true;
            const haystack = [
                levelText(row),
                programNameText(row),
                periodText(row.period),
                row.notes,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return haystack.includes(needle);
        });
    }, [allocations, allocPeriod, allocStatus, allocSearch, levelText, programNameText]);

    const relPeriodScoped = useMemo(
        () => releases.filter((row) => !relPeriod || String(row.period_id ?? '') === relPeriod),
        [releases, relPeriod]
    );

    const filteredReleases = useMemo(() => {
        const needle = relSearch.trim().toLowerCase();
        return releases.filter((row) => {
            if (relPeriod && String(row.period_id ?? '') !== relPeriod) return false;
            if (relStatus && row.status !== relStatus) return false;
            if (relLevel && (row.beneficiary?.level ?? row.grant_level?.program?.level ?? row.grant_level?.level ?? '') !== relLevel) return false;
            if (!needle) return true;
            const haystack = [
                row.student?.full_name,
                row.student?.student_id_no,
                row.application?.reference_no,
                row.notes,
                row.cancel_reason,
                row.school_year,
                row.semester,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return haystack.includes(needle);
        });
    }, [releases, relPeriod, relStatus, relLevel, relSearch]);

    const allocStats = useMemo(() => {
        const active = allocScoped.filter((row) => row.status !== 'cancelled');
        const totalAllocated = active.reduce((total, row) => total + Number(row.total_amount ?? 0), 0);
        const charged = active.reduce((total, row) => total + (chargedByAllocation.get(row.id) ?? 0), 0);
        return {
            totalAllocated,
            charged,
            remaining: Math.max(totalAllocated - charged, 0),
            open: allocScoped.filter((row) => row.status === 'open').length,
        };
    }, [allocScoped, chargedByAllocation]);

    const relStats = useMemo(
        () => ({
            scheduled: sumAmount(relPeriodScoped.filter((row) => row.status === 'scheduled')),
            released: sumAmount(relPeriodScoped.filter((row) => row.status === 'released')),
            claimed: sumAmount(relPeriodScoped.filter((row) => row.status === 'claimed')),
            cancelled: sumAmount(relPeriodScoped.filter((row) => row.status === 'cancelled')),
        }),
        [relPeriodScoped]
    );

    const activeBeneficiaries = useMemo(
        () =>
            beneficiaries
                .filter((row) => row.status === 'active')
                .sort((a, b) => (a.student?.full_name ?? '').localeCompare(b.student?.full_name ?? '')),
        [beneficiaries]
    );

    const selectedBeneficiary = activeBeneficiaries.find((row) => String(row.id) === relBeneficiaryId) ?? null;

    const releaseAllocationOptions = useMemo(() => {
        if (!selectedBeneficiary) return [];
        return allocations.filter(
            (alloc) =>
                alloc.status === 'open' &&
                (alloc.period_id ?? null) === (selectedBeneficiary.period_id ?? null) &&
                (!selectedBeneficiary.level || !levelKind(alloc) || levelKind(alloc) === selectedBeneficiary.level)
        );
    }, [allocations, selectedBeneficiary, levelKind]);

    const formLevelOptions = useMemo(() => {
        if (!allocForm.periodId) return [];
        return programs
            .filter((program) => String(program.period_id) === String(allocForm.periodId))
            .flatMap((program) =>
                [...(program.levels ?? [])]
                    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id)
                    .map((level) => ({
                        id: level.id,
                        label: `${program.name} — ${level.label} (${formatMoney(level.amount)})${
                            program.is_active === false || level.is_active === false ? ' · inactive' : ''
                        }`,
                    }))
            );
    }, [programs, allocForm.periodId]);

    const activeFilters = tab === 'allocations'
        ? [allocPeriod, allocStatus].filter(Boolean).length
        : [relPeriod, relStatus, relLevel].filter(Boolean).length;
    const searchValue = tab === 'allocations' ? allocSearch : relSearch;
    const setSearchValue = tab === 'allocations' ? setAllocSearch : setRelSearch;

    const allocTotalPages = Math.max(1, Math.ceil(filteredAllocations.length / PAGE_SIZE));
    const allocCurrentPage = Math.min(allocPage, allocTotalPages);
    const visibleAllocations = filteredAllocations.slice((allocCurrentPage - 1) * PAGE_SIZE, allocCurrentPage * PAGE_SIZE);
    const relTotalPages = Math.max(1, Math.ceil(filteredReleases.length / PAGE_SIZE));
    const relCurrentPage = Math.min(relPage, relTotalPages);
    const visibleReleases = filteredReleases.slice((relCurrentPage - 1) * PAGE_SIZE, relCurrentPage * PAGE_SIZE);

    // ── Allocation actions ──────────────────────────────────────────────────

    function openAllocModal(allocation = null) {
        setAllocError('');
        if (allocation) {
            setAllocEditing(allocation);
            setAllocForm({
                periodId: String(allocation.period_id ?? ''),
                grantLevelId: String(allocation.grant_level_id ?? ''),
                totalAmount: String(allocation.total_amount ?? ''),
                status: allocation.status,
                notes: allocation.notes ?? '',
            });
        } else {
            const defaultPeriod =
                periods.find((period) => period.status === 'open') ?? periods.find((period) => period.status !== 'archived');
            setAllocEditing(null);
            setAllocForm({
                periodId: defaultPeriod ? String(defaultPeriod.id) : '',
                grantLevelId: '',
                totalAmount: '',
                status: 'open',
                notes: '',
            });
        }
        setAllocModalOpen(true);
    }

    function closeAllocModal() {
        if (allocSaving) return;
        setAllocModalOpen(false);
        setAllocError('');
    }

    async function submitAllocation(event) {
        event.preventDefault();
        if (!canManage) {
            setAllocError('You do not have permission to manage grant allocations.');
            return;
        }
        if (!allocForm.periodId) {
            setAllocError('Select a program period.');
            return;
        }
        if (!allocForm.grantLevelId) {
            setAllocError('Select a grant level.');
            return;
        }
        const amount = Number(allocForm.totalAmount);
        if (allocForm.totalAmount === '' || Number.isNaN(amount) || amount < 0) {
            setAllocError('Enter a total amount of zero or greater.');
            return;
        }
        setAllocSaving(true);
        setAllocError('');
        setMessage('');
        try {
            await allocateGrant({
                allocationId: allocEditing?.id ?? null,
                periodId: Number(allocForm.periodId),
                grantLevelId: Number(allocForm.grantLevelId),
                totalAmount: amount,
                status: allocForm.status,
                notes: allocForm.notes,
            });
            setAllocModalOpen(false);
            setMessage(allocEditing ? 'Grant allocation updated.' : 'Grant allocation created.');
            await load();
        } catch (saveError) {
            setAllocError(rpcErrorMessage(saveError, 'Could not save the grant allocation.'));
            await load().catch(() => {});
        } finally {
            setAllocSaving(false);
        }
    }

    // ── Release actions ─────────────────────────────────────────────────────

    function defaultGrantAmount(beneficiary) {
        if (!beneficiary) return null;
        const periodPrograms = programs
            .filter((program) => (program.period_id ?? null) === (beneficiary.period_id ?? null) && program.is_active !== false)
            .sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
        const matching = beneficiary.level
            ? periodPrograms.find((program) => program.level === beneficiary.level)
            : periodPrograms[0];
        const program = matching ?? periodPrograms[0];
        if (!program) return null;
        const levels = [...(program.levels ?? [])]
            .filter((level) => level.is_active !== false)
            .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id);
        const level = levels[0];
        return level ? Number(level.amount) : null;
    }

    function openReleaseModal() {
        setRelBeneficiaryId('');
        setRelAllocationId('');
        setRelAmount('');
        setRelFormStatus('scheduled');
        setRelDate(TODAY());
        setRelNotes('');
        setRelError('');
        setReleaseOpen(true);
    }

    function closeReleaseModal() {
        if (relSaving) return;
        setReleaseOpen(false);
        setRelError('');
    }

    function handleReleaseBeneficiaryChange(value) {
        setRelBeneficiaryId(value);
        setRelAllocationId('');
        const beneficiary = activeBeneficiaries.find((row) => String(row.id) === value) ?? null;
        const fallback = defaultGrantAmount(beneficiary);
        setRelAmount(fallback === null ? '' : String(fallback));
    }

    function handleReleaseAllocationChange(value) {
        setRelAllocationId(value);
        if (!value) {
            const fallback = defaultGrantAmount(selectedBeneficiary);
            setRelAmount(fallback === null ? relAmount : String(fallback));
            return;
        }
        const allocation = allocations.find((row) => String(row.id) === value) ?? null;
        const level = allocation?.grant_level_id ? levelById.get(allocation.grant_level_id) : null;
        if (level && level.amount !== null && level.amount !== undefined) {
            setRelAmount(String(level.amount));
        }
    }

    async function submitRelease(event) {
        event.preventDefault();
        if (!canManage) {
            setRelError('You do not have permission to record grant releases.');
            return;
        }
        if (!relBeneficiaryId) {
            setRelError('Select an active beneficiary.');
            return;
        }
        const amount = Number(relAmount);
        if (relAmount === '' || Number.isNaN(amount) || amount < 0) {
            setRelError('Enter an amount of zero or greater.');
            return;
        }
        setRelSaving(true);
        setRelError('');
        setMessage('');
        try {
            await recordGrantRelease({
                beneficiaryId: Number(relBeneficiaryId),
                grantAllocationId: relAllocationId ? Number(relAllocationId) : null,
                amount,
                status: relFormStatus,
                releaseDate: relDate || null,
                notes: relNotes,
            });
            setReleaseOpen(false);
            setMessage(
                `Grant release ${relFormStatus === 'scheduled' ? 'scheduled' : `recorded as ${relFormStatus}`} for ${formatMoney(amount)}.`
            );
            await load();
        } catch (saveError) {
            setRelError(rpcErrorMessage(saveError, 'Could not record the grant release.'));
            await load().catch(() => {});
        } finally {
            setRelSaving(false);
        }
    }

    async function applyTransition(release, status, notes = null) {
        if (!canManage || !release?.beneficiary_id) return;
        setError('');
        setMessage('');
        setTransitioning(release.id);
        try {
            await transitionGrantRelease(release, status, notes);
            setCancelRelease(null);
            setCancelReason('');
            setCancelError('');
            setMessage(
                status === 'released'
                    ? 'Release marked as released.'
                    : status === 'claimed'
                      ? 'Release marked as claimed.'
                      : 'Release cancelled.'
            );
            await load();
        } catch (transitionError) {
            const text = rpcErrorMessage(transitionError, 'Could not update the release status.');
            if (status === 'cancelled') setCancelError(text);
            else setError(text);
            await load().catch(() => {});
        } finally {
            setTransitioning(null);
            setCancelBusy(false);
        }
    }

    function openCancel(release) {
        setCancelRelease(release);
        setCancelReason('');
        setCancelError('');
    }

    function closeCancel() {
        if (cancelBusy) return;
        setCancelRelease(null);
        setCancelReason('');
        setCancelError('');
    }

    async function submitCancel(event) {
        event.preventDefault();
        if (!cancelRelease) return;
        if (!cancelReason.trim()) {
            setCancelError('Enter the reason for cancelling this release.');
            return;
        }
        setCancelBusy(true);
        setCancelError('');
        await applyTransition(cancelRelease, 'cancelled', cancelReason);
    }

    function renderReleaseActions(release) {
        if (!canManage) return null;
        if (!release.beneficiary_id) {
            return <span className="text-[11px] font-medium text-slate-400">Legacy release — status changes unavailable</span>;
        }
        if (release.status === 'claimed' || release.status === 'cancelled') {
            return <span className="text-[11px] text-slate-400">No further actions</span>;
        }
        const busy = transitioning === release.id;
        return (
            <>
                {release.status === 'scheduled' && (
                    <button type="button" disabled={busy} className={BTN_PRIMARY} onClick={() => applyTransition(release, 'released')}>
                        Mark released
                    </button>
                )}
                {release.status === 'released' && (
                    <button type="button" disabled={busy} className={BTN_PRIMARY} onClick={() => applyTransition(release, 'claimed')}>
                        Mark claimed
                    </button>
                )}
                <button type="button" disabled={busy} className={BTN_DANGER} onClick={() => openCancel(release)}>
                    Cancel
                </button>
            </>
        );
    }

    function allocationStatusChip(status) {
        const meta = ALLOCATION_STATUS[status] ?? { label: status ?? '—', cls: 'bg-slate-100 text-slate-600 ring-slate-200' };
        return <StatusChip label={meta.label} cls={meta.cls} />;
    }

    function releaseStatusChip(status) {
        const meta = RELEASE_STATUS[status] ?? { label: status ?? '—', cls: 'bg-slate-100 text-slate-600 ring-slate-200' };
        return <StatusChip label={meta.label} cls={meta.cls} />;
    }

    const allocationStatusChoices = allocEditing
        ? ALLOCATION_MOVES[allocEditing.status] ?? [allocEditing.status]
        : ['draft', 'open'];

    if (loading || capabilitiesLoading) {
        return (
            <StaffLayout
                title="Releases"
                subtitle="Grant allocations per period and grant level, and the scholarship releases charged to them."
            >
                <PageSkeleton rows={4} />
            </StaffLayout>
        );
    }

    return (
        <StaffLayout
            title="Releases"
            subtitle="Grant allocations per period and grant level, and the scholarship releases charged to them."
        >
            <div className="panel-table-page w-full space-y-4">
                <FormError>{error}</FormError>
                {message && <SuccessNote>{message}</SuccessNote>}
                {!canManage && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[12px] leading-relaxed text-slate-600">
                        <Icon path={ICONS.eye} className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        <span>
                            You have read-only access to grant allocations and releases. Creating allocations and recording or
                            updating releases requires the release-manage capability — ask an administrator if you need to take
                            action.
                        </span>
                    </div>
                )}

                <div className="flex gap-1.5 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
                    {[
                        { key: 'releases', label: 'Release monitoring', count: releases.length },
                        { key: 'allocations', label: 'Grant allocations', count: allocations.length },
                    ].map((item) => (
                        <button
                            key={item.key}
                            type="button"
                            onClick={() => setTab(item.key)}
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                                tab === item.key ? 'bg-[#0E254B] text-white' : 'text-slate-600 hover:bg-slate-50 hover:text-[#0E254B]'
                            }`}
                        >
                            {item.label}
                            <span className={`rounded-full px-1.5 text-[10px] ${tab === item.key ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>
                                {item.count}
                            </span>
                        </button>
                    ))}
                </div>

                {tab === 'allocations' ? (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <MetricCard label="Total allocated" value={formatMoney(allocStats.totalAllocated)} icon={ICONS.money} iconCls="text-[#315B91]" />
                        <MetricCard label="Charged to releases" value={formatMoney(allocStats.charged)} icon={ICONS.gift} iconCls="text-[#9A6A10]" />
                        <MetricCard label="Remaining" value={formatMoney(allocStats.remaining)} icon={ICONS.check} iconCls="text-[#2F7D4F]" />
                        <MetricCard label="Open allocations" value={allocStats.open} icon={ICONS.folder} />
                    </div>
                ) : (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <MetricCard label="Scheduled" value={formatMoney(relStats.scheduled)} icon={ICONS.calendar} iconCls="text-[#9A6A10]" />
                        <MetricCard label="Released" value={formatMoney(relStats.released)} icon={ICONS.send} iconCls="text-[#315B91]" />
                        <MetricCard label="Claimed" value={formatMoney(relStats.claimed)} icon={ICONS.check} iconCls="text-[#2F7D4F]" />
                        <MetricCard label="Cancelled" value={formatMoney(relStats.cancelled)} icon={ICONS.x} iconCls="text-[#B83A3A]" />
                    </div>
                )}

                {canManage && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[12px] leading-relaxed text-slate-500">
                            {tab === 'releases'
                                ? 'Releases move scheduled → released → claimed; scheduled or released releases can be cancelled with a reason.'
                                : 'Allocations move draft → open → closed; open allocations fund releases for the same period and grant level.'}
                        </p>
                        {tab === 'releases' ? (
                            <PrimaryButton type="button" onClick={openReleaseModal} disabled={activeBeneficiaries.length === 0}>
                                <Icon path={ICONS.plus} className="h-4 w-4" />
                                Record release
                            </PrimaryButton>
                        ) : (
                            <PrimaryButton type="button" onClick={() => openAllocModal()} disabled={periods.filter((p) => p.status !== 'archived').length === 0}>
                                <Icon path={ICONS.plus} className="h-4 w-4" />
                                New allocation
                            </PrimaryButton>
                        )}
                    </div>
                )}

                {tab === 'releases' && canManage && activeBeneficiaries.length === 0 && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[12px] leading-relaxed text-amber-800">
                        No active beneficiaries are available yet. Register a beneficiary from an approved application before
                        recording releases.
                    </div>
                )}

                <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                    <div className="flex items-center gap-2">
                        <div className="relative min-w-0 flex-1">
                            <Icon path={ICONS.search} className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                placeholder={tab === 'allocations' ? 'Search grant level, program, notes…' : 'Search student, reference no, notes…'}
                                value={searchValue}
                                onChange={(event) => setSearchValue(event.target.value)}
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
                            {tab === 'allocations' ? (
                                <div className="grid gap-2 sm:grid-cols-2">
                                    <Select value={allocPeriod} onChange={(event) => setAllocPeriod(event.target.value)} aria-label="Filter allocations by period">
                                        <option value="">All periods</option>
                                        {periods.map((period) => (
                                            <option key={period.id} value={String(period.id)}>
                                                {period.academic_year} · {period.semester}
                                            </option>
                                        ))}
                                    </Select>
                                    <Select value={allocStatus} onChange={(event) => setAllocStatus(event.target.value)} aria-label="Filter allocations by status">
                                        <option value="">All statuses</option>
                                        <option value="draft">Draft</option>
                                        <option value="open">Open</option>
                                        <option value="closed">Closed</option>
                                        <option value="cancelled">Cancelled</option>
                                    </Select>
                                </div>
                            ) : (
                                <div className="grid gap-2 sm:grid-cols-3">
                                    <Select value={relPeriod} onChange={(event) => setRelPeriod(event.target.value)} aria-label="Filter releases by period">
                                        <option value="">All periods</option>
                                        {periods.map((period) => (
                                            <option key={period.id} value={String(period.id)}>
                                                {period.academic_year} · {period.semester}
                                            </option>
                                        ))}
                                    </Select>
                                    <Select value={relStatus} onChange={(event) => setRelStatus(event.target.value)} aria-label="Filter releases by status">
                                        <option value="">All statuses</option>
                                        <option value="scheduled">Scheduled</option>
                                        <option value="released">Released</option>
                                        <option value="claimed">Claimed</option>
                                        <option value="cancelled">Cancelled</option>
                                    </Select>
                                    <Select value={relLevel} onChange={(event) => setRelLevel(event.target.value)} aria-label="Filter releases by level">
                                        <option value="">All levels</option>
                                        <option value="college">College</option>
                                        <option value="shs">SHS</option>
                                    </Select>
                                </div>
                            )}
                            {activeFilters > 0 && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (tab === 'allocations') {
                                            setAllocPeriod('');
                                            setAllocStatus('');
                                        } else {
                                            setRelPeriod('');
                                            setRelStatus('');
                                            setRelLevel('');
                                        }
                                    }}
                                    className="text-xs font-semibold text-slate-500 underline-offset-2 hover:text-[#0E254B] hover:underline"
                                >
                                    Clear filters
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {tab === 'allocations' ? (
                    filteredAllocations.length === 0 ? (
                        <EmptyState
                            title="No grant allocations recorded"
                            message="Create an allocation per period and grant level so releases can be charged against it."
                            icon={<Icon path={ICONS.folder} className="h-5 w-5" />}
                        />
                    ) : (
                        <>
                            <div className="space-y-3 md:hidden">
                                {visibleAllocations.map((row) => {
                                    const meta = ALLOCATION_STATUS[row.status] ?? { label: row.status ?? '—' };
                                    const editable = canManage && ['draft', 'open'].includes(row.status);
                                    const remaining = remainingFor(row);
                                    return (
                                        <RecordCard
                                            key={row.id}
                                            code={programNameText(row)}
                                            codeIcon="tag"
                                            status={meta.label}
                                            statusClass={meta.cls}
                                            title={levelText(row)}
                                            subtitle={`${levelLabel(levelKind(row))} · ${periodText(row.period)}`}
                                            meta={[
                                                { icon: 'money', text: `Total ${formatMoney(row.total_amount)}` },
                                                { icon: 'users', text: `Charged ${formatMoney(chargedByAllocation.get(row.id) ?? 0)} · Remaining ${formatMoney(remaining)}` },
                                                row.notes ? { icon: 'document', text: `Notes: ${row.notes}` } : null,
                                            ]}
                                            actions={
                                                editable ? (
                                                    <button type="button" className={`w-full ${BTN_OUTLINE}`} onClick={() => openAllocModal(row)}>
                                                        Edit allocation
                                                    </button>
                                                ) : null
                                            }
                                        />
                                    );
                                })}
                            </div>

                            <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
                                <div className="overflow-x-auto">
                                    <table className="data-table w-full text-sm">
                                        <thead>
                                            <tr className="border-b border-slate-200 bg-slate-50">
                                                {['Grant level', 'Period', 'Total', 'Charged', 'Remaining', 'Status', 'Notes', 'Actions'].map((heading) => (
                                                    <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                                                        {heading}
                                                    </th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {visibleAllocations.map((row) => {
                                                const editable = canManage && ['draft', 'open'].includes(row.status);
                                                return (
                                                    <tr key={row.id} className="transition-colors hover:bg-slate-50">
                                                        <td data-label="Grant level" className="px-5 py-3">
                                                            <p className="font-semibold text-slate-800">{levelText(row)}</p>
                                                            <p className="text-[11px] text-slate-400">
                                                                {programNameText(row)} · {levelLabel(levelKind(row))}
                                                            </p>
                                                        </td>
                                                        <td data-label="Period" className="px-5 py-3 text-slate-600">{periodText(row.period)}</td>
                                                        <td data-label="Total" className="px-5 py-3 font-semibold tabular-nums text-slate-800">{formatMoney(row.total_amount)}</td>
                                                        <td data-label="Charged" className="px-5 py-3 tabular-nums text-slate-600">{formatMoney(chargedByAllocation.get(row.id) ?? 0)}</td>
                                                        <td data-label="Remaining" className="px-5 py-3 tabular-nums text-slate-600">{formatMoney(remainingFor(row))}</td>
                                                        <td data-label="Status" className="px-5 py-3">{allocationStatusChip(row.status)}</td>
                                                        <td data-label="Notes" className="max-w-[200px] px-5 py-3 text-xs text-slate-500">
                                                            <span className="line-clamp-2" title={row.notes ?? ''}>{row.notes || '—'}</span>
                                                        </td>
                                                        <td data-label="Actions" className="px-5 py-3">
                                                            {editable ? (
                                                                <button type="button" className={BTN_OUTLINE} onClick={() => openAllocModal(row)}>
                                                                    Edit
                                                                </button>
                                                            ) : (
                                                                <span className="text-[11px] text-slate-400">{row.status === 'draft' || row.status === 'open' ? '—' : 'Immutable'}</span>
                                                            )}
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
                                    page={allocCurrentPage}
                                    pageSize={PAGE_SIZE}
                                    total={filteredAllocations.length}
                                    onPageChange={setAllocPage}
                                    noun="allocation"
                                    extra={`${allocations.length} total`}
                                />
                            </div>
                        </>
                    )
                ) : filteredReleases.length === 0 ? (
                    <EmptyState
                        title="No releases recorded"
                        message="Once a beneficiary is active, record a grant release here. Scheduled releases can then be marked released and claimed."
                        icon={<Icon path={ICONS.gift} className="h-5 w-5" />}
                    />
                ) : (
                    <>
                        <div className="space-y-3 md:hidden">
                            {visibleReleases.map((row) => {
                                const meta = RELEASE_STATUS[row.status] ?? { label: row.status ?? '—' };
                                return (
                                    <RecordCard
                                        key={row.id}
                                        code={row.application?.reference_no ?? `REL-${row.id}`}
                                        codeIcon="tag"
                                        status={meta.label}
                                        statusClass={meta.cls}
                                        title={row.student?.full_name ?? 'Unknown scholar'}
                                        subtitle={`${formatMoney(row.amount)} · ${levelLabel(row.beneficiary?.level ?? row.grant_level?.program?.level ?? row.grant_level?.level)}`}
                                        meta={[
                                            { icon: 'calendar', text: `${periodText(row.period, row.school_year, row.semester)}${row.release_date ? ` · ${formatDate(row.release_date)}` : ''}` },
                                            row.grant_level?.label ? { icon: 'book', text: row.grant_level.label } : null,
                                            row.notes ? { icon: 'document', text: `Notes: ${row.notes}` } : null,
                                            row.cancel_reason ? { icon: 'document', text: `Cancel reason: ${row.cancel_reason}` } : null,
                                        ]}
                                        actions={canManage ? renderReleaseActions(row) : null}
                                    />
                                );
                            })}
                        </div>

                        <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
                            <div className="overflow-x-auto">
                                <table className="data-table w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 bg-slate-50">
                                            {['Scholar', 'Reference', 'Period', 'Level / Amount', 'Status', 'Release date', 'Notes', 'Actions'].map((heading) => (
                                                <th key={heading} className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                                                    {heading}
                                                </th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {visibleReleases.map((row) => (
                                            <tr key={row.id} className="transition-colors hover:bg-slate-50">
                                                <td data-label="Scholar" className="px-5 py-3">
                                                    <p className="font-semibold text-slate-800">{row.student?.full_name ?? 'Unknown scholar'}</p>
                                                    {row.student?.student_id_no && (
                                                        <p className="text-[11px] text-slate-400">ID: {row.student.student_id_no}</p>
                                                    )}
                                                </td>
                                                <td data-label="Reference" className="px-5 py-3 font-mono text-xs text-slate-600">
                                                    {row.application?.reference_no ?? `REL-${row.id}`}
                                                </td>
                                                <td data-label="Period" className="px-5 py-3 text-xs text-slate-600">
                                                    {periodText(row.period, row.school_year, row.semester)}
                                                </td>
                                                <td data-label="Level / Amount" className="px-5 py-3">
                                                    <p className="font-semibold tabular-nums text-slate-800">{formatMoney(row.amount)}</p>
                                                    <p className="text-[11px] text-slate-400">
                                                        {[
                                                            row.grant_level?.label,
                                                            LEVEL_LABELS[row.beneficiary?.level ?? row.grant_level?.program?.level ?? row.grant_level?.level] ?? null,
                                                        ]
                                                            .filter(Boolean)
                                                            .join(' · ') || '—'}
                                                    </p>
                                                </td>
                                                <td data-label="Status" className="px-5 py-3">{releaseStatusChip(row.status)}</td>
                                                <td data-label="Release date" className="px-5 py-3 text-xs text-slate-500">
                                                    {row.release_date ? formatDate(row.release_date) : '—'}
                                                </td>
                                                <td data-label="Notes" className="max-w-[200px] px-5 py-3 text-xs text-slate-500">
                                                    <span className="line-clamp-2" title={row.notes ?? ''}>{row.notes || '—'}</span>
                                                    {row.cancel_reason && (
                                                        <span className="mt-0.5 line-clamp-2 block text-[11px] text-red-500" title={row.cancel_reason}>
                                                            Reason: {row.cancel_reason}
                                                        </span>
                                                    )}
                                                </td>
                                                <td data-label="Actions" className="px-5 py-3">
                                                    <div className="flex flex-wrap items-center gap-1.5">{renderReleaseActions(row)}</div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                            <Pagination
                                page={relCurrentPage}
                                pageSize={PAGE_SIZE}
                                total={filteredReleases.length}
                                onPageChange={setRelPage}
                                noun="release"
                                extra={`${releases.length} total`}
                            />
                        </div>
                    </>
                )}
            </div>

            {/* Allocation create/edit modal */}
            <Modal
                open={allocModalOpen}
                onClose={closeAllocModal}
                title={allocEditing ? 'Edit grant allocation' : 'New grant allocation'}
                subtitle="Allocations fund releases for one program period and grant level."
            >
                <form onSubmit={submitAllocation} className="space-y-4">
                    {!canManage && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[12px] leading-relaxed text-slate-600">
                            Managing grant allocations requires the release-manage capability.
                        </div>
                    )}
                    <Field label="Program period" htmlFor="allocation-period" required hint={allocEditing ? 'Changing the level must still match this period' : undefined}>
                        <Select
                            id="allocation-period"
                            value={allocForm.periodId}
                            onChange={(event) => {
                                const nextPeriod = event.target.value;
                                setAllocForm((current) => ({ ...current, periodId: nextPeriod, grantLevelId: '' }));
                            }}
                            disabled={allocSaving}
                        >
                            <option value="">Select a period…</option>
                            {periods.map((period) => (
                                <option key={period.id} value={String(period.id)} disabled={period.status === 'archived'}>
                                    {period.academic_year} · {period.semester}
                                    {period.status === 'archived' ? ' (archived)' : period.status ? ` (${period.status})` : ''}
                                </option>
                            ))}
                        </Select>
                    </Field>

                    <Field label="Grant level" htmlFor="allocation-level" required hint="From the period's grant programs">
                        <Select
                            id="allocation-level"
                            value={allocForm.grantLevelId}
                            onChange={(event) => setAllocForm((current) => ({ ...current, grantLevelId: event.target.value }))}
                            disabled={allocSaving || !allocForm.periodId}
                        >
                            <option value="">
                                {!allocForm.periodId
                                    ? 'Select a period first'
                                    : formLevelOptions.length === 0
                                      ? 'No grant levels configured for this period'
                                      : 'Select a grant level…'}
                            </option>
                            {formLevelOptions.map((option) => (
                                <option key={option.id} value={String(option.id)}>
                                    {option.label}
                                </option>
                            ))}
                        </Select>
                    </Field>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Total amount (PHP)" htmlFor="allocation-total" required>
                            <input
                                id="allocation-total"
                                type="number"
                                min="0"
                                step="0.01"
                                inputMode="decimal"
                                value={allocForm.totalAmount}
                                onChange={(event) => setAllocForm((current) => ({ ...current, totalAmount: event.target.value }))}
                                disabled={allocSaving}
                                placeholder="0.00"
                                className="block w-full rounded-xl border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 shadow-sm transition-colors placeholder:text-slate-400 focus:border-[#0E254B] focus:ring-[#0E254B]/20 disabled:bg-slate-50 disabled:text-slate-400"
                            />
                        </Field>
                        <Field label="Status" htmlFor="allocation-status" required hint={allocEditing ? 'Draft → open|closed|cancelled' : undefined}>
                            <Select
                                id="allocation-status"
                                value={allocForm.status}
                                onChange={(event) => setAllocForm((current) => ({ ...current, status: event.target.value }))}
                                disabled={allocSaving}
                            >
                                {allocationStatusChoices.map((status) => (
                                    <option key={status} value={status}>
                                        {ALLOCATION_STATUS[status]?.label ?? status}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                    </div>

                    <Field label="Notes (optional)" htmlFor="allocation-notes">
                        <Textarea
                            id="allocation-notes"
                            rows={3}
                            value={allocForm.notes}
                            onChange={(event) => setAllocForm((current) => ({ ...current, notes: event.target.value }))}
                            disabled={allocSaving}
                            placeholder="Funding source, ordinance, or remarks…"
                        />
                    </Field>

                    <FormError>{allocError}</FormError>

                    <div className="flex justify-end gap-2">
                        <SecondaryButton type="button" onClick={closeAllocModal} disabled={allocSaving}>
                            Cancel
                        </SecondaryButton>
                        <PrimaryButton type="submit" busy={allocSaving} disabled={!canManage}>
                            {allocEditing ? 'Save changes' : 'Create allocation'}
                        </PrimaryButton>
                    </div>
                </form>
            </Modal>

            {/* Record release modal */}
            <Modal
                open={releaseOpen}
                onClose={closeReleaseModal}
                title="Record grant release"
                subtitle="Releases are charged to the beneficiary's period and, optionally, an open allocation."
                maxWidth="max-w-xl"
            >
                <form onSubmit={submitRelease} className="space-y-4">
                    <Field label="Beneficiary" htmlFor="release-beneficiary" required hint="Active beneficiaries only">
                        <Select
                            id="release-beneficiary"
                            value={relBeneficiaryId}
                            onChange={(event) => handleReleaseBeneficiaryChange(event.target.value)}
                            disabled={relSaving}
                        >
                            <option value="">Select an active beneficiary…</option>
                            {activeBeneficiaries.map((beneficiary) => (
                                <option key={beneficiary.id} value={String(beneficiary.id)}>
                                    {beneficiary.student?.full_name ?? 'Unknown scholar'} · {periodText(beneficiary.period, beneficiary.school_year, beneficiary.semester)} ·{' '}
                                    {levelLabel(beneficiary.level)}
                                </option>
                            ))}
                        </Select>
                    </Field>

                    <Field label="Grant allocation (optional)" htmlFor="release-allocation" hint="Open allocations matching the beneficiary's period and level">
                        <Select
                            id="release-allocation"
                            value={relAllocationId}
                            onChange={(event) => handleReleaseAllocationChange(event.target.value)}
                            disabled={relSaving || !selectedBeneficiary}
                        >
                            <option value="">No specific allocation</option>
                            {releaseAllocationOptions.map((allocation) => (
                                <option key={allocation.id} value={String(allocation.id)}>
                                    {levelText(allocation)} · {programNameText(allocation)} — remaining {formatMoney(remainingFor(allocation))}
                                </option>
                            ))}
                        </Select>
                    </Field>

                    <div className="grid gap-4 sm:grid-cols-3">
                        <Field label="Amount (PHP)" htmlFor="release-amount" required>
                            <input
                                id="release-amount"
                                type="number"
                                min="0"
                                step="0.01"
                                inputMode="decimal"
                                value={relAmount}
                                onChange={(event) => setRelAmount(event.target.value)}
                                disabled={relSaving}
                                placeholder="0.00"
                                className="block w-full rounded-xl border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 shadow-sm transition-colors placeholder:text-slate-400 focus:border-[#0E254B] focus:ring-[#0E254B]/20 disabled:bg-slate-50 disabled:text-slate-400"
                            />
                        </Field>
                        <Field label="Status" htmlFor="release-status" required>
                            <Select
                                id="release-status"
                                value={relFormStatus}
                                onChange={(event) => setRelFormStatus(event.target.value)}
                                disabled={relSaving}
                            >
                                <option value="scheduled">Scheduled</option>
                                <option value="released">Released</option>
                                <option value="claimed">Claimed</option>
                            </Select>
                        </Field>
                        <Field label="Release date" htmlFor="release-date" hint="Defaults to today">
                            <input
                                id="release-date"
                                type="date"
                                value={relDate}
                                onChange={(event) => setRelDate(event.target.value)}
                                disabled={relSaving}
                                className="block w-full rounded-xl border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 shadow-sm transition-colors focus:border-[#0E254B] focus:ring-[#0E254B]/20 disabled:bg-slate-50 disabled:text-slate-400"
                            />
                        </Field>
                    </div>

                    {selectedBeneficiary && (
                        <dl className="grid gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs sm:grid-cols-3">
                            <div>
                                <dt className="font-semibold text-slate-400">Beneficiary</dt>
                                <dd className="mt-0.5 font-semibold text-slate-700">{selectedBeneficiary.student?.full_name ?? '—'}</dd>
                            </div>
                            <div>
                                <dt className="font-semibold text-slate-400">Period</dt>
                                <dd className="mt-0.5 text-slate-700">
                                    {periodText(selectedBeneficiary.period, selectedBeneficiary.school_year, selectedBeneficiary.semester)}
                                </dd>
                            </div>
                            <div>
                                <dt className="font-semibold text-slate-400">Level</dt>
                                <dd className="mt-0.5 text-slate-700">{levelLabel(selectedBeneficiary.level)}</dd>
                            </div>
                        </dl>
                    )}

                    <Field label="Notes (optional)" htmlFor="release-notes">
                        <Textarea
                            id="release-notes"
                            rows={2}
                            value={relNotes}
                            onChange={(event) => setRelNotes(event.target.value)}
                            disabled={relSaving}
                            placeholder="Reference number, payroll batch, or remarks…"
                        />
                    </Field>

                    <FormError>{relError}</FormError>

                    <div className="flex justify-end gap-2">
                        <SecondaryButton type="button" onClick={closeReleaseModal} disabled={relSaving}>
                            Cancel
                        </SecondaryButton>
                        <PrimaryButton type="submit" busy={relSaving} disabled={!canManage || !relBeneficiaryId}>
                            Record release
                        </PrimaryButton>
                    </div>
                </form>
            </Modal>

            {/* Cancel release modal */}
            <Modal
                open={Boolean(cancelRelease)}
                onClose={closeCancel}
                title="Cancel grant release"
                subtitle={cancelRelease ? `${cancelRelease.student?.full_name ?? 'Scholar'} · ${formatMoney(cancelRelease.amount)}` : ''}
            >
                <form onSubmit={submitCancel} className="space-y-4">
                    <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[12px] leading-relaxed text-amber-800">
                        Cancelling releases funds back to the allocation. A reason is required and is stored with the release.
                    </p>
                    <Field label="Reason for cancellation" htmlFor="cancel-reason" required>
                        <Textarea
                            id="cancel-reason"
                            rows={3}
                            value={cancelReason}
                            onChange={(event) => setCancelReason(event.target.value)}
                            disabled={cancelBusy}
                            placeholder="Why is this release being cancelled?"
                        />
                    </Field>
                    <FormError>{cancelError}</FormError>
                    <div className="flex justify-end gap-2">
                        <SecondaryButton type="button" onClick={closeCancel} disabled={cancelBusy}>
                            Keep release
                        </SecondaryButton>
                        <button type="submit" disabled={cancelBusy || !canManage} className={`${BTN} !bg-red-600 !px-4 !py-2.5 !text-sm text-white hover:!bg-red-700`}>
                            Cancel release
                        </button>
                    </div>
                </form>
            </Modal>
        </StaffLayout>
    );
}
