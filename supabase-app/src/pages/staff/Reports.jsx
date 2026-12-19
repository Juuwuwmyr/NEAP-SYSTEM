import { useCallback, useEffect, useMemo, useState } from 'react';
import StaffLayout from '@/layouts/StaffLayout';
import {
    fetchGrantPrograms,
    fetchProgramPeriods,
    fetchReportApplications,
    fetchReportBeneficiaries,
    fetchReportDocumentVerification,
    fetchReportProgramOverview,
    fetchReportReleases,
    fetchReportService,
    fetchReportStaffPerformance,
    rpcErrorMessage,
} from '@/lib/data';
import { documentLabel } from '@/constants/scholarship';
import { APPLICATION_STATUS, DOCUMENT_STATUS, formatDate, formatMoney, humanize } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { EmptyState, SectionCard, StatusChip } from '@/components/ui';
import PageSkeleton from '@/components/PageSkeleton';
import { FormError, PrimaryButton, Select, Spinner, SuccessNote } from '@/components/Form';
import { useStaffCapabilities } from './useCapabilities';

const CARD = 'rounded-xl border border-[#DDE3EC] bg-white shadow-[0_1px_2px_rgba(16,41,79,0.04)]';

const TABS = [
    { key: 'overview', label: 'Overview' },
    { key: 'applications', label: 'Applications' },
    { key: 'documents', label: 'Documents' },
    { key: 'beneficiaries', label: 'Beneficiaries' },
    { key: 'releases', label: 'Releases' },
    { key: 'service', label: 'Service' },
    { key: 'staff', label: 'Staff performance' },
];

const GROUP_BY = [
    { value: 'status', label: 'Status' },
    { value: 'barangay', label: 'Barangay' },
    { value: 'year_level', label: 'Year level' },
    { value: 'school_type', label: 'School type' },
    { value: 'status_barangay', label: 'Status × Barangay' },
    { value: 'month', label: 'Month submitted' },
];

const BENEFICIARY_STATUS = {
    active: { label: 'Active', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    inactive: { label: 'Inactive', cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
    withdrawn: { label: 'Withdrawn', cls: 'bg-red-50 text-red-700 ring-red-200' },
    graduated: { label: 'Graduated', cls: 'bg-sky-50 text-sky-700 ring-sky-200' },
    completed: { label: 'Completed', cls: 'bg-[#E9F4EE] text-[#276749] ring-emerald-200' },
};

const ACTIVITY_STATUS = {
    planned: { label: 'Planned', cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
    ongoing: { label: 'Ongoing', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
    completed: { label: 'Completed', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    cancelled: { label: 'Cancelled', cls: 'bg-red-50 text-red-700 ring-red-200' },
};

const LEVEL_LABELS = { college: 'College', shs: 'SHS' };

const EMPTY_REPORTS = {
    overview: null,
    applications: [],
    documents: [],
    beneficiaries: [],
    releases: [],
    service: [],
    staff: [],
};

const BTN_OUTLINE =
    'inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60';

function levelLabel(level) {
    if (!level) return '—';
    return LEVEL_LABELS[level] ?? level;
}

function formatCell(value) {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    return String(value);
}

function normalizeOverview(raw) {
    const data = raw && typeof raw === 'object' ? raw : {};
    const applicationMap = data.applications && typeof data.applications === 'object' ? data.applications : {};
    const counts = Object.fromEntries(
        Object.entries(applicationMap).map(([key, value]) => [key, Number(value ?? 0)])
    );
    const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
    const amounts = data.amounts ?? {};
    const documents = data.documents ?? {};
    const waitlisted = data.waitlisted ?? {};
    const service = data.service ?? {};
    const levels = Array.isArray(data.levels) ? data.levels : [];
    return {
        counts,
        total,
        approved: Number(data.approved ?? 0),
        rejected: Number(data.rejected ?? 0),
        waitlisted: {
            waiting: Number(waitlisted.waiting ?? 0),
            promoted: Number(waitlisted.promoted ?? 0),
            closed: Number(waitlisted.closed ?? 0),
        },
        beneficiariesActive: Number(data.beneficiaries_active ?? 0),
        amounts: {
            allocated: Number(amounts.allocated ?? 0),
            scheduled: Number(amounts.scheduled ?? 0),
            released: Number(amounts.released ?? 0),
            claimed: Number(amounts.claimed ?? 0),
            cancelled: Number(amounts.cancelled ?? 0),
        },
        documents: {
            awaiting: Number(documents.awaiting_verification ?? 0),
            forCorrection: Number(documents.for_correction ?? 0),
            rejected: Number(documents.rejected ?? 0),
            verified: Number(documents.verified ?? 0),
        },
        openRequests: Number(data.open_requests ?? 0),
        service: {
            activities: Number(service.activities ?? 0),
            completedParticipations: Number(service.completed_participations ?? 0),
        },
        levels,
    };
}

// ── CSV export (client-side, from the same report RPC data) ─────────────────

function csvCell(value) {
    if (value === null || value === undefined) return '';
    const text = String(value);
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function downloadCsv(filename, header, rows) {
    const lines = [header.map(csvCell).join(','), ...rows.map((row) => row.map(csvCell).join(','))];
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

// ── Small presentational helpers ─────────────────────────────────────────────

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

function ReportTable({ columns, rows, rowKey, emptyMessage = 'No data recorded for this period yet.' }) {
    if (!rows || rows.length === 0) {
        return (
            <EmptyState
                title="Nothing to show"
                message={emptyMessage}
                icon={<Icon path={ICONS.chart} className="h-5 w-5" />}
            />
        );
    }
    return (
        <>
            <div className="space-y-2.5 md:hidden">
                {rows.map((row, index) => (
                    <div key={rowKey ? rowKey(row, index) : index} className={`${CARD} p-3.5`}>
                        <dl className="space-y-1.5">
                            {columns.map((column) => (
                                <div key={column.key} className="flex items-start justify-between gap-3">
                                    <dt className="shrink-0 text-[11.5px] font-semibold text-slate-400">{column.label}</dt>
                                    <dd className="min-w-0 break-words text-right text-[12.5px] font-medium text-slate-700">
                                        {column.render ? column.render(row) : formatCell(row[column.key])}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    </div>
                ))}
            </div>
            <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
                <div className="overflow-x-auto">
                    <table className="data-table w-full text-sm">
                        <thead>
                            <tr className="border-b border-slate-200 bg-slate-50">
                                {columns.map((column) => (
                                    <th
                                        key={column.key}
                                        className={`whitespace-nowrap px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-500 ${
                                            column.align === 'right' ? 'text-right' : 'text-left'
                                        }`}
                                    >
                                        {column.label}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {rows.map((row, index) => (
                                <tr key={rowKey ? rowKey(row, index) : index} className="transition-colors hover:bg-slate-50">
                                    {columns.map((column) => (
                                        <td
                                            key={column.key}
                                            data-label={column.label}
                                            className={`px-5 py-3 ${
                                                column.align === 'right' ? 'text-right tabular-nums' : ''
                                            } ${column.cellClass ?? 'text-slate-700'}`}
                                        >
                                            {column.render ? column.render(row) : formatCell(row[column.key])}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </>
    );
}

function groupKeyLabel(key, groupBy) {
    if (key === null || key === undefined || key === '') return '—';
    if (groupBy === 'status' || groupBy === 'status_barangay') {
        return String(key)
            .split('|')
            .map((part) => APPLICATION_STATUS[part]?.label ?? humanize(part))
            .join(' · ');
    }
    return String(key);
}

function applicationChip(status) {
    const meta = APPLICATION_STATUS[status] ?? { label: humanize(status), cls: 'bg-slate-100 text-slate-600 ring-slate-200' };
    return <StatusChip label={meta.label} cls={meta.cls} />;
}

function documentStatusChip(status) {
    const meta = DOCUMENT_STATUS[status] ?? { label: humanize(status), cls: 'bg-slate-100 text-slate-600 ring-slate-200' };
    return <StatusChip label={meta.label} cls={meta.cls} />;
}

function beneficiaryChip(status) {
    const meta = BENEFICIARY_STATUS[status] ?? { label: humanize(status), cls: 'bg-slate-100 text-slate-600 ring-slate-200' };
    return <StatusChip label={meta.label} cls={meta.cls} />;
}

function activityChip(status) {
    const meta = ACTIVITY_STATUS[status] ?? { label: humanize(status), cls: 'bg-slate-100 text-slate-600 ring-slate-200' };
    return <StatusChip label={meta.label} cls={meta.cls} />;
}

export default function Reports() {
    const { loading: capabilitiesLoading, can } = useStaffCapabilities();
    const canView = can('report.view');
    const canExport = can('report.export');

    const [periods, setPeriods] = useState([]);
    const [programs, setPrograms] = useState([]);
    const [metaError, setMetaError] = useState('');

    const [periodId, setPeriodId] = useState('');
    const [tab, setTab] = useState('overview');
    const [groupBy, setGroupBy] = useState('status');
    const [benStatus, setBenStatus] = useState('');

    const [loading, setLoading] = useState(true);
    const [reportError, setReportError] = useState('');
    const [reports, setReports] = useState(EMPTY_REPORTS);

    const [exporting, setExporting] = useState(false);
    const [exportError, setExportError] = useState('');
    const [message, setMessage] = useState('');

    // Filter metadata: periods + grant level catalogue.
    useEffect(() => {
        if (capabilitiesLoading || !canView) return undefined;
        let active = true;
        (async () => {
            try {
                const [periodRows, programRows] = await Promise.all([fetchProgramPeriods(), fetchGrantPrograms()]);
                if (!active) return;
                setPeriods(periodRows ?? []);
                setPrograms(programRows ?? []);
                setMetaError('');
            } catch (loadError) {
                if (active) setMetaError(loadError.message ?? 'Could not load report filters.');
            }
        })();
        return () => {
            active = false;
        };
    }, [capabilitiesLoading, canView]);

    const loadReports = useCallback(async () => {
        const pid = periodId ? Number(periodId) : null;
        setLoading(true);
        setReportError('');
        try {
            const [overview, applications, documents, beneficiaries, releases, service, staff] = await Promise.all([
                fetchReportProgramOverview(pid),
                fetchReportApplications({ periodId: pid, groupBy }),
                fetchReportDocumentVerification(pid),
                fetchReportBeneficiaries({ periodId: pid, status: benStatus || null }),
                fetchReportReleases(pid),
                fetchReportService(pid),
                fetchReportStaffPerformance({ periodId: pid }),
            ]);
            setReports({
                overview: overview ?? null,
                applications: applications ?? [],
                documents: documents ?? [],
                beneficiaries: beneficiaries ?? [],
                releases: releases ?? [],
                service: service ?? [],
                staff: staff ?? [],
            });
        } catch (loadError) {
            setReportError(rpcErrorMessage(loadError, 'Could not load the selected reports.'));
        } finally {
            setLoading(false);
        }
    }, [periodId, groupBy, benStatus]);

    useEffect(() => {
        if (capabilitiesLoading || !canView) return;
        loadReports();
    }, [capabilitiesLoading, canView, loadReports]);

    const ov = useMemo(() => normalizeOverview(reports.overview), [reports.overview]);

    const grantLevelLabels = useMemo(() => {
        const map = new Map();
        (programs ?? []).forEach((program) => {
            (program.levels ?? []).forEach((level) => {
                map.set(level.id, {
                    label: `${program.name} — ${level.label}`,
                    code: level.code,
                    level: program.level ?? level.level ?? null,
                });
            });
        });
        return map;
    }, [programs]);

    const applicationColumns = useMemo(
        () => [
            {
                key: 'group_key',
                label: 'Group',
                render: (row) => <span className="font-semibold text-slate-800">{groupKeyLabel(row.group_key, groupBy)}</span>,
            },
            { key: 'status', label: 'Status', render: (row) => applicationChip(row.status) },
            { key: 'total', label: 'Total', align: 'right', cellClass: 'font-semibold text-slate-800' },
        ],
        [groupBy]
    );

    const documentColumns = useMemo(
        () => [
            {
                key: 'document_type',
                label: 'Document type',
                render: (row) => <span className="font-semibold text-slate-800">{documentLabel(row.document_type)}</span>,
            },
            { key: 'document_status', label: 'Document status', render: (row) => documentStatusChip(row.document_status) },
            { key: 'total', label: 'Total', align: 'right', cellClass: 'font-semibold text-slate-800' },
            {
                key: 'avg_hours_to_decision',
                label: 'Avg. hours to decision',
                align: 'right',
                render: (row) =>
                    row.avg_hours_to_decision === null || row.avg_hours_to_decision === undefined
                        ? '—'
                        : `${Number(row.avg_hours_to_decision).toFixed(1)} h`,
            },
        ],
        []
    );

    const beneficiaryColumns = useMemo(
        () => [
            {
                key: 'period_id',
                label: 'Period ID',
                cellClass: 'font-mono text-[11px] text-slate-500',
                render: (row) => (row.period_id ? `#${row.period_id}` : '—'),
            },
            {
                key: 'academic_year',
                label: 'Academic year',
                render: (row) => <span className="font-semibold text-slate-800">{row.academic_year ?? '—'}</span>,
            },
            { key: 'semester', label: 'Semester' },
            { key: 'level', label: 'Level', render: (row) => levelLabel(row.level) },
            { key: 'status', label: 'Status', render: (row) => beneficiaryChip(row.status) },
            { key: 'total', label: 'Total', align: 'right', cellClass: 'font-semibold text-slate-800' },
        ],
        []
    );

    const releaseColumns = useMemo(
        () => [
            {
                key: 'grant_level_id',
                label: 'Grant level',
                render: (row) => {
                    const info = grantLevelLabels.get(row.grant_level_id);
                    return (
                        <div>
                            <p className="font-semibold text-slate-800">{info?.label ?? `Grant level #${row.grant_level_id}`}</p>
                            <p className="text-[11px] text-slate-400">ID #{row.grant_level_id}</p>
                        </div>
                    );
                },
            },
            { key: 'level', label: 'Level', render: (row) => levelLabel(row.level) },
            { key: 'allocation_total', label: 'Allocated', align: 'right', render: (row) => formatMoney(row.allocation_total) },
            { key: 'scheduled', label: 'Scheduled', align: 'right', render: (row) => formatMoney(row.scheduled) },
            { key: 'released', label: 'Released', align: 'right', render: (row) => formatMoney(row.released) },
            { key: 'claimed', label: 'Claimed', align: 'right', render: (row) => formatMoney(row.claimed) },
            { key: 'cancelled', label: 'Cancelled', align: 'right', render: (row) => formatMoney(row.cancelled) },
            {
                key: 'remaining',
                label: 'Remaining',
                align: 'right',
                cellClass: 'font-semibold text-slate-800',
                render: (row) => formatMoney(row.remaining),
            },
        ],
        [grantLevelLabels]
    );

    const serviceColumns = useMemo(
        () => [
            {
                key: 'service_activity_id',
                label: 'Activity ID',
                cellClass: 'font-mono text-[11px] text-slate-500',
                render: (row) => `#${row.service_activity_id}`,
            },
            {
                key: 'title',
                label: 'Activity',
                render: (row) => <span className="font-semibold text-slate-800">{row.title ?? '—'}</span>,
            },
            { key: 'activity_date', label: 'Date', render: (row) => (row.activity_date ? formatDate(row.activity_date) : '—') },
            { key: 'status', label: 'Status', render: (row) => activityChip(row.status) },
            { key: 'assigned', label: 'Assigned', align: 'right' },
            { key: 'attended', label: 'Attended', align: 'right' },
            { key: 'completed', label: 'Completed', align: 'right' },
            { key: 'absent', label: 'Absent', align: 'right' },
        ],
        []
    );

    const staffColumns = useMemo(
        () => [
            {
                key: 'actor_id',
                label: 'Actor ID',
                cellClass: 'font-mono text-[11px] text-slate-500',
                render: (row) => (
                    <span title={row.actor_id ?? ''}>{row.actor_id ? `${String(row.actor_id).slice(0, 8)}…` : '—'}</span>
                ),
            },
            {
                key: 'full_name',
                label: 'Staff member',
                render: (row) => <span className="font-semibold text-slate-800">{row.full_name ?? '—'}</span>,
            },
            { key: 'accepted', label: 'Accepted', align: 'right' },
            { key: 'evaluations', label: 'Evaluations', align: 'right' },
            { key: 'endorsements', label: 'Endorsements', align: 'right' },
            { key: 'decisions', label: 'Decisions', align: 'right' },
            { key: 'documents_decided', label: 'Documents decided', align: 'right' },
            { key: 'releases_recorded', label: 'Releases recorded', align: 'right' },
        ],
        []
    );

    const levelColumns = useMemo(
        () => [
            {
                key: 'label',
                label: 'Grant level',
                render: (row) => (
                    <div>
                        <p className="font-semibold text-slate-800">{row.label ?? row.code ?? '—'}</p>
                        <p className="text-[11px] text-slate-400">
                            {levelLabel(row.level)}
                            {row.code ? ` · ${row.code}` : ''}
                        </p>
                    </div>
                ),
            },
            { key: 'amount', label: 'Amount', align: 'right', render: (row) => formatMoney(row.amount) },
            {
                key: 'slots',
                label: 'Slots',
                align: 'right',
                render: (row) => (row.slots === null || row.slots === undefined ? 'Unlimited' : row.slots),
            },
            { key: 'beneficiaries', label: 'Active beneficiaries', align: 'right' },
            {
                key: 'remaining_slots',
                label: 'Remaining slots',
                align: 'right',
                render: (row) => (row.remaining_slots === null || row.remaining_slots === undefined ? '—' : row.remaining_slots),
            },
        ],
        []
    );

    const selectedPeriod = periods.find((period) => String(period.id) === periodId) ?? null;

    function buildExport() {
        switch (tab) {
            case 'overview':
                return {
                    header: ['metric', 'value'],
                    rows: [
                        ['applications_total', ov.total],
                        ['applications_approved', ov.approved],
                        ['applications_rejected', ov.rejected],
                        ['waitlisted_waiting', ov.waitlisted.waiting],
                        ['waitlisted_promoted', ov.waitlisted.promoted],
                        ['waitlisted_closed', ov.waitlisted.closed],
                        ['beneficiaries_active', ov.beneficiariesActive],
                        ['documents_verified', ov.documents.verified],
                        ['documents_awaiting_verification', ov.documents.awaiting],
                        ['documents_for_correction', ov.documents.forCorrection],
                        ['documents_rejected', ov.documents.rejected],
                        ['open_document_requests', ov.openRequests],
                        ['service_activities', ov.service.activities],
                        ['service_completed_participations', ov.service.completedParticipations],
                        ['amounts_allocated', ov.amounts.allocated],
                        ['amounts_scheduled', ov.amounts.scheduled],
                        ['amounts_released', ov.amounts.released],
                        ['amounts_claimed', ov.amounts.claimed],
                        ['amounts_cancelled', ov.amounts.cancelled],
                    ],
                };
            case 'applications':
                return {
                    header: ['group_key', 'status', 'total'],
                    rows: reports.applications.map((row) => [row.group_key, row.status, row.total]),
                };
            case 'documents':
                return {
                    header: ['document_type', 'document_status', 'total', 'avg_hours_to_decision'],
                    rows: reports.documents.map((row) => [
                        row.document_type,
                        row.document_status,
                        row.total,
                        row.avg_hours_to_decision,
                    ]),
                };
            case 'beneficiaries':
                return {
                    header: ['period_id', 'academic_year', 'semester', 'level', 'status', 'total'],
                    rows: reports.beneficiaries.map((row) => [
                        row.period_id,
                        row.academic_year,
                        row.semester,
                        row.level,
                        row.status,
                        row.total,
                    ]),
                };
            case 'releases':
                return {
                    header: ['grant_level_id', 'level', 'allocation_total', 'scheduled', 'released', 'claimed', 'cancelled', 'remaining'],
                    rows: reports.releases.map((row) => [
                        row.grant_level_id,
                        row.level,
                        row.allocation_total,
                        row.scheduled,
                        row.released,
                        row.claimed,
                        row.cancelled,
                        row.remaining,
                    ]),
                };
            case 'service':
                return {
                    header: ['service_activity_id', 'title', 'activity_date', 'status', 'assigned', 'attended', 'completed', 'absent'],
                    rows: reports.service.map((row) => [
                        row.service_activity_id,
                        row.title,
                        row.activity_date,
                        row.status,
                        row.assigned,
                        row.attended,
                        row.completed,
                        row.absent,
                    ]),
                };
            case 'staff':
            default:
                return {
                    header: ['actor_id', 'full_name', 'accepted', 'evaluations', 'endorsements', 'decisions', 'documents_decided', 'releases_recorded'],
                    rows: reports.staff.map((row) => [
                        row.actor_id,
                        row.full_name,
                        row.accepted,
                        row.evaluations,
                        row.endorsements,
                        row.decisions,
                        row.documents_decided,
                        row.releases_recorded,
                    ]),
                };
        }
    }

    async function handleExport() {
        if (!canExport || exporting || !canView) return;
        setExportError('');
        setMessage('');
        setExporting(true);
        try {
            // Yield once so the busy state paints before the CSV is built.
            await new Promise((resolve) => window.setTimeout(resolve, 60));
            const { header, rows } = buildExport();
            const slug = selectedPeriod
                ? `${selectedPeriod.academic_year ?? 'period'}-${selectedPeriod.semester ?? ''}`
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '-')
                      .replace(/^-+|-+$/g, '')
                : 'all-periods';
            const filename = `neap-${tab}-report-${slug}-${new Date().toISOString().slice(0, 10)}.csv`;
            downloadCsv(filename, header, rows);
            setMessage(`Exported ${rows.length} row${rows.length === 1 ? '' : 's'} from the ${TABS.find((item) => item.key === tab)?.label ?? tab} report to CSV.`);
        } catch (exportFailure) {
            setExportError(exportFailure.message ?? 'Could not export the report.');
        } finally {
            setExporting(false);
        }
    }

    if (capabilitiesLoading || (canView && loading && !reports.overview)) {
        return (
            <StaffLayout
                title="Reports"
                subtitle="Program overview and aggregate reports per program period, with CSV export."
            >
                <PageSkeleton rows={4} />
            </StaffLayout>
        );
    }

    if (!canView) {
        return (
            <StaffLayout
                title="Reports"
                subtitle="Program overview and aggregate reports per program period, with CSV export."
            >
                <div className="w-full">
                    <div className="rounded-2xl border border-slate-200/80 bg-white p-6 text-center shadow-sm">
                        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-50 text-slate-400 ring-1 ring-slate-200">
                            <Icon path={ICONS.lock} className="h-5 w-5" />
                        </div>
                        <p className="text-sm font-bold text-slate-700">Reports are not available for your account</p>
                        <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-400">
                            Viewing program reports requires the report-view capability. Ask an administrator if you need
                            access to these reports.
                        </p>
                    </div>
                </div>
            </StaffLayout>
        );
    }

    return (
        <StaffLayout
            title="Reports"
            subtitle="Program overview and aggregate reports per program period, with CSV export."
        >
            <div className="w-full space-y-4">
                <FormError>{reportError || metaError || exportError}</FormError>
                {message && <SuccessNote>{message}</SuccessNote>}

                <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                    <div className="flex flex-wrap items-center gap-2">
                        <div className="flex min-w-[220px] flex-1 items-center gap-2">
                            <label htmlFor="report-period" className="shrink-0 text-[11.5px] font-bold text-slate-500">
                                Period
                            </label>
                            <Select
                                id="report-period"
                                value={periodId}
                                onChange={(event) => setPeriodId(event.target.value)}
                                className="!py-2"
                            >
                                <option value="">All periods</option>
                                {periods.map((period) => (
                                    <option key={period.id} value={String(period.id)}>
                                        {period.academic_year} · {period.semester}
                                        {period.status ? ` (${period.status})` : ''}
                                    </option>
                                ))}
                            </Select>
                            {loading && <Spinner className="h-4 w-4 text-slate-400" label="Updating reports" />}
                        </div>
                        <div className="flex items-center gap-2">
                            <button type="button" onClick={() => window.print()} className={BTN_OUTLINE}>
                                <Icon path={ICONS.print} className="h-4 w-4" />
                                Print
                            </button>
                            <PrimaryButton
                                type="button"
                                onClick={handleExport}
                                busy={exporting}
                                disabled={!canExport}
                                title={!canExport ? 'Requires the report-export capability' : undefined}
                            >
                                {!exporting && <Icon path={ICONS.download} className="h-4 w-4" />}
                                Export CSV
                            </PrimaryButton>
                        </div>
                    </div>
                    {!canExport && (
                        <p className="mt-2 flex items-start gap-2 text-[11.5px] leading-relaxed text-slate-400">
                            <Icon path={ICONS.lock} className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            Exporting to CSV requires the report-export capability. You can still view and print the reports.
                        </p>
                    )}
                </div>

                <div className="flex gap-1.5 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
                    {TABS.map((item) => (
                        <button
                            key={item.key}
                            type="button"
                            onClick={() => setTab(item.key)}
                            className={`inline-flex shrink-0 items-center rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                                tab === item.key ? 'bg-[#0E254B] text-white' : 'text-slate-600 hover:bg-slate-50 hover:text-[#0E254B]'
                            }`}
                        >
                            {item.label}
                        </button>
                    ))}
                </div>

                {tab === 'overview' && (
                    <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                            <MetricCard label="Applications" value={ov.total} icon={ICONS.clipboard} iconCls="text-[#315B91]" />
                            <MetricCard label="Approved" value={ov.approved} icon={ICONS.check} iconCls="text-[#2F7D4F]" />
                            <MetricCard label="Rejected" value={ov.rejected} icon={ICONS.x} iconCls="text-[#B83A3A]" />
                            <MetricCard label="Waitlisted (waiting)" value={ov.waitlisted.waiting} icon={ICONS.list} iconCls="text-[#7C5CBF]" />
                            <MetricCard label="Active beneficiaries" value={ov.beneficiariesActive} icon={ICONS.users} iconCls="text-[#315B91]" />
                            <MetricCard label="Verified documents" value={ov.documents.verified} icon={ICONS.shield} iconCls="text-[#2F7D4F]" />
                            <MetricCard label="Awaiting verification" value={ov.documents.awaiting} icon={ICONS.eye} iconCls="text-[#9A6A10]" />
                            <MetricCard label="For correction" value={ov.documents.forCorrection} icon={ICONS.edit} iconCls="text-[#C2701E]" />
                            <MetricCard label="Open document requests" value={ov.openRequests} icon={ICONS.mail} iconCls="text-[#315B91]" />
                            <MetricCard label="Service activities" value={ov.service.activities} icon={ICONS.heart} iconCls="text-[#B83A3A]" />
                        </div>

                        <SectionCard
                            title="Release amounts"
                            subtitle="Allocated counts non-cancelled allocations; release amounts exclude archived releases."
                        >
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
                                {[
                                    { label: 'Allocated', value: ov.amounts.allocated, icon: ICONS.money, iconCls: 'text-[#315B91]' },
                                    { label: 'Scheduled', value: ov.amounts.scheduled, icon: ICONS.calendar, iconCls: 'text-[#9A6A10]' },
                                    { label: 'Released', value: ov.amounts.released, icon: ICONS.send, iconCls: 'text-[#315B91]' },
                                    { label: 'Claimed', value: ov.amounts.claimed, icon: ICONS.check, iconCls: 'text-[#2F7D4F]' },
                                    { label: 'Cancelled', value: ov.amounts.cancelled, icon: ICONS.x, iconCls: 'text-[#B83A3A]' },
                                ].map((item) => (
                                    <div key={item.label} className={`${CARD} px-4 py-3`}>
                                        <div className="flex items-center justify-between gap-2">
                                            <p className="text-[11px] font-semibold text-[#718096]">{item.label}</p>
                                            <Icon path={item.icon} className={`h-4 w-4 shrink-0 ${item.iconCls}`} />
                                        </div>
                                        <p className="mt-1.5 text-[15px] font-bold leading-tight tabular-nums text-[#10294F]">
                                            {formatMoney(item.value)}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        </SectionCard>

                        <SectionCard
                            title="Grant levels"
                            subtitle="Active grant levels, slots and active beneficiaries for the selected period."
                        >
                            <ReportTable
                                columns={levelColumns}
                                rows={ov.levels}
                                rowKey={(row) => row.grant_level_id}
                                emptyMessage="No active grant levels are configured for this period yet."
                            />
                        </SectionCard>
                    </div>
                )}

                {tab === 'applications' && (
                    <div className="space-y-3">
                        <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                            <p className="max-w-xl text-[12px] leading-relaxed text-slate-500">
                                Submitted and reviewed applications (drafts and archived rows excluded), grouped as selected and
                                filtered by the period above.
                            </p>
                            <div className="w-full sm:w-56">
                                <label htmlFor="report-group-by" className="mb-1.5 block text-[12px] font-bold text-slate-600">
                                    Group by
                                </label>
                                <Select
                                    id="report-group-by"
                                    value={groupBy}
                                    onChange={(event) => setGroupBy(event.target.value)}
                                    className="!py-2"
                                >
                                    {GROUP_BY.map((option) => (
                                        <option key={option.value} value={option.value}>
                                            {option.label}
                                        </option>
                                    ))}
                                </Select>
                            </div>
                        </div>
                        <ReportTable
                            columns={applicationColumns}
                            rows={reports.applications}
                            rowKey={(row) => `${row.group_key}:${row.status}`}
                        />
                    </div>
                )}

                {tab === 'documents' && (
                    <div className="space-y-3">
                        <p className="rounded-2xl border border-slate-200/80 bg-white p-3 text-[12px] leading-relaxed text-slate-500 shadow-sm">
                            Document counts per type and status, with the average hours from submission to the latest
                            verification decision.
                        </p>
                        <ReportTable
                            columns={documentColumns}
                            rows={reports.documents}
                            rowKey={(row) => `${row.document_type}:${row.document_status}`}
                        />
                    </div>
                )}

                {tab === 'beneficiaries' && (
                    <div className="space-y-3">
                        <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                            <p className="max-w-xl text-[12px] leading-relaxed text-slate-500">
                                Beneficiary counts per period, level and standing, filtered by the period above.
                            </p>
                            <div className="w-full sm:w-56">
                                <label htmlFor="report-beneficiary-status" className="mb-1.5 block text-[12px] font-bold text-slate-600">
                                    Standing
                                </label>
                                <Select
                                    id="report-beneficiary-status"
                                    value={benStatus}
                                    onChange={(event) => setBenStatus(event.target.value)}
                                    className="!py-2"
                                >
                                    <option value="">All statuses</option>
                                    <option value="active">Active</option>
                                    <option value="inactive">Inactive</option>
                                    <option value="withdrawn">Withdrawn</option>
                                    <option value="graduated">Graduated</option>
                                    <option value="completed">Completed</option>
                                </Select>
                            </div>
                        </div>
                        <ReportTable
                            columns={beneficiaryColumns}
                            rows={reports.beneficiaries}
                            rowKey={(row) => `${row.period_id ?? 'none'}:${row.level ?? 'none'}:${row.status}`}
                        />
                    </div>
                )}

                {tab === 'releases' && (
                    <div className="space-y-3">
                        <p className="rounded-2xl border border-slate-200/80 bg-white p-3 text-[12px] leading-relaxed text-slate-500 shadow-sm">
                            Allocated, scheduled, released, claimed and cancelled amounts per grant level; remaining is the
                            allocation balance after non-cancelled releases.
                        </p>
                        <ReportTable
                            columns={releaseColumns}
                            rows={reports.releases}
                            rowKey={(row) => row.grant_level_id}
                            emptyMessage="No grant allocations or releases recorded for this period yet."
                        />
                    </div>
                )}

                {tab === 'service' && (
                    <div className="space-y-3">
                        <p className="rounded-2xl border border-slate-200/80 bg-white p-3 text-[12px] leading-relaxed text-slate-500 shadow-sm">
                            Participation outcomes per service activity. “Attended” includes participations that were later
                            marked completed.
                        </p>
                        <ReportTable
                            columns={serviceColumns}
                            rows={reports.service}
                            rowKey={(row) => row.service_activity_id}
                            emptyMessage="No service activities recorded for this period yet."
                        />
                    </div>
                )}

                {tab === 'staff' && (
                    <div className="space-y-3">
                        <p className="rounded-2xl border border-slate-200/80 bg-white p-3 text-[12px] leading-relaxed text-slate-500 shadow-sm">
                            Staff processing counters for the selected period: accepted applications, evaluations, endorsements,
                            decisions, documents decided and releases recorded.
                        </p>
                        <ReportTable
                            columns={staffColumns}
                            rows={reports.staff}
                            rowKey={(row) => row.actor_id}
                            emptyMessage="No staff activity recorded for this period yet."
                        />
                    </div>
                )}
            </div>
        </StaffLayout>
    );
}
