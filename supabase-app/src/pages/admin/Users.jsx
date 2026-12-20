import { useEffect, useMemo, useState } from 'react';
import AdminLayout from '@/layouts/AdminLayout';
import { useAuth } from '@/context/AuthContext';
import {
    adminArchiveAccount,
    adminPromoteAccount,
    adminSetCapabilities,
    deleteAccountAsAdmin,
    fetchAllProfiles,
    fetchKnownCapabilities,
    fetchProfileCapabilities,
    fetchStaffApplications,
    logActivity,
    rpcErrorMessage,
    updateProfileAsAdmin,
} from '@/lib/data';
import { formatDate, initialsOf } from '@/lib/format';
import { useRouteSearch } from '@/lib/useRouteSearch';
import { Icon, ICONS } from '@/components/icons';
import { RecordCard } from '@/components/RecordCard';
import StatCard from '@/components/StatCard';
import { EmptyState, StatusChip } from '@/components/ui';
import Modal, { ConfirmDialog } from '@/components/Modal';
import PageSkeleton from '@/components/PageSkeleton';
import Pagination from '@/components/Pagination';
import { Field, FormError, PrimaryButton, SecondaryButton, Select, SuccessNote, Textarea, TextInput } from '@/components/Form';

const LAST_ADMIN_MESSAGE = 'At least one active administrator must remain. Promote or activate another administrator first.';
const PAGE_SIZE = 12;

const CAPABILITY_LABELS = {
    'application.review': 'Review applications',
    'application.endorse': 'Endorse applications',
    'application.decide': 'Record final decisions',
    'application.assign': 'Assign reviewers',
    'application.archive': 'Archive applications',
    'document.verify': 'Verify documents',
    'document.reopen': 'Reopen verified documents',
    'document.receive_f2f': 'Receive physical documents',
    'document.request': 'Request missing documents',
    'beneficiary.manage': 'Manage beneficiaries',
    'release.manage': 'Manage releases',
    'service.manage': 'Manage service activities',
    'report.view': 'View reports',
    'report.export': 'Export reports',
    'audit.view': 'View audit log',
    'config.manage': 'Manage configuration',
    'account.manage': 'Manage accounts',
};

const CAPABILITY_GROUPS = [
    { label: 'Applications', prefixes: ['application.'] },
    { label: 'Documents', prefixes: ['document.'] },
    { label: 'Beneficiaries, releases & service', prefixes: ['beneficiary.', 'release.', 'service.'] },
    { label: 'Reports & audit', prefixes: ['report.', 'audit.'] },
    { label: 'Configuration & accounts', prefixes: ['config.', 'account.'] },
];

function capabilityLabel(code) {
    if (CAPABILITY_LABELS[code]) return CAPABILITY_LABELS[code];
    const words = String(code ?? '').replace(/\./g, ' ').replace(/_/g, ' ').trim();
    return words ? words.charAt(0).toUpperCase() + words.slice(1) : String(code ?? '');
}

function groupCapabilities(codes) {
    const groups = CAPABILITY_GROUPS.map((group) => ({ label: group.label, items: [] }));
    const other = { label: 'Other', items: [] };
    codes.forEach((code) => {
        const prefix = `${String(code).split('.')[0]}.`;
        const index = CAPABILITY_GROUPS.findIndex((group) => group.prefixes.includes(prefix));
        if (index >= 0) groups[index].items.push(code);
        else other.items.push(code);
    });
    const ordered = groups.filter((group) => group.items.length > 0);
    if (other.items.length > 0) ordered.push(other);
    return ordered;
}

/** True when `person` is the only active, non-archived administrator in `profiles`. */
function isSoleActiveAdmin(profiles, person) {
    if (!person || person.role !== 'admin' || person.is_archived || !person.is_active) return false;
    return !profiles.some(
        (row) => row.id !== person.id && row.role === 'admin' && !row.is_archived && row.is_active
    );
}

const ROLE_FILTERS = [
    { value: '', label: 'All' },
    { value: 'student', label: 'Students' },
    { value: 'staff', label: 'Staff' },
    { value: 'admin', label: 'Admins' },
];

const ROLE_STYLE = {
    student: 'bg-slate-100 text-slate-600',
    staff: 'bg-blue-50 text-blue-700',
    admin: 'bg-red-50 text-red-700',
};

export default function AdminUsers() {
    const { user, requestPasswordReset } = useAuth();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [profiles, setProfiles] = useState([]);
    const [applications, setApplications] = useState([]);
    const [search, setSearch] = useState('');
    useRouteSearch((term) => setSearch(term));
    const [role, setRole] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [page, setPage] = useState(1);

    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState({ role: 'student', is_active: true, student_id_no: '', full_name: '' });
    const [roleReason, setRoleReason] = useState('');
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');
    const [resetting, setResetting] = useState(false);
    const [capabilityCatalogue, setCapabilityCatalogue] = useState([]);

    const [archiveTarget, setArchiveTarget] = useState(null);
    const [archiveReason, setArchiveReason] = useState('');
    const [archiveError, setArchiveError] = useState('');
    const [archiveBusy, setArchiveBusy] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleteReason, setDeleteReason] = useState('');
    const [deleteError, setDeleteError] = useState('');
    const [deleteBusy, setDeleteBusy] = useState(false);
    const [deactivatePending, setDeactivatePending] = useState(null);
    const [deactivateBusy, setDeactivateBusy] = useState(false);
    const [restoringId, setRestoringId] = useState(null);

    const [capTarget, setCapTarget] = useState(null);
    const [capSelected, setCapSelected] = useState([]);
    const [capReason, setCapReason] = useState('');
    const [capError, setCapError] = useState('');
    const [capLoading, setCapLoading] = useState(false);
    const [capSaving, setCapSaving] = useState(false);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const [people, apps, catalogue] = await Promise.all([
                    fetchAllProfiles(),
                    fetchStaffApplications(),
                    fetchKnownCapabilities().catch(() => []),
                ]);
                if (!active) return;
                setProfiles(people);
                setApplications(apps);
                setCapabilityCatalogue(catalogue ?? []);
            } catch (loadError) {
                if (active) setError(loadError.message);
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, []);

    const appCounts = useMemo(() => {
        const map = {};
        applications.forEach((app) => {
            map[app.user_id] = (map[app.user_id] ?? 0) + 1;
        });
        return map;
    }, [applications]);

    const counts = useMemo(() => {
        const base = { all: 0, student: 0, staff: 0, admin: 0, inactive: 0, archived: 0 };
        profiles.forEach((person) => {
            if (person.is_archived) {
                base.archived += 1;
                return;
            }
            base.all += 1;
            base[person.role] = (base[person.role] ?? 0) + 1;
            if (!person.is_active) base.inactive += 1;
        });
        return base;
    }, [profiles]);

    const filtered = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return profiles.filter((person) => {
            // Archived accounts stay out of the normal list; the Archived
            // filter is the only way to see them.
            if (statusFilter === 'archived') {
                if (!person.is_archived) return false;
            } else {
                if (person.is_archived) return false;
                if (statusFilter === 'active' && !person.is_active) return false;
                if (statusFilter === 'inactive' && person.is_active) return false;
            }
            if (role && person.role !== role) return false;
            if (!needle) return true;
            return (
                (person.full_name ?? '').toLowerCase().includes(needle) ||
                (person.email ?? '').toLowerCase().includes(needle) ||
                (person.student_id_no ?? '').toLowerCase().includes(needle)
            );
        });
    }, [profiles, search, role, statusFilter]);

    useEffect(() => {
        setPage(1);
    }, [search, role, statusFilter]);

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const paged = useMemo(
        () => filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
        [filtered, currentPage]
    );

    const activeFilters = [search, role, statusFilter].filter(Boolean).length;

    function openEditor(person) {
        setEditing(person);
        setForm({
            role: person.role,
            is_active: person.is_active,
            student_id_no: person.student_id_no ?? '',
            full_name: person.full_name ?? '',
        });
        setRoleReason('');
        setFormError('');
        setMessage('');
    }

    async function sendReset() {
        if (!editing) return;
        setResetting(true);
        setFormError('');
        try {
            await requestPasswordReset(editing.email);
            await logActivity({
                action: 'account.password.reset.email',
                category: 'auth',
                description: `Sent a password reset email to ${editing.full_name} (${editing.email}).`,
                subjectType: 'profile',
                // subject_id is a bigint record id; profile ids are UUIDs, so keep
                // the account reference in properties instead of losing the row.
                properties: { profile_id: editing.id },
            }).catch(() => {});
            setMessage(`Password reset email sent to ${editing.email}.`);
        } catch (resetError) {
            setFormError(resetError.message);
        } finally {
            setResetting(false);
        }
    }

    async function persistSave(person, values, description, reason = '') {
        setSaving(true);
        setFormError('');
        try {
            const roleChanged = values.role !== person.role;
            let updated = null;
            if (roleChanged) {
                updated = await adminPromoteAccount(person.id, values.role, null, reason);
            }
            const profileFields = {};
            if (values.full_name !== person.full_name) profileFields.full_name = values.full_name;
            if (values.is_active !== person.is_active) profileFields.is_active = values.is_active;
            if ((values.student_id_no ?? null) !== (person.student_id_no ?? null)) {
                profileFields.student_id_no = values.student_id_no;
            }
            if (Object.keys(profileFields).length > 0) {
                const patched = await updateProfileAsAdmin(person.id, profileFields, description);
                updated = { ...(updated ?? person), ...patched };
            }
            if (!updated) updated = person;
            const merged = roleChanged ? { ...updated, role: values.role } : updated;
            setProfiles((prev) => prev.map((row) => (row.id === merged.id ? { ...row, ...merged } : row)));
            setMessage(`Saved changes to ${merged.full_name ?? person.full_name}.`);
            setEditing(null);
            setRoleReason('');
        } catch (saveError) {
            setFormError(rpcErrorMessage(saveError, 'Could not save the account changes.'));
            // A role change may already have been applied before a later field failed.
            fetchAllProfiles()
                .then((people) => {
                    if (Array.isArray(people)) setProfiles(people);
                })
                .catch(() => {});
        } finally {
            setSaving(false);
        }
    }

    async function save(event) {
        event.preventDefault();
        if (!editing) return;
        if (!form.full_name.trim()) {
            setFormError('Full name is required.');
            return;
        }
        const isSelf = editing.id === user?.id;
        const values = {
            full_name: form.full_name.trim(),
            role: isSelf ? editing.role : form.role,
            is_active: isSelf ? editing.is_active : form.is_active,
            student_id_no: form.student_id_no.trim() || null,
        };
        const roleChanged = !isSelf && values.role !== editing.role;
        if (roleChanged && !roleReason.trim()) {
            setFormError('Enter a reason for changing this account\'s role.');
            return;
        }

        // Last-admin guard: demoting or deactivating the final active
        // administrator would leave the console with nobody able to manage it.
        const removesAdminAccess = editing.role === 'admin' && values.role !== 'admin';
        const deactivates = Boolean(editing.is_active) && !values.is_active;
        if ((removesAdminAccess || deactivates) && isSoleActiveAdmin(profiles, editing)) {
            setFormError(LAST_ADMIN_MESSAGE);
            return;
        }

        const changes = [];
        if (values.role !== editing.role) changes.push(`role → ${values.role}`);
        if (values.is_active !== editing.is_active) changes.push(values.is_active ? 'account activated' : 'account deactivated');
        if ((values.student_id_no ?? '') !== (editing.student_id_no ?? '')) changes.push('Student ID / LRN updated');
        if (values.full_name !== editing.full_name) changes.push('name updated');
        const description = `Account ${editing.full_name} (${editing.email}) updated${changes.length ? `: ${changes.join(', ')}` : ''}.`;

        // Deactivating blocks sign-in, so confirm before saving.
        if (deactivates) {
            setDeactivatePending({ person: editing, values, description, roleReason: roleReason.trim() });
            return;
        }

        await persistSave(editing, values, description, roleReason.trim());
    }

    async function confirmDeactivate() {
        if (!deactivatePending) return;
        setDeactivateBusy(true);
        try {
            await persistSave(
                deactivatePending.person,
                deactivatePending.values,
                deactivatePending.description,
                deactivatePending.roleReason ?? ''
            );
        } finally {
            setDeactivateBusy(false);
            setDeactivatePending(null);
        }
    }

    function startArchive(person) {
        setError('');
        setArchiveReason('');
        setArchiveError('');
        setArchiveTarget(person);
    }

    function closeArchive() {
        if (archiveBusy) return;
        setArchiveTarget(null);
        setArchiveReason('');
        setArchiveError('');
    }

    function startDelete(person) {
        setError('');
        setDeleteError('');
        setDeleteReason('');
        setDeleteTarget(person);
    }

    function closeDelete() {
        if (deleteBusy) return;
        setDeleteTarget(null);
        setDeleteError('');
        setDeleteReason('');
    }

    async function confirmArchive() {
        if (!archiveTarget) return;
        if (isSoleActiveAdmin(profiles, archiveTarget)) {
            setArchiveError(LAST_ADMIN_MESSAGE);
            return;
        }
        const reason = archiveReason.trim();
        if (!reason) {
            setArchiveError('Enter a reason for archiving this account.');
            return;
        }
        setArchiveBusy(true);
        setArchiveError('');
        setError('');
        try {
            const updated = await adminArchiveAccount(archiveTarget.id, true, reason);
            const merged = { ...archiveTarget, ...(updated ?? {}) };
            setProfiles((prev) => prev.map((person) => (person.id === merged.id ? { ...person, ...merged } : person)));
            setMessage(`Archived ${archiveTarget.full_name}. Sign-in is blocked while the account is archived; all data is kept and can be restored anytime.`);
            setArchiveTarget(null);
            setArchiveReason('');
        } catch (archiveError) {
            setArchiveError(rpcErrorMessage(archiveError, 'Could not archive the account.'));
        } finally {
            setArchiveBusy(false);
        }
    }

    async function restore(person) {
        setRestoringId(person.id);
        setError('');
        try {
            const updated = await adminArchiveAccount(person.id, false, 'Restored by administrator.');
            const merged = { ...person, ...(updated ?? {}) };
            setProfiles((prev) => prev.map((row) => (row.id === merged.id ? { ...row, ...merged } : row)));
            setMessage(`Restored ${person.full_name}. The account can sign in again.`);
        } catch (restoreError) {
            setError(rpcErrorMessage(restoreError, 'Could not restore the account.'));
        } finally {
            setRestoringId(null);
        }
    }

    async function openCapabilities(person) {
        setError('');
        setCapTarget(person);
        setCapSelected([]);
        setCapReason('');
        setCapError('');
        setCapLoading(true);
        try {
            const held = await fetchProfileCapabilities(person.id);
            setCapSelected(Array.isArray(held) ? held : []);
        } catch (loadError) {
            setCapError(rpcErrorMessage(loadError, 'Could not load the account capabilities.'));
        } finally {
            setCapLoading(false);
        }
    }

    function closeCapabilities() {
        if (capSaving) return;
        setCapTarget(null);
        setCapReason('');
        setCapError('');
        setCapSelected([]);
    }

    function toggleCapability(code) {
        setCapSelected((prev) => (prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]));
        if (capError) setCapError('');
    }

    async function saveCapabilities() {
        if (!capTarget) return;
        const reason = capReason.trim();
        if (!reason) {
            setCapError('Enter a reason for changing this account\'s capabilities.');
            return;
        }
        setCapSaving(true);
        setCapError('');
        try {
            await adminSetCapabilities(capTarget.id, capSelected, reason);
            setMessage(`Updated capabilities for ${capTarget.full_name}.`);
            setCapTarget(null);
            setCapReason('');
        } catch (saveError) {
            setCapError(rpcErrorMessage(saveError, 'Could not update the account capabilities.'));
        } finally {
            setCapSaving(false);
        }
    }

    async function confirmDelete() {
        if (!deleteTarget) return;
        const reason = deleteReason.trim();
        if (!reason) {
            setDeleteError('Enter a reason for deleting this account.');
            return;
        }
        if (isSoleActiveAdmin(profiles, deleteTarget)) {
            setDeleteError(LAST_ADMIN_MESSAGE);
            return;
        }
        setDeleteBusy(true);
        setDeleteError('');
        try {
            await deleteAccountAsAdmin(deleteTarget, reason);
            setProfiles((prev) => prev.filter((person) => person.id !== deleteTarget.id));
            setMessage(`Permanently deleted ${deleteTarget.full_name} (${deleteTarget.email}).`);
            setDeleteTarget(null);
            setDeleteReason('');
        } catch (deleteFailure) {
            setDeleteError(deleteFailure.message);
        } finally {
            setDeleteBusy(false);
        }
    }

    if (loading) {
        return (
            <AdminLayout title="User Accounts" subtitle="Manage roles, access and Student IDs / LRN.">
                <PageSkeleton rows={5} />
            </AdminLayout>
        );
    }

    const stats = [
        { label: 'Total accounts', value: counts.all, tone: 'navy', icon: ICONS.users },
        { label: 'Students', value: counts.student, tone: 'blue', icon: ICONS.user },
        { label: 'Staff', value: counts.staff, tone: 'green', icon: ICONS.clipboard },
        { label: 'Admins', value: counts.admin, tone: 'red', icon: ICONS.shield },
        { label: 'Inactive', value: counts.inactive, tone: 'amber', icon: ICONS.alert },
        { label: 'Archived', value: counts.archived, tone: 'slate', icon: ICONS.archive },
    ];

    return (
        <AdminLayout
            title="User Accounts"
            subtitle="Promote staff, manage administrator access, deactivate accounts and maintain Student IDs / LRN."
        >
            <div className="panel-table-page w-full space-y-4">
                <FormError>{error}</FormError>
                <SuccessNote>{message}</SuccessNote>

                <div className="stat-strip grid grid-cols-2 gap-4 sm:grid-cols-3 sm:gap-5 2xl:grid-cols-6">
                    {stats.map((stat) => (
                        <StatCard
                            key={stat.label}
                            label={stat.label}
                            value={stat.value}
                            tone={stat.tone}
                            icon={stat.icon}
                        />
                    ))}
                </div>

                <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-3 text-xs leading-relaxed text-blue-800">
                    <Icon path={ICONS.info} className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                        Students create their own accounts through the public sign-up form; promote an account to Staff or
                        Administrator here. Use <strong>Manage → Send password reset email</strong> when someone forgets their
                        password — the browser app never receives a service key.
                    </span>
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                    <div className="flex items-center gap-2">
                        <div className="relative min-w-0 flex-1">
                            <Icon path={ICONS.search} className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Search name, email or LRN…"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-700 focus:border-[#0E254B] focus:outline-none focus:ring-2 focus:ring-[#0E254B]/20"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={() => setFiltersOpen((open) => !open)}
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                                activeFilters > 1 || filtersOpen
                                    ? 'border-[#0E254B] bg-[#0E254B] text-white'
                                    : 'border-slate-200 text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                            }`}
                        >
                            <Icon path={ICONS.filter} className="h-4 w-4" /> Filters
                            {activeFilters > 1 && <span className="rounded-full bg-white/20 px-1.5 text-[10px]">{activeFilters - 1}</span>}
                        </button>
                    </div>

                    {filtersOpen && (
                        <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                            <div className="flex flex-wrap gap-2">
                                {ROLE_FILTERS.map((filter) => (
                                    <button
                                        key={filter.value}
                                        type="button"
                                        onClick={() => setRole(filter.value)}
                                        className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                                            role === filter.value
                                                ? 'bg-[#0E254B] text-white'
                                                : 'border border-slate-200 bg-white text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                                        }`}
                                    >
                                        {filter.label}
                                    </button>
                                ))}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <Select
                                    value={statusFilter}
                                    onChange={(event) => setStatusFilter(event.target.value)}
                                    className="w-auto py-2 text-sm font-semibold"
                                >
                                    <option value="">All account statuses</option>
                                    <option value="active">Active only</option>
                                    <option value="inactive">Inactive only</option>
                                    <option value="archived">Archived only</option>
                                </Select>
                                {activeFilters > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSearch('');
                                            setRole('');
                                            setStatusFilter('');
                                        }}
                                        className="text-xs font-semibold text-slate-500 underline-offset-2 hover:text-[#0E254B] hover:underline"
                                    >
                                        Clear filters
                                    </button>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                {filtered.length === 0 ? (
                    <EmptyState title="No accounts match" message="Try a different search or clear the filters." icon={<Icon path={ICONS.users} className="h-5 w-5" />} />
                ) : (
                    <>
                        <div className="space-y-3 md:hidden">
                            {paged.map((person) => (
                                <RecordCard
                                    key={person.id}
                                    code={person.student_id_no ?? 'No LRN'}
                                    codeIcon="id"
                                    status={person.is_archived ? 'Archived' : person.is_active ? 'Active' : 'Inactive'}
                                    statusClass={person.is_archived ? 'bg-slate-100 text-slate-600' : person.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}
                                    title={person.full_name}
                                    subtitle={person.email}
                                    meta={[
                                        { icon: 'user', text: `${person.role.charAt(0).toUpperCase() + person.role.slice(1)}${person.id === user?.id ? ' · You' : ''}` },
                                        { icon: 'document', text: `${appCounts[person.id] ?? 0} application(s)` },
                                        { icon: 'calendar', text: `Joined ${formatDate(person.created_at)}` },
                                    ]}
                                    actions={person.is_archived ? (
                                        <button
                                            type="button"
                                            onClick={() => restore(person)}
                                            disabled={restoringId === person.id}
                                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-60"
                                        >
                                            <Icon path={ICONS.restore} className="h-3.5 w-3.5" />
                                            {restoringId === person.id ? 'Restoring…' : 'Restore account'}
                                        </button>
                                    ) : (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => openEditor(person)}
                                                className="inline-flex flex-1 items-center justify-center rounded-lg bg-[#0E254B] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#143D73]"
                                            >
                                                Manage account
                                            </button>
                                            {person.id !== user?.id && (
                                                <button
                                                    type="button"
                                                    onClick={() => startArchive(person)}
                                                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-amber-300 hover:text-amber-800"
                                                >
                                                    <Icon path={ICONS.archive} className="h-3.5 w-3.5" /> Archive
                                                </button>
                                            )}
                                        </>
                                    )}
                                />
                            ))}
                        </div>

                        <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
                            <div className="overflow-x-auto">
                                <table className="data-table w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 bg-slate-50">
                                            {['Account', 'Student ID / LRN', 'Role', 'Applications', 'Status', 'Joined', ''].map((heading, index) => (
                                                <th key={index} className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">{heading}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {paged.map((person) => (
                                            <tr key={person.id} className={`transition-colors ${person.is_archived ? 'bg-slate-50/80' : 'hover:bg-slate-50'}`}>
                                                <td data-label="Account" className="px-5 py-3">
                                                    <div className="flex items-center gap-3">
                                                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0E254B] to-[#2C6BA8] text-[11px] font-extrabold text-white">
                                                            {initialsOf(person.full_name)}
                                                        </span>
                                                        <div className="min-w-0">
                                                            <p className="truncate font-semibold text-slate-800">
                                                                {person.full_name}
                                                                {person.id === user?.id && <span className="ml-1.5 text-[10px] font-bold text-[#0E254B]">(you)</span>}
                                                            </p>
                                                            <p className="truncate text-[11px] text-slate-400">{person.email}</p>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td data-label="LRN" className="px-5 py-3 font-mono text-xs text-slate-600">{person.student_id_no ?? '—'}</td>
                                                <td data-label="Role" className="px-5 py-3">
                                                    <span className={`inline-flex rounded-full px-2.5 py-1 text-[10.5px] font-bold capitalize ${ROLE_STYLE[person.role] ?? ROLE_STYLE.student}`}>
                                                        {person.role}
                                                    </span>
                                                </td>
                                                <td data-label="Applications" className="px-5 py-3 text-xs text-slate-500">{appCounts[person.id] ?? 0}</td>
                                                <td data-label="Status" className="px-5 py-3">
                                                    <StatusChip
                                                        label={person.is_archived ? 'Archived' : person.is_active ? 'Active' : 'Inactive'}
                                                        cls={person.is_archived ? 'bg-slate-100 text-slate-600 ring-slate-200' : person.is_active ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-red-50 text-red-700 ring-red-200'}
                                                    />
                                                </td>
                                                <td data-label="Joined" className="px-5 py-3 text-xs text-slate-500">{formatDate(person.created_at)}</td>
                                                <td data-label="Actions" className="px-5 py-3 text-right">
                                                    <div className="flex items-center justify-end gap-2">
                                                        {person.is_archived ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => restore(person)}
                                                                disabled={restoringId === person.id}
                                                                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-60"
                                                            >
                                                                <Icon path={ICONS.restore} className="h-3.5 w-3.5" />
                                                                {restoringId === person.id ? 'Restoring…' : 'Restore'}
                                                            </button>
                                                        ) : (
                                                            <>
                                                                {person.id !== user?.id && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => startArchive(person)}
                                                                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-amber-300 hover:text-amber-800"
                                                                    >
                                                                        <Icon path={ICONS.archive} className="h-3.5 w-3.5" /> Archive
                                                                    </button>
                                                                )}
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openEditor(person)}
                                                                    className="inline-flex items-center rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                                                >
                                                                    Manage
                                                                </button>
                                                            </>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                            <Pagination
                                page={currentPage}
                                pageSize={PAGE_SIZE}
                                total={filtered.length}
                                onPageChange={setPage}
                                noun="account"
                                extra={`${profiles.length} total · ${counts.archived} archived`}
                            />
                        </div>
                    </>
                )}
            </div>

            <Modal
                open={Boolean(editing)}
                onClose={() => setEditing(null)}
                title="Manage account"
                subtitle={editing ? editing.email : ''}
                maxWidth="max-w-md"
            >
                {editing && (
                    <form onSubmit={save} className="space-y-4">
                        <Field label="Full name">
                            <TextInput
                                value={form.full_name}
                                onChange={(event) => setForm((prev) => ({ ...prev, full_name: event.target.value }))}
                                required
                            />
                        </Field>

                        <Field label="Student ID / LRN" hint="Unique across all accounts">
                            <TextInput
                                value={form.student_id_no}
                                onChange={(event) => setForm((prev) => ({ ...prev, student_id_no: event.target.value }))}
                                placeholder="e.g. 109876543210"
                                inputMode="numeric"
                            />
                        </Field>

                        <Field label="Role">
                            <Select
                                value={form.role}
                                onChange={(event) => setForm((prev) => ({ ...prev, role: event.target.value }))}
                                disabled={editing.id === user?.id}
                            >
                                <option value="student">Student</option>
                                <option value="staff">Staff</option>
                                <option value="admin">Administrator</option>
                            </Select>
                        </Field>

                        {editing.id !== user?.id && form.role !== editing.role && (
                            <Field label="Reason for role change" hint="Recorded in the audit log" required>
                                <Textarea
                                    rows={2}
                                    value={roleReason}
                                    onChange={(event) => {
                                        setRoleReason(event.target.value);
                                        if (formError) setFormError('');
                                    }}
                                    placeholder="e.g. Promoted to staff reviewer"
                                    aria-required="true"
                                />
                            </Field>
                        )}

                        {editing.role === 'staff' && editing.id !== user?.id && (
                            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                                <p className="text-xs font-bold text-slate-700">Staff capabilities</p>
                                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                                    Choose exactly which workflow actions this staff account can perform. Every change is
                                    recorded in the audit log with a reason.
                                </p>
                                <button
                                    type="button"
                                    onClick={() => {
                                        const person = editing;
                                        setEditing(null);
                                        openCapabilities(person);
                                    }}
                                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                >
                                    <Icon path={ICONS.shield} className="h-3.5 w-3.5" /> Manage capabilities
                                </button>
                            </div>
                        )}

                        <label className={`flex items-start gap-3 rounded-xl border p-3 ${
                            editing.id === user?.id ? 'border-slate-200 bg-slate-50 opacity-60' : 'cursor-pointer border-slate-200 hover:border-slate-300'
                        }`}>
                            <input
                                type="checkbox"
                                checked={form.is_active}
                                disabled={editing.id === user?.id}
                                onChange={(event) => setForm((prev) => ({ ...prev, is_active: event.target.checked }))}
                                className="mt-0.5 h-4 w-4 rounded accent-[#0E254B]"
                            />
                            <span>
                                <span className="block text-sm font-bold text-slate-800">Account is active</span>
                                <span className="block text-xs text-slate-500">Inactive accounts cannot sign in to the portal.</span>
                            </span>
                        </label>

                        {editing.id === user?.id && (
                            <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-700">
                                You cannot change your own role or deactivate your own account. Ask another administrator to do it.
                            </p>
                        )}

                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                            <p className="text-xs font-bold text-slate-700">Password reset</p>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                                Email {editing.email} a link that lets them choose a new password. The link expires after a short time.
                            </p>
                            <button
                                type="button"
                                onClick={sendReset}
                                disabled={resetting}
                                className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-[#0E254B] hover:text-[#0E254B] disabled:opacity-60"
                            >
                                {resetting ? 'Sending…' : 'Send password reset email'}
                            </button>
                        </div>

                        {editing.id !== user?.id && (
                            <div className="rounded-xl border border-red-200 bg-red-50/60 p-3">
                                <p className="text-xs font-bold text-red-700">Archive or delete</p>
                                <p className="mt-0.5 text-[11px] leading-relaxed text-red-600/90">
                                    Archiving hides the account and blocks sign-in while archived, but keeps every record —
                                    restore it anytime. Deleting removes the sign-in account and its linked records permanently
                                    and asks for a reason first.
                                </p>
                                <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            startArchive(editing);
                                            setEditing(null);
                                        }}
                                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-bold text-amber-800 transition-colors hover:bg-amber-50"
                                    >
                                        <Icon path={ICONS.archive} className="h-3.5 w-3.5" /> Archive account
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            startDelete(editing);
                                            setEditing(null);
                                        }}
                                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-bold text-red-600 transition-colors hover:bg-red-50"
                                    >
                                        <Icon path={ICONS.trash} className="h-3.5 w-3.5" /> Delete permanently
                                    </button>
                                </div>
                            </div>
                        )}

                        <FormError>{formError}</FormError>

                        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                            <SecondaryButton type="button" onClick={() => setEditing(null)}>Cancel</SecondaryButton>
                            <PrimaryButton type="submit" disabled={saving}>
                                {saving ? 'Saving…' : 'Save changes'}
                            </PrimaryButton>
                        </div>
                    </form>
                )}
            </Modal>

            <Modal
                open={Boolean(archiveTarget)}
                onClose={closeArchive}
                title="Archive account?"
                subtitle={archiveTarget ? `${archiveTarget.full_name} (${archiveTarget.email})` : ''}
                maxWidth="max-w-md"
            >
                {archiveTarget && (
                    <div className="space-y-4">
                        <p className="text-sm leading-relaxed text-slate-600">
                            {archiveTarget.full_name} will be hidden from the account list and sign-in is blocked while the
                            account is archived. Applications and records are kept — you can restore the account anytime.
                        </p>
                        <Field label="Reason for archiving" hint="Recorded in the audit log" required>
                            <Textarea
                                rows={3}
                                value={archiveReason}
                                onChange={(event) => {
                                    setArchiveReason(event.target.value);
                                    if (archiveError) setArchiveError('');
                                }}
                                placeholder="Why is this account being archived?"
                                aria-required="true"
                            />
                        </Field>
                        <FormError>{archiveError}</FormError>
                        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                            <SecondaryButton type="button" onClick={closeArchive} disabled={archiveBusy}>Cancel</SecondaryButton>
                            <PrimaryButton type="button" onClick={confirmArchive} busy={archiveBusy}>
                                {archiveBusy ? 'Archiving…' : 'Archive account'}
                            </PrimaryButton>
                        </div>
                    </div>
                )}
            </Modal>

            <Modal
                open={Boolean(capTarget)}
                onClose={closeCapabilities}
                title="Manage capabilities"
                subtitle={capTarget ? `${capTarget.full_name} (${capTarget.email})` : ''}
                maxWidth="max-w-lg"
            >
                {capTarget && (
                    <div className="space-y-4">
                        <p className="text-xs leading-relaxed text-slate-500">
                            Capabilities control which workflow actions this staff account can perform. Changes apply
                            immediately and are recorded in the audit log with your reason.
                        </p>
                        {capLoading ? (
                            <p className="animate-pulse text-xs font-semibold text-slate-400">Loading capabilities…</p>
                        ) : (
                            <div className="space-y-3">
                                {groupCapabilities(
                                    capabilityCatalogue.length > 0 ? capabilityCatalogue : Object.keys(CAPABILITY_LABELS)
                                ).map((group) => (
                                    <fieldset key={group.label}>
                                        <legend className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                            {group.label}
                                        </legend>
                                        <div className="grid gap-2 sm:grid-cols-2">
                                            {group.items.map((code) => {
                                                const checked = capSelected.includes(code);
                                                return (
                                                    <label
                                                        key={code}
                                                        className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-2.5 py-2 transition-colors ${
                                                            checked
                                                                ? 'border-[#0E254B] bg-[#0E254B]/[0.04]'
                                                                : 'border-slate-200 bg-white hover:border-slate-300'
                                                        }`}
                                                    >
                                                        <input
                                                            type="checkbox"
                                                            checked={checked}
                                                            onChange={() => toggleCapability(code)}
                                                            className="mt-0.5 h-4 w-4 rounded accent-[#0E254B]"
                                                        />
                                                        <span className="block text-xs font-semibold leading-snug text-slate-800">
                                                            {capabilityLabel(code)}
                                                        </span>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </fieldset>
                                ))}
                            </div>
                        )}
                        <Field label="Reason for change" hint="Recorded in the audit log" required>
                            <Textarea
                                rows={2}
                                value={capReason}
                                onChange={(event) => {
                                    setCapReason(event.target.value);
                                    if (capError) setCapError('');
                                }}
                                placeholder="Why are these capabilities being changed?"
                                aria-required="true"
                            />
                        </Field>
                        <FormError>{capError}</FormError>
                        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                            <SecondaryButton type="button" onClick={closeCapabilities} disabled={capSaving}>Cancel</SecondaryButton>
                            <PrimaryButton
                                type="button"
                                onClick={saveCapabilities}
                                busy={capSaving}
                                disabled={capLoading || !capTarget}
                            >
                                {capSaving ? 'Saving…' : 'Save capabilities'}
                            </PrimaryButton>
                        </div>
                    </div>
                )}
            </Modal>

            <ConfirmDialog
                open={Boolean(deactivatePending)}
                onClose={() => {
                    if (!deactivateBusy) setDeactivatePending(null);
                }}
                onConfirm={confirmDeactivate}
                title="Deactivate account?"
                message={deactivatePending
                    ? `${deactivatePending.person.full_name} (${deactivatePending.person.email}) will no longer be able to sign in. Applications and records are kept — you can activate the account again anytime.`
                    : ''}
                confirmLabel="Deactivate account"
                busy={deactivateBusy}
            />

            <Modal
                open={Boolean(deleteTarget)}
                onClose={closeDelete}
                title="Delete account permanently?"
                subtitle={deleteTarget ? `${deleteTarget.full_name} (${deleteTarget.email})` : ''}
                maxWidth="max-w-md"
            >
                {deleteTarget && (
                    <div className="space-y-4">
                        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs leading-relaxed text-red-700">
                            This permanently deletes the sign-in account and its linked records — profile, applications,
                            documents, releases and service participations. Audit log entries are kept. This cannot be
                            undone; archive the account instead if you only need to block sign-in.
                        </div>
                        <Field label="Reason for deletion" hint="Recorded in the activity log" required>
                            <Textarea
                                rows={3}
                                value={deleteReason}
                                onChange={(event) => setDeleteReason(event.target.value)}
                                placeholder="Why is this account being deleted?"
                                autoFocus
                            />
                        </Field>
                        <FormError>{deleteError}</FormError>
                        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                            <SecondaryButton type="button" onClick={closeDelete} disabled={deleteBusy}>Cancel</SecondaryButton>
                            <button
                                type="button"
                                onClick={confirmDelete}
                                disabled={deleteBusy || !deleteReason.trim()}
                                className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                {deleteBusy ? 'Deleting…' : 'Delete permanently'}
                            </button>
                        </div>
                    </div>
                )}
            </Modal>
        </AdminLayout>
    );
}
