import { useState } from 'react';
import { Head, Link, router, useForm } from '@inertiajs/react';
import AdminLayout from '@/Layouts/AdminLayout';
import Modal from '@/Components/Modal';

const CATEGORY_STYLES = {
    important: 'bg-red-100 text-red-700',
    reminder: 'bg-blue-100 text-blue-700',
    info: 'bg-slate-100 text-slate-600',
};

const inputClass = 'w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0E254B]/20 focus:border-[#0E254B] transition-colors';
const labelClass = 'block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5';

function Pagination({ links }) {
    if (!links || links.length <= 3) return null;

    return (
        <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
            {links.map((link, i) => {
                const label = link.label.replace('&laquo;', '«').replace('&raquo;', '»');
                if (!link.url) {
                    return <span key={i} className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 bg-white border border-slate-200">{label}</span>;
                }
                return (
                    <Link
                        key={i}
                        href={link.url}
                        preserveScroll
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                            link.active ? 'bg-[#0E254B] border-[#0E254B] text-white' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                    >
                        {label}
                    </Link>
                );
            })}
        </div>
    );
}

export default function Announcements({ announcements, categories = ['important', 'reminder', 'info'] }) {
    const [composerOpen, setComposerOpen] = useState(false);
    const form = useForm({ title: '', body: '', category: 'info', id: null });

    const isEditing = Boolean(form.data.id);

    const openComposer = () => {
        if (!isEditing) form.reset();
        form.clearErrors();
        setComposerOpen(true);
    };

    const startEdit = (announcement) => {
        form.setData({
            id: announcement.id,
            title: announcement.title,
            body: announcement.body,
            category: announcement.category,
        });
        form.clearErrors();
        setComposerOpen(true);
    };

    const cancelEdit = () => {
        form.reset();
        form.clearErrors();
        setComposerOpen(false);
    };

    const submit = (e) => {
        e.preventDefault();
        if (form.processing) return;
        if (isEditing) {
            form.patch(route('admin.announcements.update', form.data.id), {
                preserveScroll: true,
                onSuccess: () => {
                    form.reset();
                    setComposerOpen(false);
                },
            });
        } else {
            form.post(route('admin.announcements.store'), {
                preserveScroll: true,
                onSuccess: () => {
                    form.reset();
                    setComposerOpen(false);
                },
            });
        }
    };

    const toggle = (announcement) => {
        router.post(route('admin.announcements.toggle', announcement.id), {}, { preserveScroll: true });
    };

    const destroy = (announcement) => {
        if (! window.confirm(`Delete “${announcement.title}”?`)) return;
        router.delete(route('admin.announcements.destroy', announcement.id), { preserveScroll: true });
    };

    const formatDate = (value) => value
        ? new Date(value).toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' })
        : '—';

    return (
        <>
            <Head title="Announcements – E-NEAP" />
            <AdminLayout
                title="Announcements"
                subtitle="Publish updates that students see in the Notifications & Announcements page."
                active="announcements"
                headerExtra={
                    <button
                        type="button"
                        onClick={openComposer}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#C92A2A] text-white text-sm font-bold hover:bg-[#AD2121] transition-colors shadow-sm"
                    >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                        </svg>
                        New Announcement
                    </button>
                }
            >
                <div className="space-y-4">
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm divide-y divide-slate-100 overflow-hidden">
                        {announcements.data.length === 0 ? (
                            <p className="px-6 py-14 text-center text-sm text-slate-400">
                                No announcements yet. Publish the first one using “New Announcement”.
                            </p>
                        ) : announcements.data.map((a) => (
                                <div key={a.id} className={`px-5 py-4 ${a.is_published ? '' : 'bg-slate-50/70'}`}>
                                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${CATEGORY_STYLES[a.category] ?? CATEGORY_STYLES.info}`}>
                                            {a.category}
                                        </span>
                                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${a.is_published ? 'bg-green-100 text-green-700' : 'bg-slate-200 text-slate-500'}`}>
                                            {a.is_published ? 'Published' : 'Hidden'}
                                        </span>
                                        <span className="text-[11px] text-slate-400">{formatDate(a.published_at ?? a.created_at)}</span>
                                        <span className="text-[11px] text-slate-300">•</span>
                                        <span className="text-[11px] text-slate-400">{a.creator?.name ?? 'NEAP Admin'}</span>
                                    </div>

                                    <p className="text-sm font-bold text-[#0E254B] leading-snug">{a.title}</p>
                                    <p className="text-sm text-slate-600 mt-1 leading-relaxed whitespace-pre-line">{a.body}</p>

                                    <div className="flex flex-wrap items-center gap-2 mt-3">
                                        <button
                                            type="button"
                                            onClick={() => startEdit(a)}
                                            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[#0E254B] bg-slate-100 hover:bg-slate-200 transition-colors"
                                        >
                                            Edit
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => toggle(a)}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                                                a.is_published ? 'text-amber-600 bg-amber-50 hover:bg-amber-100' : 'text-green-700 bg-green-50 hover:bg-green-100'
                                            }`}
                                        >
                                            {a.is_published ? 'Hide from students' : 'Publish'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => destroy(a)}
                                            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 transition-colors"
                                        >
                                            Delete
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>

                        <Pagination links={announcements.links} />
                </div>
            </AdminLayout>

            <Modal
                open={composerOpen}
                onClose={cancelEdit}
                eyebrow="Announcements"
                title={isEditing ? 'Edit Announcement' : 'New Announcement'}
                subtitle={isEditing
                    ? 'Update the message shown to students in their portal.'
                    : 'Published announcements appear immediately in the student portal.'}
                maxWidth="max-w-2xl"
            >
                <form onSubmit={submit} className="space-y-4">
                    <div>
                        <label className={labelClass}>Title</label>
                        <input
                            type="text"
                            value={form.data.title}
                            onChange={(e) => form.setData('title', e.target.value)}
                            className={inputClass}
                            placeholder="e.g. Application deadline extended"
                        />
                        {form.errors.title && <p className="text-red-500 text-xs mt-1">{form.errors.title}</p>}
                    </div>

                    <div>
                        <label className={labelClass}>Message</label>
                        <textarea
                            rows={6}
                            value={form.data.body}
                            onChange={(e) => form.setData('body', e.target.value)}
                            className={`${inputClass} resize-y`}
                            placeholder="Write the announcement for students…"
                        />
                        {form.errors.body && <p className="text-red-500 text-xs mt-1">{form.errors.body}</p>}
                    </div>

                    <div>
                        <label className={labelClass}>Category</label>
                        <select value={form.data.category} onChange={(e) => form.setData('category', e.target.value)} className={inputClass}>
                            {categories.map((c) => (
                                <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</option>
                            ))}
                        </select>
                        {form.errors.category && <p className="text-red-500 text-xs mt-1">{form.errors.category}</p>}
                    </div>

                    <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                        <button
                            type="button"
                            onClick={cancelEdit}
                            className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={form.processing}
                            className="px-5 py-2.5 rounded-xl bg-[#C92A2A] text-white text-sm font-bold hover:bg-[#AD2121] disabled:opacity-50 transition-colors"
                        >
                            {form.processing ? 'Saving…' : isEditing ? 'Save Changes' : 'Publish Announcement'}
                        </button>
                    </div>
                </form>
            </Modal>
        </>
    );
}
