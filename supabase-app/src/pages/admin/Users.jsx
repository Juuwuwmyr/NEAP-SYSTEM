import { useEffect, useMemo, useState } from 'react';
import AdminLayout from '@/layouts/AdminLayout';
import { useAuth } from '@/context/AuthContext';
import {
    deleteAccountAsAdmin,
    fetchAllProfiles,
    fetchStaffApplications,
    logActivity,
    setProfileArchived,
    updateProfileAsAdmin,
} from '@/lib/data';
import { formatDate, initialsOf } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { RecordCard } from '@/components/RecordCard';
import { EmptyState, StatusChip } from '@/components/ui';
import Modal, { ConfirmDialog } from '@/components/Modal';
import PageSkeleton from '@/components/PageSkeleton';
import { Field, FormError, PrimaryButton, SecondaryButton, Select, SuccessNote, TextInput } from '@/components/Form';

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
    const [role, setRole] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [filtersOpen, setFiltersOpen] = useState(false);

    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState({ role: 'student', is_active: true, student_id_no: '', full_name: '' });
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');
    const [resetting, setResetting] = useState(false);

    const [archiveTarget, setArchiveTarget] = useState(null);
    const [archiveBusy, setArchiveBusy] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleteBusy, setDeleteBusy] = useState(false);
    const [restoringId, setRestoringId] = useState(null);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const [people, apps] = await Promise.all([fetchAllProfiles(), fetchStaffApplications()]);
                if (!active) return;
                setProfiles(people);
                setApplications(apps);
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

    const activeFilters = [search, role, statusFilter].filter(Boolean).length;

    function openEditor(person) {
        setEditing(person);
        setForm({
            role: person.role,
            is_active: person.is_active,
            student_id_no: person.student_id_no ?? '',
            full_name: person.full_name ?? '',
        });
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

    async function save(event) {
        event.preventDefault();
        if (!editing) return;
        if (!form.full_name.trim()) {
            setFormError('Full name is required.');
            return;
        }
        setSaving(true);
        setFormError('');
        try {
            const isSelf = editing.id === user?.id;
            const values = {
                full_name: form.full_name.trim(),
                role: isSelf ? editing.role : form.role,
                is_active: isSelf ? editing.is_active : form.is_active,
                student_id_no: form.student_id_no.trim() || null,
            };
            const changes = [];
            if (values.role !== editing.role) changes.push(`role → ${values.role}`);
            if (values.is_active !== editing.is_active) changes.push(values.is_active ? 'account activated' : 'account deactivated');
            if ((values.student_id_no ?? '') !== (editing.student_id_no ?? '')) changes.push('Student ID / LRN updated');
            if (values.full_name !== editing.full_name) changes.push('name updated');

            const updated = await updateProfileAsAdmin(
                editing.id,
                values,
                `Account ${editing.full_name} (${editing.email}) updated${changes.length ? `: ${changes.join(', ')}` : ''}.`,
            );
            setProfiles((prev) => prev.map((person) => (person.id === updated.id ? { ...person, ...updated } : person)));
            setMessage(`Saved changes to ${updated.full_name}.`);
            setEditing(null);
        } catch (saveError) {
            setFormError(saveError.message);
        } finally {
            setSaving(false);
        }
    }

    async function confirmArchive() {
        if (!archiveTarget) return;
        setArchiveBusy(true);
        setError('');
        try {
            const updated = await setProfileArchived(archiveTarget, true);
            setProfiles((prev) => prev.map((person) => (person.id === updated.id ? { ...person, ...updated } : person)));
            setMessage(`Archived ${archiveTarget.full_name}. The account is hidden and cannot sign in; all data is kept and can be restored anytime.`);
            setArchiveTarget(null);
        } catch (archiveError) {
            setError(archiveError.message);
        } finally {
            setArchiveBusy(false);
        }
    }

    async function restore(person) {
        setRestoringId(person.id);
        setError('');
        try {
            const updated = await setProfileArchived(person, false);
            setProfiles((prev) => prev.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)));
            setMessage(`Restored ${person.full_name}. The account can sign in again.`);
        } catch (restoreError) {
            setError(restoreError.message);
        } finally {
            setRestoringId(null);
        }
    }

    async function confirmDelete() {
        if (!deleteTarget) return;
        setDeleteBusy(true);
        setError('');
        try {
            await deleteAccountAsAdmin(deleteTarget);
            setProfiles((prev) => prev.filter((person) => person.id !== deleteTarget.id));
            setMessage(`Permanently deleted ${deleteTarget.full_name} (${deleteTarget.email}).`);
            setDeleteTarget(null);
        } catch (deleteError) {
            setError(deleteError.message);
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
        { label: 'Total accounts', value: counts.all, cls: 'border-slate-200 bg-white text-[#0E254B]' },
        { label: 'Students', value: counts.student, cls: 'border-slate-200 bg-white text-slate-700' },
        { label: 'Staff', value: counts.staff, cls: 'border-blue-200 bg-blue-50 text-blue-800' },
        { label: 'Admins', value: counts.admin, cls: 'border-red-200 bg-red-50 text-red-800' },
        { label: 'Inactive', value: counts.inactive, cls: 'border-amber-200 bg-amber-50 text-amber-800' },
        { label: 'Archived', value: counts.archived, cls: 'border-slate-200 bg-slate-50 text-slate-600' },
    ];

    return (
        <AdminLayout
            title="User Accounts"
            subtitle="Promote staff, manage administrator access, deactivate accounts and maintain Student IDs / LRN."
        >
            <div className="w-full space-y-4">
                <FormError>{error}</FormError>
                <SuccessNote>{message}</SuccessNote>

                <div className="stat-strip grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
                    {stats.map((stat) => (
                        <div key={stat.label} className={`rounded-xl border p-4 shadow-sm ${stat.cls}`}>
                            <div className="text-2xl font-extrabold leading-none sm:text-3xl">{stat.value}</div>
                            <div className="mt-1.5 text-xs font-medium opacity-75">{stat.label}</div>
                        </div>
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
                            {filtered.map((person) => (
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
                                                    onClick={() => setArchiveTarget(person)}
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
                                        {filtered.map((person) => (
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
                                                                        onClick={() => setArchiveTarget(person)}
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
                                    Archiving hides the account and blocks sign-in, but keeps every record — restore it
                                    anytime. Deleting removes the sign-in account and its linked records permanently.
                                </p>
                                <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setArchiveTarget(editing);
                                            setEditing(null);
                                        }}
                                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-bold text-amber-800 transition-colors hover:bg-amber-50"
                                    >
                                        <Icon path={ICONS.archive} className="h-3.5 w-3.5" /> Archive account
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setDeleteTarget(editing);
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

            <ConfirmDialog
                open={Boolean(archiveTarget)}
                onClose={() => setArchiveTarget(null)}
                onConfirm={confirmArchive}
                title="Archive account?"
                message={archiveTarget
                    ? `${archiveTarget.full_name} (${archiveTarget.email}) will be hidden from the account list and blocked from signing in. Applications and records are kept — you can restore the account anytime.`
                    : ''}
                confirmLabel="Archive account"
                busy={archiveBusy}
            />

            <ConfirmDialog
                open={Boolean(deleteTarget)}
                onClose={() => setDeleteTarget(null)}
                onConfirm={confirmDelete}
                title="Delete account permanently?"
                message={deleteTarget
                    ? `This permanently deletes ${deleteTarget.full_name} (${deleteTarget.email}) — the sign-in account, profile, applications, releases and participations. Audit log entries are kept. This cannot be undone.`
                    : ''}
                confirmLabel="Delete permanently"
                danger
                busy={deleteBusy}
            />
        </AdminLayout>
    );
}
