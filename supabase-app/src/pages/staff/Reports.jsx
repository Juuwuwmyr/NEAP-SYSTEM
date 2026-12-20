import { useCallback, useEffect, useMemo, useState } from 'react';
import StaffLayout from '@/layouts/StaffLayout';
import { useAuth } from '@/context/AuthContext';
import {
    fetchProgramPeriods,
    fetchReportApplications,
    fetchReportBeneficiaryRoster,
    fetchReportDocumentVerification,
    fetchReportProgramOverview,
    fetchReportService,
    fetchReportStaffPerformance,
    rpcErrorMessage,
} from '@/lib/data';
import { documentLabel } from '@/constants/scholarship';
import { APPLICATION_STATUS, DOCUMENT_STATUS, formatDate, formatMoney, humanize } from '@/lib/format';
import { downloadXlsx } from '@/lib/xlsx';
import { Icon, ICONS } from '@/components/icons';
import { EmptyState, SectionCard, StatusChip } from '@/components/ui';
import PageSkeleton from '@/components/PageSkeleton';
import Pagination from '@/components/Pagination';
import { FormError, PrimaryButton, Select, Spinner, SuccessNote } from '@/components/Form';
import { periodStatusLabel } from '@/components/ConfigControls';
import { useStaffCapabilities } from './useCapabilities';

const CARD = 'rounded-xl border border-[#DDE3EC] bg-white shadow-[0_1px_2px_rgba(16,41,79,0.04)]';
const REPORT_PAGE_SIZE = 10;

const TABS = [
    { key: 'overview', label: 'Overview' },
    { key: 'applications', label: 'Applications' },
    { key: 'documents', label: 'Documents' },
    { key: 'beneficiaries', label: 'Beneficiaries' },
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
    roster: [],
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

const NO_SCHOOL_LABEL = 'School not recorded';

function schoolLabelOf(row) {
    const raw = String(row?.school_name ?? '').trim().replace(/\s+/g, ' ');
    return raw || NO_SCHOOL_LABEL;
}

function groupRosterBySchool(rows) {
    const map = new Map();
    (rows ?? []).forEach((row) => {
        const label = schoolLabelOf(row);
        const key = label.toLowerCase();
        if (!map.has(key)) map.set(key, { key, school: label, rows: [] });
        map.get(key).rows.push(row);
    });
    return [...map.values()].sort((a, b) => {
        const missingA = a.school === NO_SCHOOL_LABEL;
        const missingB = b.school === NO_SCHOOL_LABEL;
        if (missingA !== missingB) return missingA ? 1 : -1;
        return a.school.localeCompare(b.school, undefined, { sensitivity: 'base' });
    });
}

function normalizeOverview(raw) {
    const data = raw && typeof raw === 'object' ? raw : {};
    const applicationMap = data.applications && typeof data.applications === 'object' ? data.applications : {};
    const counts = Object.fromEntries(
        Object.entries(applicationMap).map(([key, value]) => [key, Number(value ?? 0)])
    );
    const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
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

// ── Formal report document (print sheet + Excel export) ────────────────────
// One plain data model feeds the printed sheet and the Excel export, so both
// carry the same rows, titles and government-style headings.

const LETTERHEAD = [
    'Republic of the Philippines',
    'Province of Oriental Mindoro',
    'Municipality of Naujan',
    'NAUJAN EDUCATIONAL ASSISTANCE PROGRAM (NEAP)',
    'Municipal Hall, Barangay Santiago, Naujan, Oriental Mindoro',
];

function formatStamp(date) {
    return date.toLocaleString('en-PH', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    });
}

function exportDate(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
}

/** Cell value as it should appear in the Excel export (numbers stay numeric). */
function exportValueFor(value, column = {}) {
    if (value === null || value === undefined || value === '') return '';
    if (column.type === 'money' || column.type === 'hours') {
        const number = Number(value);
        if (!Number.isFinite(number)) return String(value);
        return { value: number, style: column.type === 'money' ? 'money' : 'hours' };
    }
    if (column.type === 'date') return exportDate(value);
    return String(value);
}

/** Cell value as plain text on the printed government-style table. */
function printValueFor(value, column = {}) {
    if (value === null || value === undefined || value === '') return '—';
    if (column.type === 'money') return formatMoney(value);
    if (column.type === 'hours') {
        const number = Number(value);
        return Number.isFinite(number) ? `${number.toFixed(1)} h` : String(value);
    }
    if (column.type === 'date') return formatDate(value);
    return String(value);
}

function applicationStatusLabel(status) {
    return APPLICATION_STATUS[status]?.label ?? humanize(status);
}

function documentStatusLabel(status) {
    return DOCUMENT_STATUS[status]?.label ?? humanize(status);
}

function beneficiaryStatusLabel(status) {
    return BENEFICIARY_STATUS[status]?.label ?? humanize(status);
}

function activityStatusLabel(status) {
    return ACTIVITY_STATUS[status]?.label ?? humanize(status);
}

function buildReportDocument({
    tab,
    reports,
    ov,
    periodLabel,
    groupBy,
    benStatus,
    generated,
    generatedBy,
}) {
    const base = { generated, generatedBy };
    const periodMeta = `Period: ${periodLabel}`;

    switch (tab) {
        case 'overview':
            return {
                ...base,
                title: 'PROGRAM OVERVIEW REPORT',
                meta: [periodMeta],
                sections: [
                    {
                        title: 'SUMMARY OF INDICATORS',
                        columns: [
                            { label: 'Indicator', align: 'left' },
                            { label: 'Count', align: 'right' },
                        ],
                        rows: [
                            ['Total applications', ov.total],
                            ['Approved applications', ov.approved],
                            ['Rejected applications', ov.rejected],
                            ['Waitlisted — waiting', ov.waitlisted.waiting],
                            ['Waitlisted — promoted', ov.waitlisted.promoted],
                            ['Waitlisted — closed', ov.waitlisted.closed],
                            ['Active beneficiaries', ov.beneficiariesActive],
                            ['Verified documents', ov.documents.verified],
                            ['Documents awaiting verification', ov.documents.awaiting],
                            ['Documents for correction', ov.documents.forCorrection],
                            ['Rejected documents', ov.documents.rejected],
                            ['Open document requests', ov.openRequests],
                            ['Service activities', ov.service.activities],
                            ['Completed service participations', ov.service.completedParticipations],
                        ],
                    },
                    {
                        title: 'GRANT LEVELS',
                        columns: [
                            { label: 'Grant Level', align: 'left' },
                            { label: 'Level', align: 'center' },
                            { label: 'Amount (PHP)', align: 'right', type: 'money' },
                            { label: 'Slots', align: 'right' },
                            { label: 'Active Beneficiaries', align: 'right' },
                            { label: 'Remaining Slots', align: 'right' },
                        ],
                        rows: ov.levels.map((row) => [
                            row.label ?? 'Grant level',
                            levelLabel(row.level),
                            row.amount,
                            row.slots === null || row.slots === undefined ? 'Unlimited' : row.slots,
                            row.beneficiaries,
                            row.remaining_slots === null || row.remaining_slots === undefined ? '—' : row.remaining_slots,
                        ]),
                    },
                ],
            };
        case 'applications':
            return {
                ...base,
                title: 'APPLICATIONS REPORT',
                meta: [
                    periodMeta,
                    `Grouped by: ${GROUP_BY.find((option) => option.value === groupBy)?.label ?? groupBy}`,
                ],
                sections: [
                    {
                        columns: [
                            { label: 'Group', align: 'left' },
                            { label: 'Status', align: 'center' },
                            { label: 'Total', align: 'right' },
                        ],
                        rows: reports.applications.map((row) => [
                            groupKeyLabel(row.group_key, groupBy),
                            applicationStatusLabel(row.status),
                            row.total,
                        ]),
                    },
                ],
            };
        case 'documents':
            return {
                ...base,
                title: 'DOCUMENT VERIFICATION REPORT',
                meta: [periodMeta],
                sections: [
                    {
                        columns: [
                            { label: 'Document Type', align: 'left' },
                            { label: 'Document Status', align: 'center' },
                            { label: 'Total', align: 'right' },
                            { label: 'Avg. Hours to Decision', align: 'right', type: 'hours' },
                        ],
                        rows: reports.documents.map((row) => [
                            documentLabel(row.document_type),
                            documentStatusLabel(row.document_status),
                            row.total,
                            row.avg_hours_to_decision,
                        ]),
                    },
                ],
            };
        case 'beneficiaries': {
            const columns = [
                { label: 'No.', align: 'center' },
                { label: 'Student Name', align: 'left' },
                { label: 'Student ID', align: 'center' },
                { label: 'Reference No.', align: 'left' },
                { label: 'Level', align: 'center' },
                { label: 'Period', align: 'left' },
                { label: 'Standing', align: 'center' },
                { label: 'Date Approved', align: 'center', type: 'date' },
            ];
            const groups = groupRosterBySchool(reports.roster);
            const sections =
                groups.length === 0
                    ? [{ title: 'STUDENTS RECEIVING BENEFITS', columns, rows: [] }]
                    : groups.map((group) => ({
                          title: `${group.school.toUpperCase()} — ${group.rows.length} SCHOLAR${group.rows.length === 1 ? '' : 'S'}`,
                          columns,
                          rows: group.rows.map((row, index) => [
                              index + 1,
                              row.full_name ?? 'Unknown scholar',
                              row.student_id_no || '—',
                              row.reference_no || '—',
                              levelLabel(row.level || 'college'),
                              [row.academic_year, row.semester].filter(Boolean).join(' · ') || '—',
                              beneficiaryStatusLabel(row.status),
                              row.approved_at,
                          ]),
                      }));
            return {
                ...base,
                title: 'BENEFICIARY REPORT',
                meta: [
                    periodMeta,
                    `Standing: ${benStatus ? beneficiaryStatusLabel(benStatus) : 'All statuses'}`,
                    `Grouped by school: ${groups.length} school${groups.length === 1 ? '' : 's'}`,
                ],
                sections,
            };
        }
        case 'service':
            return {
                ...base,
                title: 'SERVICE OBLIGATION REPORT',
                meta: [periodMeta],
                sections: [
                    {
                        columns: [
                            { label: 'No.', align: 'center' },
                            { label: 'Service Activity', align: 'left' },
                            { label: 'Date', align: 'center', type: 'date' },
                            { label: 'Status', align: 'center' },
                            { label: 'Assigned', align: 'right' },
                            { label: 'Attended', align: 'right' },
                            { label: 'Completed', align: 'right' },
                            { label: 'Absent', align: 'right' },
                        ],
                        rows: reports.service.map((row, index) => [
                            index + 1,
                            row.title ?? '—',
                            row.activity_date,
                            activityStatusLabel(row.status),
                            row.assigned,
                            row.attended,
                            row.completed,
                            row.absent,
                        ]),
                    },
                ],
            };
        case 'staff':
        default:
            return {
                ...base,
                title: 'STAFF PERFORMANCE REPORT',
                meta: [periodMeta],
                sections: [
                    {
                        columns: [
                            { label: 'No.', align: 'center' },
                            { label: 'Staff Member', align: 'left' },
                            { label: 'Accepted', align: 'right' },
                            { label: 'Evaluations', align: 'right' },
                            { label: 'Endorsements', align: 'right' },
                            { label: 'Decisions', align: 'right' },
                            { label: 'Documents Decided', align: 'right' },
                        ],
                        rows: reports.staff.map((row, index) => [
                            index + 1,
                            row.full_name ?? '—',
                            row.accepted,
                            row.evaluations,
                            row.endorsements,
                            row.decisions,
                            row.documents_decided,
                        ]),
                    },
                ],
            };
    }
}

function documentToXlsxRows(document) {
    const rows = [];
    LETTERHEAD.forEach((line, index) => {
        rows.push({
            cells: [line],
            style: index === 3 ? 'title' : 'meta',
            ignoreWidth: true,
            height: index === 3 ? 18 : null,
        });
    });
    rows.push({ cells: [''], ignoreWidth: true });
    rows.push({ cells: [document.title], style: 'title', ignoreWidth: true, height: 18 });
    (document.meta ?? []).forEach((line) => rows.push({ cells: [line], style: 'meta', ignoreWidth: true }));
    rows.push({
        cells: [`Generated: ${document.generated}${document.generatedBy ? ` by ${document.generatedBy}` : ''}`],
        style: 'meta',
        ignoreWidth: true,
    });
    rows.push({ cells: [''], ignoreWidth: true });

    document.sections.forEach((section, index) => {
        if (index > 0) rows.push({ cells: [''], ignoreWidth: true });
        if (section.title) rows.push({ cells: [section.title], style: 'section', ignoreWidth: true });
        rows.push({ cells: section.columns.map((column) => column.label), style: 'header' });
        if (section.rows.length === 0) {
            rows.push({ cells: ['No records found for the selected period.'], style: 'note', ignoreWidth: true });
            return;
        }
        section.rows.forEach((row) => {
            rows.push(row.map((value, cellIndex) => exportValueFor(value, section.columns[cellIndex])));
        });
    });

    return rows;
}

/** Paper-only sheet: plain government-style letterhead and bordered tables. */
function ReportPrintSheet({ document }) {
    return (
        <div className="report-print-sheet" aria-hidden="true">
            <header className="report-print-letterhead">
                {LETTERHEAD.map((line, index) => (
                    <p key={line} className={index === 3 ? 'report-print-agency' : undefined}>
                        {line}
                    </p>
                ))}
            </header>

            <p className="report-print-title">{document.title}</p>

            <div className="report-print-meta">
                {(document.meta ?? []).map((line) => (
                    <p key={line}>{line}</p>
                ))}
                <p>
                    Generated: {document.generated}
                    {document.generatedBy ? ` by ${document.generatedBy}` : ''}
                </p>
            </div>

            {document.sections.map((section, sectionIndex) => (
                <section key={section.title ?? sectionIndex} className="report-print-section">
                    {section.title && <p className="report-print-section-title">{section.title}</p>}
                    <table className="report-print-table">
                        <thead>
                            <tr>
                                {section.columns.map((column) => (
                                    <th key={column.label} className={`report-print-${column.align ?? 'left'}`}>
                                        {column.label}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {section.rows.length === 0 ? (
                                <tr>
                                    <td className="report-print-center" colSpan={section.columns.length}>
                                        No records found for the selected period.
                                    </td>
                                </tr>
                            ) : (
                                section.rows.map((row, rowIndex) => (
                                    <tr key={rowIndex}>
                                        {row.map((value, cellIndex) => {
                                            const column = section.columns[cellIndex] ?? {};
                                            return (
                                                <td key={cellIndex} className={`report-print-${column.align ?? 'left'}`}>
                                                    {printValueFor(value, column)}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </section>
            ))}
        </div>
    );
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
    const [page, setPage] = useState(1);
    const signature = (rows ?? [])
        .map((row, index) => (rowKey ? String(rowKey(row, index)) : String(index)))
        .join('|');
    useEffect(() => {
        setPage(1);
    }, [signature]);

    if (!rows || rows.length === 0) {
        return (
            <EmptyState
                title="Nothing to show"
                message={emptyMessage}
                icon={<Icon path={ICONS.chart} className="h-5 w-5" />}
            />
        );
    }

    const totalPages = Math.max(1, Math.ceil(rows.length / REPORT_PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const paged = rows.slice((currentPage - 1) * REPORT_PAGE_SIZE, currentPage * REPORT_PAGE_SIZE);

    return (
        <>
            <div className="space-y-2.5 md:hidden">
                {paged.map((row, index) => (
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
                            {paged.map((row, index) => (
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

            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                <Pagination
                    page={currentPage}
                    pageSize={REPORT_PAGE_SIZE}
                    total={rows.length}
                    onPageChange={setPage}
                    noun="row"
                />
            </div>
        </>
    );
}

/** Beneficiary roster grouped under school headings, paginated by scholar. */
function RosterBySchool({ columns, rows, rowKey, emptyMessage }) {
    const [page, setPage] = useState(1);
    const signature = (rows ?? [])
        .map((row, index) => (rowKey ? String(rowKey(row, index)) : String(index)))
        .join('|');
    useEffect(() => {
        setPage(1);
    }, [signature]);

    if (!rows || rows.length === 0) {
        return (
            <EmptyState
                title="Nothing to show"
                message={emptyMessage ?? 'No beneficiaries registered for the selected period and standing yet.'}
                icon={<Icon path={ICONS.chart} className="h-5 w-5" />}
            />
        );
    }

    const groups = groupRosterBySchool(rows);
    const ordered = groups.flatMap((group) => group.rows);
    const totalPages = Math.max(1, Math.ceil(ordered.length / REPORT_PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const start = (currentPage - 1) * REPORT_PAGE_SIZE;
    const paged = ordered.slice(start, start + REPORT_PAGE_SIZE);

    const segments = [];
    paged.forEach((row) => {
        const label = schoolLabelOf(row);
        const key = label.toLowerCase();
        const last = segments[segments.length - 1];
        if (last && last.key === key) last.rows.push(row);
        else segments.push({ key, school: label, rows: [row] });
    });
    segments.forEach((segment) => {
        const group = groups.find((item) => item.key === segment.key);
        segment.total = group?.rows.length ?? segment.rows.length;
        segment.continued = ordered.indexOf(segment.rows[0]) < start;
    });

    return (
        <>
            <div className="space-y-5">
                {segments.map((segment) => (
                    <div key={segment.key}>
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-[#10294F]">
                                {segment.school}
                                {segment.continued && (
                                    <span className="ml-1.5 font-semibold normal-case tracking-normal text-[#718096]">
                                        (continued)
                                    </span>
                                )}
                            </p>
                            <span className="inline-flex items-center rounded-full border border-[#DDE3EC] bg-[#F7F9FB] px-2.5 py-0.5 text-[11px] font-semibold text-[#52637A]">
                                {segment.total} scholar{segment.total === 1 ? '' : 's'}
                            </span>
                        </div>

                        <div className="space-y-2.5 md:hidden">
                            {segment.rows.map((row, index) => (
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
                                        {segment.rows.map((row, index) => (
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
                    </div>
                ))}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                <Pagination
                    page={currentPage}
                    pageSize={REPORT_PAGE_SIZE}
                    total={ordered.length}
                    onPageChange={setPage}
                    noun="scholar"
                />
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
    const { fullName } = useAuth();
    const canView = can('report.view');
    const canExport = can('report.export');

    const [periods, setPeriods] = useState([]);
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
                const periodRows = await fetchProgramPeriods();
                if (!active) return;
                setPeriods(periodRows ?? []);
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
            const [overview, applications, documents, roster, service, staff] = await Promise.all([
                fetchReportProgramOverview(pid),
                fetchReportApplications({ periodId: pid, groupBy }),
                fetchReportDocumentVerification(pid),
                fetchReportBeneficiaryRoster({ periodId: pid, status: benStatus || null }),
                fetchReportService(pid),
                fetchReportStaffPerformance({ periodId: pid }),
            ]);
            setReports({
                overview: overview ?? null,
                applications: applications ?? [],
                documents: documents ?? [],
                roster: roster ?? [],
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

    const rosterColumns = useMemo(
        () => [
            {
                key: 'full_name',
                label: 'Student',
                render: (row) => (
                    <div className="min-w-0">
                        <p className="font-semibold text-slate-800">{row.full_name ?? 'Unknown scholar'}</p>
                        {row.student_id_no && <p className="text-[11px] text-slate-400">ID: {row.student_id_no}</p>}
                    </div>
                ),
            },
            {
                key: 'reference_no',
                label: 'Reference no.',
                cellClass: 'font-mono text-[11px] text-slate-500',
                render: (row) => row.reference_no || '—',
            },
            { key: 'level', label: 'Level', render: (row) => levelLabel(row.level || 'college') },
            {
                key: 'period',
                label: 'Period',
                render: (row) => [row.academic_year, row.semester].filter(Boolean).join(' · ') || '—',
            },
            { key: 'status', label: 'Standing', render: (row) => beneficiaryChip(row.status) },
            {
                key: 'approved_at',
                label: 'Approved',
                render: (row) => (row.approved_at ? formatDate(row.approved_at) : '—'),
            },
        ],
        []
    );

    const serviceColumns = useMemo(
        () => [
            {
                key: 'service_activity_id',
                label: 'Activity no.',
                cellClass: 'text-[11px] text-slate-500',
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
                key: 'full_name',
                label: 'Staff member',
                render: (row) => <span className="font-semibold text-slate-800">{row.full_name ?? '—'}</span>,
            },
            { key: 'accepted', label: 'Accepted', align: 'right' },
            { key: 'evaluations', label: 'Evaluations', align: 'right' },
            { key: 'endorsements', label: 'Endorsements', align: 'right' },
            { key: 'decisions', label: 'Decisions', align: 'right' },
            { key: 'documents_decided', label: 'Documents decided', align: 'right' },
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
                        <p className="font-semibold text-slate-800">{row.label ?? 'Grant level'}</p>
                        <p className="text-[11px] text-slate-400">{levelLabel(row.level)}</p>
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
    const periodLabel = selectedPeriod
        ? [selectedPeriod.academic_year, selectedPeriod.semester].filter(Boolean).join(' · ')
        : 'All periods';

    const reportInput = {
        tab,
        reports,
        ov,
        periodLabel,
        groupBy,
        benStatus,
        generatedBy: fullName || '',
    };
    const printDocument = buildReportDocument({ ...reportInput, generated: formatStamp(new Date()) });

    async function handleExport() {
        if (!canExport || exporting || !canView) return;
        setExportError('');
        setMessage('');
        setExporting(true);
        try {
            // Yield once so the busy state paints before the workbook is built.
            await new Promise((resolve) => window.setTimeout(resolve, 60));
            const document = buildReportDocument({ ...reportInput, generated: formatStamp(new Date()) });
            const rows = documentToXlsxRows(document);
            const slug = selectedPeriod
                ? `${selectedPeriod.academic_year ?? 'period'}-${selectedPeriod.semester ?? ''}`
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '-')
                      .replace(/^-+|-+$/g, '')
                : 'all-periods';
            const tabLabel = TABS.find((item) => item.key === tab)?.label ?? tab;
            const filename = `neap-${tab}-report-${slug}-${new Date().toISOString().slice(0, 10)}.xlsx`;
            downloadXlsx(filename, { sheetName: `${tabLabel} report`, freezeRows: 0, rows });
            const rowCount = document.sections.reduce((sum, section) => sum + section.rows.length, 0);
            setMessage(`Exported ${rowCount} row${rowCount === 1 ? '' : 's'} from the ${tabLabel} report to Excel.`);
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
                subtitle="Program overview and aggregate reports per program period, with Excel export."
            >
                <PageSkeleton rows={4} />
            </StaffLayout>
        );
    }

    if (!canView) {
        return (
            <StaffLayout
                title="Reports"
                subtitle="Program overview and aggregate reports per program period, with Excel export."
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
            subtitle="Program overview and aggregate reports per program period, with Excel export."
        >
            <div className="panel-table-page w-full space-y-4 print:hidden">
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
                                        {period.status ? ` (${periodStatusLabel(period.status)})` : ''}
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
                                Export Excel
                            </PrimaryButton>
                        </div>
                    </div>
                    {!canExport && (
                        <p className="mt-2 flex items-start gap-2 text-[11.5px] leading-relaxed text-slate-400">
                            <Icon path={ICONS.lock} className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            Exporting to Excel requires the report-export capability. You can still view and print the reports.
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
                                Students entitled to scholarship benefits for the selected period and standing, grouped
                                by school.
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
                        <SectionCard
                            title="Students receiving benefits"
                            subtitle="One row per registered beneficiary, grouped by school and filtered by the period and standing above."
                        >
                            <RosterBySchool
                                columns={rosterColumns}
                                rows={reports.roster}
                                rowKey={(row) => row.beneficiary_id}
                                emptyMessage="No beneficiaries registered for the selected period and standing yet."
                            />
                        </SectionCard>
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
                            decisions and documents decided.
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

            <ReportPrintSheet document={printDocument} />
        </StaffLayout>
    );
}
