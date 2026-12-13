import { useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import AdminLayout from '@/Layouts/AdminLayout';
import { RecordCard } from '@/Components/RecordCard';
import Modal from '@/Components/Modal';
import FilterPanel from '@/Components/FilterPanel';
import StatCard from '@/Components/StatCard';
import { STAT_ICONS } from '@/Components/statIcons';

const ROLE_STYLES = {
    student: 'bg-indigo-100 text-indigo-700',
    staff: 'bg-teal-100 text-teal-700',
    admin: 'bg-violet-100 text-violet-700',
};

const inputClass = 'w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0E254B]/20 focus:border-[#0E254B] transition-colors';
const labelClass = 'block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5';

function Field({ label, error, children }) {
    return (
        <div>
            <label className={labelClass}>{label}</label>
            {children}
            {error && <p className="text-red-500 text-xs mt-1">{error}</p>}
        </div>
    );
}

function RoleBadge({ role }) {
    return (
        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold capitalize ${ROLE_STYLES[role] ?? 'bg-slate-100 text-slate-600'}`}>
            {role}
        </span>
    );
}

function Pagination({ links }) {
    if (!links || links.length <= 3) return null;

    return (
        <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
            {links.map((link, i) => {
                const label = link.label.replace('&laquo;', '«').replace('&raquo;', '»');
                if (!link.url) {
                    return (
                        <span key={i} className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 bg-white border border-slate-200">
                            {label}
                        </span>
                    );
                }
                return (
                    <Link
                        key={i}
                        href={link.url}
                        preserveScroll
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            link.active
                                ? 'bg-[#0E254B] border-[#0E254B] text-white'
                                : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                    >
                        {label}
                    </Link>
                );
            })}
        </div>
    );
}

export default function Users({ users, filters = {}, counts = {}, auth }) {
    const [search, setSearch] = useState(filters.search ?? '');
    const [role, setRole] = useState(filters.role ?? '');
    const [status, setStatus] = useState(filters.status ?? '');

    const [createOpen, setCreateOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [passwordFor, setPasswordFor] = useState(null);

    const createForm = useForm({ name: '', email: '', student_id_no: '', role: 'staff', password: '', password_confirmation: '' });
    const editForm = useForm({ name: '', email: '', student_id_no: '', role: 'student' });
    const passwordForm = useForm({ password: '', password_confirmation: '' });

    const currentUserId = auth?.user?.id;

    const applyFilters = (e) => {
        e?.preventDefault();
        router.get(route('admin.users'), { search, role, status }, { preserveState: true, preserveScroll: true, replace: true });
    };

    const resetFilters = () => {
        setSearch('');
        setRole('');
        setStatus('');
        router.get(route('admin.users'), {}, { preserveState: true, preserveScroll: true, replace: true });
    };

    const openCreate = () => {
        createForm.reset();
        createForm.clearErrors();
        setCreateOpen(true);
    };

    const openEdit = (user) => {
        editForm.setData({
            name: user.name,
            email: user.email,
            student_id_no: user.student_id_no ?? '',
            role: user.role,
        });
        editForm.clearErrors();
        setEditing(user);
    };

    const openPassword = (user) => {
        passwordForm.reset();
        passwordForm.clearErrors();
        setPasswordFor(user);
    };

    const toggle = (user) => {
        router.post(route('admin.users.toggle', user.id), {}, { preserveScroll: true });
    };

    const destroy = (user) => {
        if (! window.confirm(`Delete ${user.name}? This cannot be undone.`)) return;
        router.delete(route('admin.users.destroy', user.id), { preserveScroll: true });
    };

    const formatDate = (value) => value
        ? new Date(value).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
        : '—';

    return (
        <>
            <Head title="User Accounts – E-NEAP" />
            <AdminLayout
                title="User Accounts"
                subtitle="Manage students, staff and admin access. Deactivated accounts can no longer sign in."
                active="users"
                headerExtra={
                    <button
                        type="button"
                        onClick={openCreate}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#C92A2A] text-white text-sm font-bold hover:bg-[#AD2121] transition-colors shadow-sm"
                    >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                        </svg>
                        New Account
                    </button>
                }
            >
                {/* Counts */}
                <div className="stat-strip grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    {[
                        { label: 'Total', value: counts.total, tone: 'navy', icon: STAT_ICONS.users },
                        { label: 'Students', value: counts.students, tone: 'blue', icon: STAT_ICONS.user },
                        { label: 'Staff', value: counts.staff, tone: 'green', icon: STAT_ICONS.clipboard },
                        { label: 'Admins', value: counts.admins, tone: 'violet', icon: STAT_ICONS.shield },
                        { label: 'Deactivated', value: counts.inactive, tone: 'red', icon: STAT_ICONS.x },
                    ].map((card) => (
                        <StatCard key={card.label} label={card.label} value={card.value ?? 0} tone={card.tone} icon={card.icon} />
                    ))}
                </div>

                {/* Filters */}
                <FilterPanel
                    search={
                        <div className="relative">
                            <svg className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                            </svg>
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        applyFilters();
                                    }
                                }}
                                placeholder="Search by name, email or LRN"
                                className={`${inputClass} pl-10`}
                            />
                        </div>
                    }
                    activeCount={[filters.search, filters.role, filters.status].filter(Boolean).length}
                    onClear={resetFilters}
                    label="Toggle user filters"
                >
                    <form onSubmit={applyFilters} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:flex xl:items-center">
                        <select value={role} onChange={(e) => setRole(e.target.value)} className={`${inputClass} xl:w-48`}>
                            <option value="">All roles</option>
                            <option value="student">Students</option>
                            <option value="staff">Staff</option>
                            <option value="admin">Admins</option>
                        </select>
                        <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${inputClass} xl:w-48`}>
                            <option value="">All statuses</option>
                            <option value="active">Active</option>
                            <option value="inactive">Deactivated</option>
                        </select>
                        <div className="flex gap-2">
                            <button type="submit" className="px-5 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#1a3a6b] transition-colors">
                                Apply
                            </button>
                            {(filters.search || filters.role || filters.status) && (
                                <button type="button" onClick={resetFilters} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors">
                                    Reset
                                </button>
                            )}
                        </div>
                    </form>
                </FilterPanel>

                {/* Table */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="space-y-3 p-3 md:hidden">
                        {users.data.length === 0 ? (
                            <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-400">No accounts match your filters.</p>
                        ) : users.data.map((user) => {
                            const isSelf = user.id === currentUserId;

                            return (
                                <RecordCard
                                    key={user.id}
                                    code={`USR-${String(user.id).padStart(4, '0')}`}
                                    codeIcon="id"
                                    status={user.is_active ? 'Active' : 'Deactivated'}
                                    statusClass={user.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}
                                    title={user.name}
                                    subtitle={`${user.role.charAt(0).toUpperCase() + user.role.slice(1)}${isSelf ? ' · You' : ''} · ${user.email}`}
                                    meta={[
                                        user.student_id_no ? { icon: 'id', text: `LRN ${user.student_id_no}` } : null,
                                        user.role === 'student' ? { icon: 'document', text: `${user.applications_count ?? 0} application${(user.applications_count ?? 0) === 1 ? '' : 's'}` } : null,
                                        { icon: 'calendar', text: `Joined ${formatDate(user.created_at)}` },
                                    ]}
                                    actions={
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => openEdit(user)}
                                                className="rounded-lg bg-[#0E254B] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#1a3a6b]"
                                            >
                                                Edit
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => openPassword(user)}
                                                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                            >
                                                Password
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => toggle(user)}
                                                disabled={isSelf}
                                                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-40 ${
                                                    user.is_active
                                                        ? 'text-amber-600 hover:bg-amber-50'
                                                        : 'text-emerald-700 hover:bg-emerald-50'
                                                }`}
                                            >
                                                {user.is_active ? 'Deactivate' : 'Activate'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => destroy(user)}
                                                disabled={isSelf}
                                                aria-label={`Delete ${user.name}`}
                                                className="ml-auto rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                                            >
                                                <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                                                </svg>
                                            </button>
                                        </>
                                    }
                                />
                            );
                        })}
                    </div>

                    <div className="hidden overflow-x-auto md:block">
                        <table className="data-table w-full text-sm">
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200">
                                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Account</th>
                                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Role</th>
                                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</th>
                                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Applications</th>
                                    <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Joined</th>
                                    <th className="px-4 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {users.data.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="px-4 py-12 text-center text-slate-400 text-sm">No accounts match your filters.</td>
                                    </tr>
                                ) : users.data.map((user) => {
                                    const initials = user.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
                                    const isSelf = user.id === currentUserId;

                                    return (
                                        <tr key={user.id} className="hover:bg-slate-50/70 transition-colors">
                                            <td data-label="Account" className="px-4 py-3">
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <span className="w-9 h-9 rounded-full bg-[#0E254B] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                                                        {initials}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <p className="font-semibold text-slate-800 truncate">
                                                            {user.name}
                                                            {isSelf && <span className="ml-2 text-[10px] font-bold text-[#C92A2A] uppercase tracking-wide">You</span>}
                                                        </p>
                                                        <p className="text-xs text-slate-400 truncate">{user.email}</p>
                                                        {user.student_id_no && (
                                                            <p className="text-[11px] text-slate-400 truncate">
                                                                LRN <span className="font-mono text-slate-500">{user.student_id_no}</span>
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>
                                            </td>
                                            <td data-label="Role" className="px-4 py-3"><RoleBadge role={user.role} /></td>
                                            <td data-label="Status" className="px-4 py-3">
                                                <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${user.is_active ? 'text-green-700' : 'text-slate-400'}`}>
                                                    <span className={`w-1.5 h-1.5 rounded-full ${user.is_active ? 'bg-green-500' : 'bg-slate-300'}`} />
                                                    {user.is_active ? 'Active' : 'Deactivated'}
                                                </span>
                                            </td>
                                            <td data-label="Applications" className="px-4 py-3 text-slate-600">
                                                {user.role === 'student' ? (user.applications_count ?? 0) : '—'}
                                            </td>
                                            <td data-label="Joined" className="px-4 py-3 text-slate-500 whitespace-nowrap">{formatDate(user.created_at)}</td>
                                            <td data-label="Actions" className="px-4 py-3">
                                                <div className="flex items-center justify-end gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => openEdit(user)}
                                                        className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-[#0E254B] transition-colors"
                                                        title="Edit account"
                                                    >
                                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                                            <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125" />
                                                        </svg>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => openPassword(user)}
                                                        className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-[#0E254B] transition-colors"
                                                        title="Reset password"
                                                    >
                                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                                            <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                                                        </svg>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => toggle(user)}
                                                        disabled={isSelf}
                                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors disabled:opacity-40 ${
                                                            user.is_active
                                                                ? 'text-amber-600 hover:bg-amber-50'
                                                                : 'text-green-700 hover:bg-green-50'
                                                        }`}
                                                        title={user.is_active ? 'Deactivate account' : 'Reactivate account'}
                                                    >
                                                        {user.is_active ? 'Deactivate' : 'Activate'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => destroy(user)}
                                                        disabled={isSelf}
                                                        className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors disabled:opacity-40"
                                                        title="Delete account"
                                                    >
                                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                                            <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                                                        </svg>
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    {users.total > 0 && (
                        <div className="px-4 py-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
                            <p className="text-xs text-slate-400">
                                Showing {users.from}–{users.to} of {users.total} account{users.total === 1 ? '' : 's'}
                            </p>
                            <Pagination links={users.links} />
                        </div>
                    )}
                </div>
            </AdminLayout>

            {/* Create modal */}
            {createOpen && (
                <Modal
                    open
                    title="New Account"
                    subtitle="Create a student, staff or admin account."
                    onClose={() => setCreateOpen(false)}
                >
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (createForm.processing) return;
                            createForm.post(route('admin.users.store'), {
                                preserveScroll: true,
                                onSuccess: () => { setCreateOpen(false); createForm.reset(); },
                            });
                        }}
                        className="space-y-4"
                    >
                        <Field label="Full Name" error={createForm.errors.name}>
                            <input type="text" value={createForm.data.name} onChange={(e) => createForm.setData('name', e.target.value)} className={inputClass} placeholder="Juan Dela Cruz" />
                        </Field>
                        <Field label="Email Address" error={createForm.errors.email}>
                            <input type="email" value={createForm.data.email} onChange={(e) => createForm.setData('email', e.target.value)} className={inputClass} placeholder="name@email.com" />
                        </Field>
                        <Field label="Role" error={createForm.errors.role}>
                            <select value={createForm.data.role} onChange={(e) => createForm.setData('role', e.target.value)} className={inputClass}>
                                <option value="student">Student</option>
                                <option value="staff">NEAP Staff</option>
                                <option value="admin">Administrator</option>
                            </select>
                        </Field>
                        {createForm.data.role === 'student' && (
                            <Field label="Student ID / LRN (optional)" error={createForm.errors.student_id_no}>
                                <input
                                    type="text"
                                    value={createForm.data.student_id_no}
                                    onChange={(e) => createForm.setData('student_id_no', e.target.value.toUpperCase())}
                                    className={`${inputClass} font-mono`}
                                    placeholder="136401230001"
                                    maxLength={20}
                                />
                            </Field>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <Field label="Password" error={createForm.errors.password}>
                                <input type="password" value={createForm.data.password} onChange={(e) => createForm.setData('password', e.target.value)} className={inputClass} placeholder="Min. 8 characters" />
                            </Field>
                            <Field label="Confirm Password">
                                <input type="password" value={createForm.data.password_confirmation} onChange={(e) => createForm.setData('password_confirmation', e.target.value)} className={inputClass} placeholder="Repeat password" />
                            </Field>
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                                Cancel
                            </button>
                            <button type="submit" disabled={createForm.processing} className="px-5 py-2.5 rounded-xl bg-[#C92A2A] text-white text-sm font-bold hover:bg-[#AD2121] disabled:opacity-50">
                                {createForm.processing ? 'Creating…' : 'Create Account'}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

            {/* Edit modal */}
            {editing && (
                <Modal
                    open
                    title="Edit Account"
                    subtitle={editing.email}
                    onClose={() => setEditing(null)}
                >
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (editForm.processing) return;
                            editForm.patch(route('admin.users.update', editing.id), {
                                preserveScroll: true,
                                onSuccess: () => setEditing(null),
                            });
                        }}
                        className="space-y-4"
                    >
                        <Field label="Full Name" error={editForm.errors.name}>
                            <input type="text" value={editForm.data.name} onChange={(e) => editForm.setData('name', e.target.value)} className={inputClass} />
                        </Field>
                        <Field label="Email Address" error={editForm.errors.email}>
                            <input type="email" value={editForm.data.email} onChange={(e) => editForm.setData('email', e.target.value)} className={inputClass} />
                        </Field>
                        <Field label="Role" error={editForm.errors.role}>
                            <select
                                value={editForm.data.role}
                                onChange={(e) => editForm.setData('role', e.target.value)}
                                disabled={editing.id === currentUserId}
                                className={`${inputClass} disabled:bg-slate-50 disabled:text-slate-400`}
                            >
                                <option value="student">Student</option>
                                <option value="staff">NEAP Staff</option>
                                <option value="admin">Administrator</option>
                            </select>
                            {editing.id === currentUserId && <p className="text-[11px] text-slate-400 mt-1">You cannot change your own role.</p>}
                        </Field>
                        {editForm.data.role === 'student' && (
                            <Field label="Student ID / LRN (optional)" error={editForm.errors.student_id_no}>
                                <input
                                    type="text"
                                    value={editForm.data.student_id_no}
                                    onChange={(e) => editForm.setData('student_id_no', e.target.value.toUpperCase())}
                                    className={`${inputClass} font-mono`}
                                    placeholder="136401230001"
                                    maxLength={20}
                                />
                            </Field>
                        )}
                        <div className="flex justify-end gap-2 pt-1">
                            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                                Cancel
                            </button>
                            <button type="submit" disabled={editForm.processing} className="px-5 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-bold hover:bg-[#1a3a6b] disabled:opacity-50">
                                {editForm.processing ? 'Saving…' : 'Save Changes'}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}

            {/* Password modal */}
            {passwordFor && (
                <Modal
                    open
                    title="Reset Password"
                    subtitle={`Set a new password for ${passwordFor.name}.`}
                    onClose={() => setPasswordFor(null)}
                    maxWidth="max-w-md"
                >
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (passwordForm.processing) return;
                            passwordForm.post(route('admin.users.password', passwordFor.id), {
                                preserveScroll: true,
                                onSuccess: () => { setPasswordFor(null); passwordForm.reset(); },
                            });
                        }}
                        className="space-y-4"
                    >
                        <Field label="New Password" error={passwordForm.errors.password}>
                            <input type="password" value={passwordForm.data.password} onChange={(e) => passwordForm.setData('password', e.target.value)} className={inputClass} placeholder="Min. 8 characters" />
                        </Field>
                        <Field label="Confirm New Password">
                            <input type="password" value={passwordForm.data.password_confirmation} onChange={(e) => passwordForm.setData('password_confirmation', e.target.value)} className={inputClass} placeholder="Repeat password" />
                        </Field>
                        <div className="flex justify-end gap-2 pt-1">
                            <button type="button" onClick={() => setPasswordFor(null)} className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                                Cancel
                            </button>
                            <button type="submit" disabled={passwordForm.processing} className="px-5 py-2.5 rounded-xl bg-[#C92A2A] text-white text-sm font-bold hover:bg-[#AD2121] disabled:opacity-50">
                                {passwordForm.processing ? 'Saving…' : 'Reset Password'}
                            </button>
                        </div>
                    </form>
                </Modal>
            )}
        </>
    );
}
