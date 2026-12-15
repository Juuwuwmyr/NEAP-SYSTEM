import { useEffect, useMemo, useState } from 'react';
import AdminLayout from '@/layouts/AdminLayout';
import { fetchActivityLogs } from '@/lib/data';
import { formatDateTime, humanize } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { RecordCard } from '@/components/RecordCard';
import { EmptyState } from '@/components/ui';
import PageSkeleton from '@/components/PageSkeleton';
import { FormError } from '@/components/Form';

const CATEGORIES = [
    'application', 'document', 'auth', 'profile', 'admin', 'announcement', 'settings', 'service', 'release', 'messaging',
];

const CATEGORY_STYLE = {
    application: 'bg-blue-50 text-blue-700',
    document: 'bg-indigo-50 text-indigo-700',
    auth: 'bg-slate-100 text-slate-600',
    profile: 'bg-teal-50 text-teal-700',
    admin: 'bg-red-50 text-red-700',
    announcement: 'bg-amber-50 text-amber-700',
    settings: 'bg-purple-50 text-purple-700',
    service: 'bg-emerald-50 text-emerald-700',
    release: 'bg-green-50 text-green-700',
    messaging: 'bg-cyan-50 text-cyan-700',
};

function csvCell(value) {
    const text = value === null || value === undefined ? '' : String(value);
    return `"${text.replace(/"/g, '""')}"`;
}

export default function AdminActivityLogs() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [logs, setLogs] = useState([]);
    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [expanded, setExpanded] = useState(null);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const rows = await fetchActivityLogs({ limit: 500 });
                if (active) setLogs(rows);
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

    const filtered = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return logs.filter((entry) => {
            if (category && (entry.category ?? '') !== category) return false;
            if (!needle) return true;
            return (
                (entry.description ?? '').toLowerCase().includes(needle) ||
                (entry.user_name ?? '').toLowerCase().includes(needle) ||
                (entry.action ?? '').toLowerCase().includes(needle) ||
                (entry.user_role ?? '').toLowerCase().includes(needle)
            );
        });
    }, [logs, search, category]);

    const todayCount = useMemo(() => {
        const today = new Date().toDateString();
        return logs.filter((entry) => new Date(entry.created_at).toDateString() === today).length;
    }, [logs]);

    const categoryCount = useMemo(() => new Set(logs.map((entry) => entry.category)).size, [logs]);

    function exportCsv() {
        const header = ['Timestamp', 'User', 'Role', 'Category', 'Action', 'Description', 'Subject', 'Properties'];
        const rows = filtered.map((entry) => [
            formatDateTime(entry.created_at),
            entry.user_name ?? 'System',
            entry.user_role ?? '',
            entry.category ?? '',
            entry.action ?? '',
            entry.description ?? '',
            entry.subject_type ? `${entry.subject_type}#${entry.subject_id ?? ''}` : '',
            entry.properties ? JSON.stringify(entry.properties) : '',
        ]);
        const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
        const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `neap-activity-${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        URL.revokeObjectURL(url);
    }

    if (loading) {
        return (
            <AdminLayout title="Activity Logs" subtitle="Append-only audit trail of every action.">
                <PageSkeleton rows={5} />
            </AdminLayout>
        );
    }

    return (
        <AdminLayout
            title="Activity Logs"
            subtitle="Append-only audit trail — every meaningful action across the portal is recorded and cannot be edited."
        >
            <div className="w-full space-y-4">
                <FormError>{error}</FormError>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap gap-2">
                        <span className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 shadow-sm">{logs.length} entries loaded</span>
                        <span className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 shadow-sm">{todayCount} today</span>
                        <span className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 shadow-sm">{categoryCount} categories</span>
                    </div>
                    <button
                        type="button"
                        onClick={exportCsv}
                        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-50"
                    >
                        <Icon path={ICONS.download} className="h-4 w-4" /> Export CSV
                    </button>
                </div>

                <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                    <div className="flex items-center gap-2">
                        <div className="relative min-w-0 flex-1">
                            <Icon path={ICONS.search} className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                placeholder="Search description, user, action…"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-700 focus:border-[#0E254B] focus:outline-none focus:ring-2 focus:ring-[#0E254B]/20"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={() => setFiltersOpen((open) => !open)}
                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors ${
                                category || filtersOpen
                                    ? 'border-[#0E254B] bg-[#0E254B] text-white'
                                    : 'border-slate-200 text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                            }`}
                        >
                            <Icon path={ICONS.filter} className="h-4 w-4" /> Categories
                        </button>
                    </div>

                    {filtersOpen && (
                        <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                            <button
                                type="button"
                                onClick={() => setCategory('')}
                                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                                    !category ? 'bg-[#0E254B] text-white' : 'border border-slate-200 bg-white text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                                }`}
                            >
                                All
                            </button>
                            {CATEGORIES.map((item) => (
                                <button
                                    key={item}
                                    type="button"
                                    onClick={() => setCategory(item)}
                                    className={`rounded-full px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                                        category === item ? 'bg-[#0E254B] text-white' : 'border border-slate-200 bg-white text-slate-600 hover:border-[#0E254B] hover:text-[#0E254B]'
                                    }`}
                                >
                                    {item}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {filtered.length === 0 ? (
                    <EmptyState title="No log entries match" message="Try a different search or category filter." icon={<Icon path={ICONS.chart} className="h-5 w-5" />} />
                ) : (
                    <>
                        <div className="space-y-3 md:hidden">
                            {filtered.map((entry) => (
                                <RecordCard
                                    key={entry.id}
                                    code={humanize(entry.category)}
                                    codeIcon="document"
                                    status={entry.user_role ? humanize(entry.user_role) : 'System'}
                                    statusClass="bg-slate-100 text-slate-600"
                                    title={entry.description}
                                    subtitle={formatDateTime(entry.created_at)}
                                    meta={[
                                        { icon: 'user', text: entry.user_name ?? 'System' },
                                        { icon: 'tag', text: entry.action },
                                    ]}
                                    actions={(
                                        <button
                                            type="button"
                                            onClick={() => setExpanded(expanded === entry.id ? null : entry.id)}
                                            className="inline-flex flex-1 items-center justify-center rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 transition-colors hover:border-[#0E254B] hover:text-[#0E254B]"
                                        >
                                            {expanded === entry.id ? 'Hide details' : 'View details'}
                                        </button>
                                    )}
                                >
                                    {expanded === entry.id && (
                                        <pre className="mt-3 max-h-56 overflow-auto rounded-xl bg-slate-950 p-3 text-[11px] leading-relaxed text-slate-200">
{JSON.stringify({ action: entry.action, category: entry.category, subject: entry.subject_type ? `${entry.subject_type}#${entry.subject_id}` : null, properties: entry.properties }, null, 2)}
                                        </pre>
                                    )}
                                </RecordCard>
                            ))}
                        </div>

                        <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
                            <div className="overflow-x-auto">
                                <table className="data-table w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-slate-200 bg-slate-50">
                                            {['Timestamp', 'User', 'Category', 'Action', 'Description', ''].map((heading, index) => (
                                                <th key={index} className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">{heading}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {filtered.map((entry) => (
                                            <tr key={entry.id} className="align-top transition-colors hover:bg-slate-50">
                                                <td data-label="Timestamp" className="whitespace-nowrap px-5 py-3 text-xs text-slate-500">{formatDateTime(entry.created_at)}</td>
                                                <td data-label="User" className="px-5 py-3">
                                                    <p className="font-semibold text-slate-700">{entry.user_name ?? 'System'}</p>
                                                    <p className="text-[11px] capitalize text-slate-400">{entry.user_role ?? '—'}</p>
                                                </td>
                                                <td data-label="Category" className="px-5 py-3">
                                                    <span className={`inline-flex rounded-full px-2.5 py-1 text-[10.5px] font-bold capitalize ${CATEGORY_STYLE[entry.category] ?? 'bg-slate-100 text-slate-600'}`}>
                                                        {entry.category ?? 'other'}
                                                    </span>
                                                </td>
                                                <td data-label="Action" className="px-5 py-3 font-mono text-[11px] text-slate-500">{entry.action}</td>
                                                <td data-label="Description" className="max-w-md px-5 py-3 text-xs leading-relaxed text-slate-600">{entry.description}</td>
                                                <td data-label="Details" className="px-5 py-3 text-right">
                                                    {entry.properties && (
                                                        <button
                                                            type="button"
                                                            onClick={() => setExpanded(expanded === entry.id ? null : entry.id)}
                                                            className="text-xs font-semibold text-slate-400 hover:text-[#0E254B]"
                                                        >
                                                            {expanded === entry.id ? 'Hide' : 'Details'}
                                                        </button>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            {expanded && filtered.some((entry) => entry.id === expanded) && (
                                <pre className="max-h-64 overflow-auto border-t border-slate-200 bg-slate-950 p-4 text-[11px] leading-relaxed text-slate-200">
{JSON.stringify(filtered.find((entry) => entry.id === expanded)?.properties ?? {}, null, 2)}
                                </pre>
                            )}
                        </div>
                    </>
                )}

                <p className="text-center text-[11px] text-slate-400">
                    Showing the latest {logs.length} entries. Activity logs are append-only — no edit or delete action is exposed.
                </p>
            </div>
        </AdminLayout>
    );
}
