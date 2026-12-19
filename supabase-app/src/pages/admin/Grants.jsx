import { useCallback, useEffect, useMemo, useState } from 'react';
import AdminLayout from '@/layouts/AdminLayout';
import {
    fetchAdminGrantPrograms,
    fetchProgramPeriods,
    rpcErrorMessage,
    upsertGrantLevel,
    upsertGrantProgram,
} from '@/lib/data';
import { formatMoney } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { EmptyState } from '@/components/ui';
import Modal from '@/components/Modal';
import PageSkeleton from '@/components/PageSkeleton';
import { Field, FormError, PrimaryButton, SecondaryButton, Select, SuccessNote, TextInput } from '@/components/Form';
import {
    InfoNotice,
    PeriodSelect,
    ReadOnlyNotice,
    ToggleRow,
    periodLabel,
    useConfigAccess,
    usePeriodPicker,
} from '@/components/ConfigControls';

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

function Chip({ children, tone = 'slate' }) {
    const tones = {
        slate: 'bg-slate-100 text-slate-600',
        green: 'bg-emerald-50 text-emerald-700',
        amber: 'bg-amber-50 text-amber-700',
        blue: 'bg-blue-50 text-blue-700',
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
    const { loading: accessLoading, canManage } = useConfigAccess();
    const [loadingPeriods, setLoadingPeriods] = useState(true);
    const [periods, setPeriods] = useState([]);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');

    const [programs, setPrograms] = useState([]);
    const [loadingRows, setLoadingRows] = useState(false);
    const [rowsError, setRowsError] = useState('');

    const { periodId, setPeriodId, selected: selectedPeriod } = usePeriodPicker(periods);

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

    const loadPrograms = useCallback(async (id) => {
        if (!id) {
            setPrograms([]);
            return;
        }
        setLoadingRows(true);
        setRowsError('');
        try {
            const rows = await fetchAdminGrantPrograms(id);
            setPrograms(rows ?? []);
        } catch (loadError) {
            setRowsError(loadError.message);
        } finally {
            setLoadingRows(false);
        }
    }, []);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const rows = await fetchProgramPeriods();
                if (active) setPeriods(rows ?? []);
            } catch (loadError) {
                if (active) setError(loadError.message);
            } finally {
                if (active) setLoadingPeriods(false);
            }
        })();
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        loadPrograms(periodId);
    }, [periodId, loadPrograms]);

    const archived = selectedPeriod?.status === 'archived';
    const editable = canManage && !archived;

    const sortedPrograms = useMemo(
        () => [...programs].sort((a, b) => (a.level === b.level ? 0 : a.level === 'college' ? -1 : 1) || a.id - b.id),
        [programs]
    );

    const levelCount = useMemo(
        () => programs.reduce((sum, program) => sum + (program.levels?.length ?? 0), 0),
        [programs]
    );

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
            await loadPrograms(periodId);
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
            await loadPrograms(periodId);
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

    if (loadingPeriods || accessLoading) {
        return (
            <AdminLayout title="Grant Configuration" subtitle="Grant programs and amount levels per program period.">
                <PageSkeleton rows={4} />
            </AdminLayout>
        );
    }

    return (
        <AdminLayout
            title="Grant Configuration"
            subtitle="Grant programs and their amount levels for each program period."
        >
            <div className="w-full space-y-4">
                <FormError>{error}</FormError>
                <SuccessNote>{message}</SuccessNote>

                {!canManage && <ReadOnlyNotice />}

                <InfoNotice>
                    Grant programs and levels apply to the <span className="font-bold">selected period only</span> and never
                    change existing grant allocations or releases. There is no delete action — deactivate a program or level
                    instead. Archived periods are read-only.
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
                            <Chip tone={selectedPeriod.status === 'open' ? 'green' : selectedPeriod.status === 'archived' ? 'gray' : 'amber'}>
                                {selectedPeriod.status}
                            </Chip>
                            {archived && <span className="text-[11px] font-semibold text-slate-400">Archived periods cannot be modified.</span>}
                            {!archived && !canManage && (
                                <span className="text-[11px] font-semibold text-slate-400">Editing requires config.manage.</span>
                            )}
                            {programs.length > 0 && (
                                <span className="ml-auto flex flex-wrap gap-1.5">
                                    <Chip>{programs.length} program(s)</Chip>
                                    <Chip tone="blue">{levelCount} level(s)</Chip>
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
                    <div className="space-y-4">
                        {sortedPrograms.map((program) => {
                            const levels = sortedLevels(program);
                            return (
                                <section key={program.id} className={`rounded-2xl border border-slate-200 bg-white shadow-sm ${program.is_active ? '' : 'opacity-80'}`}>
                                    <div className="flex flex-col gap-3 border-b border-slate-100 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:px-5">
                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <Chip tone={program.is_active ? 'green' : 'gray'}>{program.is_active ? 'Active' : 'Inactive'}</Chip>
                                                <Chip tone="blue">{LEVEL_LABEL[program.level] ?? program.level}</Chip>
                                                <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-[10.5px] text-slate-600">{program.code}</span>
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
                                                {!editable && (archived ? ' Archived period — read-only.' : ' Editing requires config.manage.')}
                                            </p>
                                        ) : (
                                            <ul className="space-y-2.5">
                                                {levels.map((level) => (
                                                    <li
                                                        key={level.id}
                                                        className={`flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-3 sm:flex-row sm:items-center sm:justify-between ${level.is_active ? '' : 'opacity-75'}`}
                                                    >
                                                        <div className="min-w-0">
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                <span className="text-sm font-bold text-slate-800">{level.label}</span>
                                                                <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[10.5px] text-slate-500 ring-1 ring-slate-200">{level.code}</span>
                                                                <Chip tone={level.is_active ? 'green' : 'gray'}>{level.is_active ? 'Active' : 'Inactive'}</Chip>
                                                            </div>
                                                            <p className="mt-1 text-xs text-slate-500">
                                                                <span className="font-bold text-[#0E254B]">{formatAmount(level.amount, level.currency)}</span>
                                                                <span className="mx-1.5 text-slate-300">·</span>
                                                                {level.slots === null || level.slots === undefined ? 'Unlimited slots' : `${level.slots} slot${level.slots === 1 ? '' : 's'}`}
                                                                <span className="mx-1.5 text-slate-300">·</span>
                                                                Order #{level.sort_order ?? 0}
                                                            </p>
                                                        </div>
                                                        {editable && (
                                                            <button
                                                                type="button"
                                                                onClick={() => openEditLevel(program, level)}
                                                                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                                            >
                                                                <Icon path={ICONS.edit} className="h-3.5 w-3.5" /> Edit level
                                                            </button>
                                                        )}
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                        {!editable && (
                                            <p className="mt-3 text-[11px] font-semibold text-slate-400">
                                                {archived ? 'Archived period — read-only.' : 'Read-only — config.manage required to edit.'}
                                            </p>
                                        )}
                                    </div>
                                </section>
                            );
                        })}
                    </div>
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
                        <Field label="Code" required hint="e.g. college">
                            <TextInput
                                value={programForm.code}
                                onChange={(event) => setProgramForm((prev) => ({ ...prev, code: event.target.value }))}
                                placeholder="e.g. college"
                                maxLength={64}
                                className="font-mono"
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
                        <Field label="Code" required hint="Unique within the program">
                            <TextInput
                                value={levelForm.code}
                                onChange={(event) => setLevelForm((prev) => ({ ...prev, code: event.target.value }))}
                                placeholder="e.g. standard"
                                maxLength={64}
                                className="font-mono"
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
                        <Field label="Amount" required hint="Per award / release">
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
                        Clearing slots stores “no slot limit”; existing allocations and releases keep their recorded amounts.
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
        </AdminLayout>
    );
}
