import { useEffect, useMemo, useState } from 'react';
import AdminLayout from '@/layouts/AdminLayout';
import { useAuth } from '@/context/AuthContext';
import { deleteAnnouncement, fetchAllAnnouncements, saveAnnouncement, setAnnouncementArchived } from '@/lib/data';
import { formatDate, humanize } from '@/lib/format';
import { useRouteSearch } from '@/lib/useRouteSearch';
import { Icon, ICONS } from '@/components/icons';
import { EmptyState } from '@/components/ui';
import Modal, { ConfirmDialog } from '@/components/Modal';
import PageSkeleton from '@/components/PageSkeleton';
import Pagination from '@/components/Pagination';
import { Field, FormError, PrimaryButton, SecondaryButton, Select, SuccessNote, TextInput, Textarea } from '@/components/Form';

const PAGE_SIZE = 8;

const CATEGORIES = [
    { value: 'info', label: 'Information' },
    { value: 'reminder', label: 'Reminder' },
    { value: 'important', label: 'Important' },
];

const CATEGORY_STYLE = {
    info: 'bg-slate-100 text-slate-600',
    reminder: 'bg-blue-50 text-blue-700',
    important: 'bg-red-50 text-red-700',
};

const EMPTY_FORM = { title: '', body: '', category: 'info', is_published: true };

export default function AdminAnnouncements() {
    const { user } = useAuth();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [announcements, setAnnouncements] = useState([]);
    const [search, setSearch] = useState('');
    useRouteSearch((term) => setSearch(term));
    const [statusFilter, setStatusFilter] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [page, setPage] = useState(1);

    const [editorOpen, setEditorOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');

    const [deleting, setDeleting] = useState(null);
    const [deleteBusy, setDeleteBusy] = useState(false);
    const [archiving, setArchiving] = useState(null);
    const [archiveBusy, setArchiveBusy] = useState(false);
    const [restoringId, setRestoringId] = useState(null);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const rows = await fetchAllAnnouncements();
                if (active) setAnnouncements(rows);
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

    const counts = useMemo(() => {
        const active = announcements.filter((item) => !item.is_archived);
        const published = active.filter((item) => item.is_published).length;
        return {
            all: active.length,
            published,
            drafts: active.length - published,
            archived: announcements.length - active.length,
        };
    }, [announcements]);

    const filtered = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return announcements.filter((item) => {
            // Archived announcements are soft-hidden; the Archived filter
            // reveals them so they can be restored or deleted.
            if (statusFilter === 'archived') {
                if (!item.is_archived) return false;
            } else {
                if (item.is_archived) return false;
                if (statusFilter === 'published' && !item.is_published) return false;
                if (statusFilter === 'draft' && item.is_published) return false;
            }
            if (categoryFilter && item.category !== categoryFilter) return false;
            if (!needle) return true;
            return (item.title ?? '').toLowerCase().includes(needle) || (item.body ?? '').toLowerCase().includes(needle);
        });
    }, [announcements, search, statusFilter, categoryFilter]);

    useEffect(() => {
        setPage(1);
    }, [search, statusFilter, categoryFilter]);

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const paged = useMemo(
        () => filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
        [filtered, currentPage]
    );

    const activeFilters = [search, statusFilter, categoryFilter].filter(Boolean).length;

    function openCreate() {
        setEditingId(null);
        setForm(EMPTY_FORM);
        setFormError('');
        setEditorOpen(true);
    }

    function openEdit(item) {
        setEditingId(item.id);
        setForm({
            title: item.title,
            body: item.body,
            category: item.category,
            is_published: item.is_published,
        });
        setFormError('');
        setEditorOpen(true);
    }

    async function submit(event) {
        event.preventDefault();
        setSaving(true);
        setFormError('');
        try {
            const saved = await saveAnnouncement(
                {
                    title: form.title.trim(),
                    body: form.body.trim(),
                    category: form.category,
                    is_published: form.is_published,
                    ...(editingId ? {} : { created_by: user?.id ?? null }),
                },
                editingId,
            );
            setAnnouncements((prev) => (editingId
                ? prev.map((item) => (item.id === saved.id ? { ...item, ...saved } : item))
                : [saved, ...prev]));
            setMessage(editingId ? 'Announcement updated.' : 'Announcement published.');
            setEditorOpen(false);
        } catch (saveError) {
            setFormError(saveError.message);
        } finally {
            setSaving(false);
        }
    }

    async function confirmArchive() {
        if (!archiving) return;
        setArchiveBusy(true);
        setError('');
        try {
            const updated = await setAnnouncementArchived(archiving, true);
            setAnnouncements((prev) => prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)));
            setMessage('Announcement archived. It is hidden from students until restored.');
            setArchiving(null);
        } catch (archiveError) {
            setError(archiveError.message);
        } finally {
            setArchiveBusy(false);
        }
    }

    async function restore(item) {
        setRestoringId(item.id);
        setError('');
        try {
            const updated = await setAnnouncementArchived(item, false);
            setAnnouncements((prev) => prev.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)));
            setMessage('Announcement restored.');
        } catch (restoreError) {
            setError(restoreError.message);
        } finally {
            setRestoringId(null);
        }
    }

    async function confirmDelete() {
        if (!deleting) return;
        setDeleteBusy(true);
        setError('');
        try {
            await deleteAnnouncement(deleting);
            setAnnouncements((prev) => prev.filter((item) => item.id !== deleting.id));
            setMessage('Announcement deleted.');
            setDeleting(null);
        } catch (deleteError) {
            setError(deleteError.message);
        } finally {
            setDeleteBusy(false);
        }
    }

    if (loading) {
        return (
            <AdminLayout title="Announcements" subtitle="Publish updates to the student portal.">
                <PageSkeleton rows={4} />
            </AdminLayout>
        );
    }

    return (
        <AdminLayout
            title="Announcements"
            subtitle="Publish information, reminders and important notices to every student’s notifications."
        >
            <div className="w-full space-y-4">
                <FormError>{error}</FormError>
                <SuccessNote>{message}</SuccessNote>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap gap-2">
                        <span className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 shadow-sm">{counts.all} total</span>
                        <span className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 shadow-sm">{counts.published} published</span>
                        <span className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-500 shadow-sm">{counts.drafts} draft(s)</span>
                        <span className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-400 shadow-sm">{counts.archived} archived</span>
                    </div>
                    <PrimaryButton type="button" onClick={openCreate} className="shrink-0">
                        <Icon path={ICONS.plus} className="h-4 w-4" /> New announcement
                    </PrimaryButton>
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                    <div className="flex items-center gap-2">
                        <div className="relative min-w-0 flex-1">
                            <Icon path={ICONS.search} className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Search title or content…"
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
                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                            {[
                                { value: '', label: 'All' },
                                { value: 'published', label: 'Published' },
                                { value: 'draft', label: 'Drafts' },
                                { value: 'archived', label: 'Archived' },
                            ].map((filter) => (
                                <button
                                    key={filter.value}
                                    type="button"
                                    onClick={() => setStatusFilter(filter.value)}
                                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                                        statusFilter === filter.value
                                            ? 'bg-[#0E254B] text-white'
                                            : 'border border-slate-200 bg-white text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                                    }`}
                                >
                                    {filter.label}
                                </button>
                            ))}
                            <Select
                                value={categoryFilter}
                                onChange={(event) => setCategoryFilter(event.target.value)}
                                className="w-auto py-2 text-sm font-semibold"
                            >
                                <option value="">All categories</option>
                                {CATEGORIES.map((category) => (
                                    <option key={category.value} value={category.value}>{category.label}</option>
                                ))}
                            </Select>
                            {activeFilters > 0 && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSearch('');
                                        setStatusFilter('');
                                        setCategoryFilter('');
                                    }}
                                    className="text-xs font-semibold text-slate-500 underline-offset-2 hover:text-[#0E254B] hover:underline"
                                >
                                    Clear filters
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {filtered.length === 0 ? (
                    <EmptyState
                        title="No announcements match"
                        message="Create an announcement to keep students informed about deadlines, requirements and office schedules."
                        icon={<Icon path={ICONS.megaphone} className="h-5 w-5" />}
                    />
                ) : (
                    <>
                        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                            {paged.map((item) => (
                            <article key={item.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold ${CATEGORY_STYLE[item.category] ?? CATEGORY_STYLE.info}`}>
                                            {humanize(item.category)}
                                        </span>
                                        <span className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold ${
                                            item.is_archived
                                                ? 'bg-slate-200 text-slate-600'
                                                : item.is_published
                                                    ? 'bg-emerald-50 text-emerald-700'
                                                    : 'bg-slate-100 text-slate-500'
                                        }`}>
                                            {item.is_archived ? 'Archived' : item.is_published ? 'Published' : 'Draft'}
                                        </span>
                                    </div>
                                    <span className="shrink-0 text-[11px] text-slate-400">
                                        {item.is_archived
                                            ? item.archived_at ? `Archived ${formatDate(item.archived_at)}` : 'Archived'
                                            : item.published_at ? formatDate(item.published_at) : 'Not published'}
                                    </span>
                                </div>

                                <h3 className="mt-3 text-base font-extrabold leading-snug text-[#0E254B]">{item.title}</h3>
                                <p className="mt-1 line-clamp-3 flex-1 text-xs leading-relaxed text-slate-500">{item.body}</p>

                                <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-3">
                                    {item.is_archived ? (
                                        <button
                                            type="button"
                                            onClick={() => restore(item)}
                                            disabled={restoringId === item.id}
                                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-60"
                                        >
                                            <Icon path={ICONS.restore} className="h-3.5 w-3.5" />
                                            {restoringId === item.id ? 'Restoring…' : 'Restore'}
                                        </button>
                                    ) : (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => openEdit(item)}
                                                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                            >
                                                <Icon path={ICONS.edit} className="h-3.5 w-3.5" /> Edit
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setArchiving(item)}
                                                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-amber-300 hover:text-amber-800"
                                            >
                                                <Icon path={ICONS.archive} className="h-3.5 w-3.5" /> Archive
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setDeleting(item)}
                                                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-600 transition-colors hover:bg-red-50"
                                            >
                                                <Icon path={ICONS.x} className="h-3.5 w-3.5" /> Delete
                                            </button>
                                        </>
                                    )}
                                </div>
                            </article>
                        ))}
                        </div>

                        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                            <Pagination
                                page={currentPage}
                                pageSize={PAGE_SIZE}
                                total={filtered.length}
                                onPageChange={setPage}
                                noun="announcement"
                                extra={`${counts.all} active · ${counts.archived} archived`}
                            />
                        </div>
                    </>
                )}
            </div>

            <Modal
                open={editorOpen}
                onClose={() => setEditorOpen(false)}
                title={editingId ? 'Edit announcement' : 'New announcement'}
                subtitle="Published announcements appear in the student notifications feed."
                maxWidth="max-w-lg"
            >
                <form onSubmit={submit} className="space-y-4">
                    <Field label="Title" required>
                        <TextInput
                            value={form.title}
                            onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
                            placeholder="e.g. Submission of renewal requirements"
                            required
                        />
                    </Field>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Field label="Category">
                            <Select
                                value={form.category}
                                onChange={(event) => setForm((prev) => ({ ...prev, category: event.target.value }))}
                            >
                                {CATEGORIES.map((category) => (
                                    <option key={category.value} value={category.value}>{category.label}</option>
                                ))}
                            </Select>
                        </Field>
                        <Field label="Visibility">
                            <Select
                                value={form.is_published ? 'published' : 'draft'}
                                onChange={(event) => setForm((prev) => ({ ...prev, is_published: event.target.value === 'published' }))}
                            >
                                <option value="published">Published</option>
                                <option value="draft">Draft (hidden)</option>
                            </Select>
                        </Field>
                    </div>

                    <Field label="Message" required>
                        <Textarea
                            value={form.body}
                            onChange={(event) => setForm((prev) => ({ ...prev, body: event.target.value }))}
                            rows={6}
                            placeholder="Write the announcement exactly as students should read it…"
                            required
                        />
                    </Field>

                    <FormError>{formError}</FormError>

                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <SecondaryButton type="button" onClick={() => setEditorOpen(false)}>Cancel</SecondaryButton>
                        <PrimaryButton type="submit" disabled={saving}>
                            {saving ? 'Saving…' : editingId ? 'Save changes' : 'Publish announcement'}
                        </PrimaryButton>
                    </div>
                </form>
            </Modal>

            <ConfirmDialog
                open={Boolean(archiving)}
                onClose={() => setArchiving(null)}
                onConfirm={confirmArchive}
                title="Archive announcement?"
                message={archiving ? `“${archiving.title}” will be hidden from the student feed and the public site. It stays stored and can be restored anytime.` : ''}
                confirmLabel="Archive announcement"
                busy={archiveBusy}
            />

            <ConfirmDialog
                open={Boolean(deleting)}
                onClose={() => setDeleting(null)}
                onConfirm={confirmDelete}
                title="Delete announcement?"
                message={deleting ? `“${deleting.title}” will be removed from the portal. This cannot be undone.` : ''}
                confirmLabel="Delete"
                danger
                busy={deleteBusy}
            />
        </AdminLayout>
    );
}
