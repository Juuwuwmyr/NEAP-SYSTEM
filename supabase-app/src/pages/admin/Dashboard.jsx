import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import AdminLayout from '@/layouts/AdminLayout';
import { useAuth } from '@/context/AuthContext';
import {
    fetchAllAnnouncements,
    fetchAllProfiles,
    fetchApplicantsByUser,
    fetchBeneficiaries,
    fetchDocumentRows,
    fetchGrantAllocations,
    fetchOpenDocumentRequests,
    fetchRecentActivity,
    fetchSettings,
    fetchStaffApplications,
} from '@/lib/data';
import { formatDate, formatDateTime, formatMoney, humanize, plainDescription } from '@/lib/format';
import { downloadXlsx } from '@/lib/xlsx';
import { RecordCard } from '@/components/RecordCard';
import PageSkeleton from '@/components/PageSkeleton';
import StatCard from '@/components/StatCard';
import { Icon, ICONS } from '@/components/icons';

const STATUS_CARD = {
    draft:        { label: 'Draft',        cls: 'bg-slate-100 text-slate-600' },
    submitted:    { label: 'Submitted',    cls: 'bg-blue-50 text-blue-700' },
    under_review: { label: 'Under Review', cls: 'bg-amber-50 text-amber-700' },
    waitlisted:   { label: 'Waitlisted',   cls: 'bg-violet-50 text-violet-700' },
    approved:     { label: 'Approved',     cls: 'bg-emerald-50 text-emerald-700' },
    rejected:     { label: 'Rejected',     cls: 'bg-red-50 text-red-700' },
    incomplete:   { label: 'Incomplete',   cls: 'bg-orange-50 text-orange-700' },
};

function StatusBadge({ status }) {
    const cfg = {
        draft:        'bg-slate-100 text-slate-600',
        submitted:    'bg-blue-100 text-blue-700',
        under_review: 'bg-amber-100 text-amber-700',
        waitlisted:   'bg-violet-100 text-violet-700',
        approved:     'bg-green-100 text-green-700',
        rejected:     'bg-red-100 text-red-700',
        incomplete:   'bg-orange-100 text-orange-700',
    };
    const labels = {
        draft: 'Draft', submitted: 'Submitted', under_review: 'Under Review', waitlisted: 'Waitlisted',
        approved: 'Approved', rejected: 'Rejected', incomplete: 'Incomplete',
    };
    return (
        <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${cfg[status] ?? 'bg-slate-100 text-slate-600'}`}>
            {labels[status] ?? status}
        </span>
    );
}

const CATEGORY_STYLES = {
    important: 'bg-red-100 text-red-700',
    reminder: 'bg-blue-100 text-blue-700',
    info: 'bg-slate-100 text-slate-600',
};

const OPERATIONS = [
    {
        label: 'Activity Logs',
        desc: 'Append-only record of account and system actions.',
        to: '/admin/activity-logs',
        icon: 'M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z',
    },
    {
        label: 'User Accounts',
        desc: 'Students, staff and administrators.',
        to: '/admin/users',
        icon: 'M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z',
    },
    {
        label: 'Announcements',
        desc: 'Publish updates to the portal.',
        to: '/admin/announcements',
        icon: 'M10.34 15.84c-.688-.06-1.386-.09-2.09-.09H7.5a4.5 4.5 0 1 1 0-9h.75c.704 0 1.402-.03 2.09-.09m0 9.18c.253.962.584 1.892.985 2.783.247.55.06 1.21-.463 1.511l-.657.38c-.551.318-1.26.117-1.527-.461a20.845 20.845 0 0 1-1.44-4.282m3.102.069a18.03 18.03 0 0 1-.59-4.59c0-1.586.205-3.124.59-4.59m0 9.18a23.848 23.848 0 0 1 8.835 2.535M10.34 6.66a23.847 23.847 0 0 0 8.835-2.535m0 0A23.74 23.74 0 0 0 18.795 3m.38 1.125a23.91 23.91 0 0 1 1.014 5.395m-1.014 8.855c-.118.38-.245.754-.38 1.125m.38-1.125a23.91 23.91 0 0 0 1.014-5.395m0-3.46c.495.413.811 1.035.811 1.73 0 .695-.316 1.317-.811 1.73m0-3.46a24.347 24.347 0 0 1 0 3.46',
    },
    {
        label: 'Settings',
        desc: 'Academic period, benefits and deadline.',
        to: '/admin/settings',
        icon: 'M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z',
    },
];

function studentName(app) {
    return app.student?.full_name ?? '—';
}

// ── Windows desktop console (pictured "Admin Console & Analytics" layout) ────

const CONSOLE_CARD = 'rounded-xl border border-[#DDE3EC] bg-white shadow-[0_1px_2px_rgba(16,41,79,0.04)]';

const CONSOLE_STATUS = {
    draft: { label: 'Draft', badge: 'bg-[#EEF2F6] text-[#4A5A6E]' },
    submitted: { label: 'Submitted', badge: 'bg-[#EAF1F9] text-[#315B91]' },
    under_review: { label: 'Under Review', badge: 'bg-[#FBF3E2] text-[#8A5D00]' },
    waitlisted: { label: 'Waitlisted', badge: 'bg-violet-50 text-violet-700' },
    approved: { label: 'Approved', badge: 'bg-[#E9F4EE] text-[#276749]' },
    rejected: { label: 'Rejected', badge: 'bg-[#FAECEC] text-[#A83232]' },
    incomplete: { label: 'Incomplete', badge: 'bg-[#FDF0E6] text-[#B45F1A]' },
};

const CONSOLE_TIERS = { college: 'College', shs: 'SHS' };

const LOG_DOT = {
    auth: 'bg-[#315B91]',
    account: 'bg-[#315B91]',
    application: 'bg-[#2F7D4F]',
    document: 'bg-[#C08A2E]',
    config: 'bg-[#7C3AED]',
    grant: 'bg-[#0F766E]',
    release: 'bg-[#0F766E]',
    service: 'bg-[#B45F1A]',
};

const QUICK_ACTIONS = [
    { label: 'Grant Configuration & Allocations', to: '/admin/grants', icon: ICONS.money },
    { label: 'Audit Scholar Retention', to: '/admin/retention', icon: ICONS.archive },
    { label: 'Manage Program Periods', to: '/admin/periods', icon: ICONS.calendar },
    { label: 'Publish Announcements', to: '/admin/announcements', icon: ICONS.megaphone },
];

const DONUT_SIZE = 148;
const DONUT_STROKE = 15;
const DONUT_RADIUS = (DONUT_SIZE - DONUT_STROKE) / 2;
const DONUT_CIRC = 2 * Math.PI * DONUT_RADIUS;

function ConsolePill({ tone = 'gray', children }) {
    const tones = {
        green: 'bg-[#E9F4EE] text-[#276749]',
        amber: 'bg-[#FBF3E2] text-[#8A5D00]',
        gray: 'bg-[#EEF2F6] text-[#5E6E82]',
    };
    return (
        <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold ${tones[tone] ?? tones.gray}`}>
            {children}
        </span>
    );
}

function WindowsAdminConsole({
    applications,
    applicants,
    beneficiaries,
    allocations,
    documents,
    activity,
    settings,
    byStatus,
}) {
    const total = applications.length;
    const approved = byStatus.approved ?? 0;
    const underReview = byStatus.under_review ?? 0;
    const submitted = byStatus.submitted ?? 0;
    const evaluated = approved + (byStatus.rejected ?? 0) + (byStatus.waitlisted ?? 0) + (byStatus.incomplete ?? 0);

    const pendingDocs = documents.filter((doc) => ['submitted', 'under_verification'].includes(doc.document_status)).length;
    const verifiedDocs = documents.filter((doc) => doc.document_status === 'verified').length;
    const verifiedPct = documents.length ? Math.round((verifiedDocs / documents.length) * 100) : 0;

    const allocationTotal = allocations
        .filter((row) => row.status !== 'cancelled')
        .reduce((sum, row) => sum + Number(row.total_amount ?? 0), 0);
    const openAllocationTotal = allocations
        .filter((row) => row.status === 'open')
        .reduce((sum, row) => sum + Number(row.total_amount ?? 0), 0);
    const openAllocations = allocations.filter((row) => row.status === 'open').length;
    const fundedLevels = new Set(
        allocations.filter((row) => row.status !== 'cancelled').map((row) => row.grant_level_id)
    ).size;
    const openPct = allocationTotal > 0
        ? Math.min(100, Math.round((openAllocationTotal / allocationTotal) * 100))
        : 0;

    const collegeCount = beneficiaries.filter((row) => row.level === 'college').length;
    const shsCount = beneficiaries.filter((row) => row.level === 'shs').length;

    const beneficiaryByApplication = useMemo(() => {
        const map = new Map();
        beneficiaries.forEach((row) => {
            if (row.application_id) map.set(row.application_id, row);
        });
        return map;
    }, [beneficiaries]);

    const recentApplications = applications.slice(0, 5);
    const academicYear = settings.academic_year ?? '2026–2027';
    const semester = settings.semester ?? '';

    const applicantName = (app) => {
        const applicant = applicants[app.user_id];
        if (applicant) return `${applicant.last_name}, ${applicant.given_name}`;
        return app.student?.full_name ?? '—';
    };
    const barangayOf = (app) => applicants[app.user_id]?.barangay?.trim() || '—';
    const tierOf = (app) => CONSOLE_TIERS[beneficiaryByApplication.get(app.id)?.level] ?? '—';

    // Each pipeline stage counts how many applications have reached that step.
    const docApps = new Set(documents.filter((doc) => doc.application_id).map((doc) => doc.application_id)).size;
    const stages = [
        { label: 'Registration', count: total, note: `${total - (byStatus.draft ?? 0)} submitted` },
        { label: 'Document Verification', count: docApps, note: `${pendingDocs} pending` },
        { label: 'Evaluation', count: evaluated, note: `${underReview} in review` },
        { label: 'Final Approval', count: approved, note: `${byStatus.waitlisted ?? 0} waitlisted` },
    ];
    const currentStage = pendingDocs > 0 || submitted > 0
        ? 1
        : underReview > 0
            ? 2
            : 3;

    const today = new Date().toISOString().slice(0, 10);
    const closeMenu = (event) => event.currentTarget.closest('details')?.removeAttribute('open');
    const exportApplications = () => {
        downloadXlsx(`neap-applications-${today}.xlsx`, {
            sheetName: 'Applications',
            freezeRows: 1,
            rows: [
                { cells: ['Reference', 'Applicant', 'Barangay', 'Assistance Tier', 'Status', 'Submitted'], style: 'header' },
                ...applications.map((app) => [
                    app.reference_no ?? '',
                    applicantName(app) === '—' ? '' : applicantName(app),
                    barangayOf(app) === '—' ? '' : barangayOf(app),
                    tierOf(app) === '—' ? '' : tierOf(app),
                    CONSOLE_STATUS[app.status]?.label ?? app.status ?? '',
                    app.submitted_at ? formatDate(app.submitted_at, { year: 'numeric', month: 'short', day: 'numeric' }) : '',
                ]),
            ],
        });
    };
    const valueSize = (value) => {
        const length = String(value).length;
        if (length > 11) return 'text-[20px]';
        if (length > 7) return 'text-[23px]';
        return 'text-[26px]';
    };

    const kpis = [
        {
            key: 'total',
            label: 'Total Enrolled Applications',
            value: total,
            icon: ICONS.clipboard,
            hint: `Program applications for AY ${academicYear}`,
            footer: (
                <p className="border-t border-[#EDF1F5] pt-2.5 text-[11.5px] text-[#52637A]">
                    {shsCount + collegeCount > 0 ? (
                        <>
                            <span className="font-semibold text-[#10294F]">{shsCount} SHS</span>
                            {' · '}
                            <span className="font-semibold text-[#10294F]">{collegeCount} College</span>
                        </>
                    ) : (
                        <>
                            <span className="font-semibold text-[#10294F]">{total - (byStatus.draft ?? 0)} submitted</span>
                            {' · '}
                            <span className="font-semibold text-[#10294F]">{evaluated} evaluated</span>
                        </>
                    )}
                </p>
            ),
        },
        {
            key: 'review',
            label: 'Under Evaluation',
            value: underReview,
            icon: ICONS.eye,
            hint: underReview > 0 ? 'Applications awaiting a decision' : 'All current applications assessed',
            footer: underReview === 0 ? (
                <ConsolePill tone="green">
                    <Icon path={ICONS.check} className="h-3 w-3" strokeWidth={2.4} /> Up to date
                </ConsolePill>
            ) : (
                <ConsolePill tone="amber">{underReview} awaiting decision</ConsolePill>
            ),
        },
        {
            key: 'scholars',
            label: 'Active Scholars Approved',
            value: `${approved} Scholar${approved === 1 ? '' : 's'}`,
            icon: ICONS.users,
            hint: `Allocated Budget: ${formatMoney(allocationTotal)}`,
        },
        {
            key: 'allocation',
            label: 'Program Allocation',
            value: formatMoney(allocationTotal),
            icon: ICONS.money,
            hint: `${openAllocations} open allocation${openAllocations === 1 ? '' : 's'}`,
            footer: (
                <ConsolePill tone="gray">{fundedLevels} grant level{fundedLevels === 1 ? '' : 's'} funded</ConsolePill>
            ),
        },
        {
            key: 'docs',
            label: 'Pending Requirements',
            value: `${pendingDocs} Document${pendingDocs === 1 ? '' : 's'}`,
            icon: ICONS.folder,
            hint: documents.length ? `${documents.length} document${documents.length === 1 ? '' : 's'} on file` : 'No documents submitted yet',
            footer: (
                <ConsolePill tone={documents.length && verifiedPct >= 100 ? 'green' : 'gray'}>
                    <Icon path={ICONS.check} className="h-3 w-3" strokeWidth={2.4} /> Verified: {verifiedPct}%
                </ConsolePill>
            ),
        },
    ];

    const openArc = allocationTotal > 0
        ? (Math.min(openAllocationTotal, allocationTotal) / allocationTotal) * DONUT_CIRC
        : 0;
    const otherArc = allocationTotal > 0
        ? Math.max(DONUT_CIRC - openArc, 0)
        : 0;
    const donutCenter = DONUT_SIZE / 2;

    return (
        <div className="admin-console -mx-4 -mt-6 bg-[#F3F5F8] px-4 pb-4 pt-4 sm:-mx-6 sm:-mt-8 sm:px-6 sm:pt-6 lg:-mx-8 lg:px-8">
            <div className="mx-auto w-full max-w-[1400px] space-y-4">
                {/* Page heading */}
                <header className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                        <h1 className="text-[22px] font-bold leading-tight tracking-[-0.01em] text-[#10294F] sm:text-[24px]">
                            Admin Console &amp; Analytics
                        </h1>
                        <p className="mt-1 text-[12.5px] leading-relaxed text-[#718096]">
                            Municipal Scholarship &amp; Educational Assistance Management System — AY {academicYear}
                            {semester ? ` (${semester})` : ''}
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="hidden items-center gap-1.5 rounded-md border border-[#DDE3EC] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#263445] xl:inline-flex">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#D5A52C]" aria-hidden="true" />
                            AY {academicYear}{semester ? ` · ${semester}` : ''}
                        </span>
                        <Link
                            to="/admin/users"
                            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-[#10294F] px-3.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#1B3A66]"
                        >
                            <Icon path={ICONS.plus} className="h-3.5 w-3.5" strokeWidth={2.2} />
                            Manage Accounts
                        </Link>
                        <details className="group relative">
                            <summary className="inline-flex h-9 cursor-pointer list-none items-center justify-center gap-1.5 rounded-md border border-[#DDE3EC] bg-white px-3.5 text-[12.5px] font-semibold text-[#10294F] transition-colors hover:border-[#B9C8D9] hover:bg-[#F3F5F8] [&::-webkit-details-marker]:hidden">
                                <Icon path={ICONS.download} className="h-3.5 w-3.5" />
                                Export Official Reports
                                <Icon path={ICONS.chevronDown} className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
                            </summary>
                            <div className="absolute right-0 z-30 mt-1 w-60 overflow-hidden rounded-lg border border-[#DDE3EC] bg-white py-1 shadow-lg">
                                <button
                                    type="button"
                                    onClick={(event) => { exportApplications(); closeMenu(event); }}
                                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] font-medium text-[#263445] transition-colors hover:bg-[#F3F5F8]"
                                >
                                    <Icon path={ICONS.doc} className="h-3.5 w-3.5 text-[#718096]" /> Applications summary (Excel)
                                </button>
                                <div className="my-1 border-t border-[#EDF1F5]" />
                                <Link
                                    to="/admin/activity-logs"
                                    className="flex w-full items-center gap-2 px-3 py-2 text-[12px] font-medium text-[#263445] transition-colors hover:bg-[#F3F5F8]"
                                >
                                    <Icon path={ICONS.chart} className="h-3.5 w-3.5 text-[#718096]" /> Open Activity Logs
                                </Link>
                            </div>
                        </details>
                    </div>
                </header>

                {/* KPI cards */}
                <section aria-label="Program overview" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
                    {kpis.map((kpi) => (
                        <div key={kpi.key} className={`${CONSOLE_CARD} flex h-full flex-col p-4`}>
                            <div className="flex items-start gap-2.5">
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F1F5F9] text-[#10294F]">
                                    <Icon path={kpi.icon} className="h-4 w-4" />
                                </span>
                                <p className="pt-0.5 text-[11.5px] font-semibold leading-snug text-[#5E6E82]">{kpi.label}</p>
                            </div>
                            <p className={`mt-3 font-bold leading-none tracking-tight text-[#10294F] tabular-nums ${valueSize(kpi.value)}`}>
                                {kpi.value}
                            </p>
                            {kpi.hint && <p className="mt-2 text-[11.5px] leading-relaxed text-[#718096]">{kpi.hint}</p>}
                            {kpi.footer && <div className="mt-auto pt-3">{kpi.footer}</div>}
                        </div>
                    ))}
                </section>

                {/* Pipeline + budget */}
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
                    <section className={`${CONSOLE_CARD} p-4 sm:p-5`} aria-labelledby="pipeline-heading">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <h2 id="pipeline-heading" className="text-[15px] font-bold text-[#10294F]">
                                    Application Pipeline &amp; Assessment
                                </h2>
                                <p className="mt-0.5 text-[12px] text-[#718096]">
                                    Progress of current applications through each workflow stage.
                                </p>
                            </div>
                            <Link
                                to="/admin/activity-logs"
                                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#DDE3EC] bg-white px-3 text-[12px] font-semibold text-[#10294F] transition-colors hover:border-[#B9C8D9] hover:bg-[#F3F5F8]"
                            >
                                Activity Logs
                                <Icon path={ICONS.chevronRight} className="h-3 w-3" />
                            </Link>
                        </div>
                        <div className="relative mt-6">
                            <div className="absolute left-[12.5%] right-[12.5%] top-[7px] h-px bg-[#E2E8F0]" aria-hidden="true" />
                            <ol className="relative grid grid-cols-4 gap-1">
                                {stages.map((stage, index) => {
                                    const isCurrent = index === currentStage;
                                    return (
                                        <li key={stage.label} className="flex flex-col items-center text-center">
                                            <span
                                                className={`flex h-4 w-4 items-center justify-center rounded-full ${
                                                    isCurrent
                                                        ? 'border-2 border-[#10294F] bg-white'
                                                        : stage.count > 0
                                                            ? 'bg-[#2F7D4F]'
                                                            : 'bg-[#CBD5E1]'
                                                }`}
                                            >
                                                {isCurrent && <span className="h-1.5 w-1.5 rounded-full bg-[#10294F]" />}
                                            </span>
                                            <p className={`mt-2.5 text-[11.5px] font-semibold leading-tight ${isCurrent ? 'text-[#10294F]' : 'text-[#52637A]'}`}>
                                                {stage.label}
                                            </p>
                                            <p className={`mt-1.5 text-[18px] font-bold leading-none tabular-nums ${isCurrent ? 'text-[#10294F]' : 'text-[#263445]'}`}>
                                                {stage.count}
                                            </p>
                                            <p className="mt-1 text-[10.5px] leading-tight text-[#718096]">{stage.note}</p>
                                        </li>
                                    );
                                })}
                            </ol>
                        </div>
                    </section>

                    <section className={`${CONSOLE_CARD} p-4 sm:p-5`} aria-labelledby="budget-heading">
                        <h2 id="budget-heading" className="text-[15px] font-bold text-[#10294F]">
                            Budget &amp; Allocation Overview
                        </h2>
                        <p className="mt-0.5 text-[12px] text-[#718096]">Recorded budget available across grant levels</p>
                        <div className="mt-3 flex items-center justify-center gap-3">
                            <span className="text-[16px] font-bold text-[#10294F]" aria-hidden="true">₱</span>
                            <svg
                                viewBox={`0 0 ${DONUT_SIZE} ${DONUT_SIZE}`}
                                className="h-[132px] w-[132px]"
                                role="img"
                                aria-label="Open and other recorded budget allocations"
                            >
                                <circle cx={donutCenter} cy={donutCenter} r={DONUT_RADIUS} fill="none" stroke="#E8EDF4" strokeWidth={DONUT_STROKE} />
                                {openArc > 0 && (
                                    <circle
                                        cx={donutCenter}
                                        cy={donutCenter}
                                        r={DONUT_RADIUS}
                                        fill="none"
                                        stroke="#10294F"
                                        strokeWidth={DONUT_STROKE}
                                        strokeDasharray={`${openArc} ${DONUT_CIRC - openArc}`}
                                        transform={`rotate(-90 ${donutCenter} ${donutCenter})`}
                                    />
                                )}
                                {otherArc > 0 && (
                                    <circle
                                        cx={donutCenter}
                                        cy={donutCenter}
                                        r={DONUT_RADIUS}
                                        fill="none"
                                        stroke="#D5A52C"
                                        strokeWidth={DONUT_STROKE}
                                        strokeDasharray={`${otherArc} ${DONUT_CIRC - otherArc}`}
                                        strokeDashoffset={-openArc}
                                        transform={`rotate(-90 ${donutCenter} ${donutCenter})`}
                                    />
                                )}
                                <text x="50%" y="49%" textAnchor="middle" className="fill-[#10294F]" style={{ fontSize: '20px', fontWeight: 700 }}>
                                    {openPct}%
                                </text>
                                <text x="50%" y="61%" textAnchor="middle" className="fill-[#718096]" style={{ fontSize: '9px', fontWeight: 600, letterSpacing: '0.06em' }}>
                                    OPEN
                                </text>
                            </svg>
                            <span className="text-[16px] font-bold text-[#D5A52C]" aria-hidden="true">₱</span>
                        </div>
                        <dl className="mt-3 space-y-1.5 text-[11.5px]">
                            <div className="flex items-center justify-between gap-3">
                                <dt className="inline-flex items-center gap-1.5 text-[#52637A]">
                                    <span className="h-2 w-2 rounded-full bg-[#10294F]" aria-hidden="true" /> Open allocation
                                </dt>
                                <dd className="font-semibold tabular-nums text-[#10294F]">{formatMoney(openAllocationTotal)}</dd>
                            </div>
                            <div className="flex items-center justify-between gap-3">
                                <dt className="inline-flex items-center gap-1.5 text-[#52637A]">
                                    <span className="h-2 w-2 rounded-full bg-[#D5A52C]" aria-hidden="true" /> Other recorded allocation
                                </dt>
                                <dd className="font-semibold tabular-nums text-[#10294F]">{formatMoney(Math.max(allocationTotal - openAllocationTotal, 0))}</dd>
                            </div>
                            <div className="flex items-center justify-between gap-3 border-t border-[#EDF1F5] pt-1.5">
                                <dt className="font-semibold text-[#263445]">Total Allocation</dt>
                                <dd className="font-bold tabular-nums text-[#10294F]">{formatMoney(allocationTotal)}</dd>
                            </div>
                        </dl>
                        {allocationTotal === 0 && (
                            <p className="mt-2 text-[11px] leading-relaxed text-[#718096]">
                                No budget allocation recorded for any grant level yet. Grant levels and benefit amounts are managed in Grant Configuration.{' '}
                                <Link to="/admin/grants" className="font-semibold text-[#10294F] hover:underline">
                                    Set grant allocations →
                                </Link>
                            </p>
                        )}
                    </section>
                </div>

                {/* Recent actions + logs */}
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
                    <section className={`${CONSOLE_CARD} overflow-hidden`} aria-labelledby="recent-actions-heading">
                        <div className="px-4 py-3.5 sm:px-5">
                            <h2 id="recent-actions-heading" className="text-[15px] font-bold text-[#10294F]">
                                Recent Application Actions
                            </h2>
                            <p className="mt-0.5 text-[12px] text-[#718096]">Latest applications submitted through the student portal.</p>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="data-table w-full min-w-[720px] text-left text-[12.5px]">
                                <thead>
                                    <tr className="border-y border-[#EDF1F5] bg-[#F7F9FB]">
                                        <th scope="col" className="px-4 py-2.5 text-[11.5px] font-semibold text-[#5E6E82] sm:px-5">Applicant Name</th>
                                        <th scope="col" className="px-4 py-2.5 text-[11.5px] font-semibold text-[#5E6E82]">Barangay (Naujan)</th>
                                        <th scope="col" className="px-4 py-2.5 text-[11.5px] font-semibold text-[#5E6E82]">Assistance Tier</th>
                                        <th scope="col" className="px-4 py-2.5 text-[11.5px] font-semibold text-[#5E6E82]">Status Badge</th>
                                        <th scope="col" className="px-4 py-2.5 text-right text-[11.5px] font-semibold text-[#5E6E82] sm:px-5">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-[#EDF1F5]">
                                    {recentApplications.length === 0 ? (
                                        <tr>
                                            <td colSpan={5} className="px-4 py-10 text-center text-[12.5px] text-[#718096]">
                                                No applications yet.
                                            </td>
                                        </tr>
                                    ) : recentApplications.map((app) => {
                                        const badge = CONSOLE_STATUS[app.status] ?? { label: app.status ?? '—', badge: 'bg-[#EEF2F6] text-[#4A5A6E]' };
                                        return (
                                            <tr key={app.id} className="transition-colors hover:bg-[#F7F9FB]">
                                                <td className="px-4 py-3 sm:px-5">
                                                    <p className="font-semibold text-[#10294F]">{applicantName(app)}</p>
                                                    <p className="mt-0.5 text-[11px] text-[#718096]">{app.reference_no ?? '—'}</p>
                                                </td>
                                                <td className="px-4 py-3 text-[#52637A]">{barangayOf(app)}</td>
                                                <td className="px-4 py-3 text-[#52637A]">{tierOf(app)}</td>
                                                <td className="px-4 py-3">
                                                    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold ${badge.badge}`}>
                                                        <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" aria-hidden="true" />
                                                        {badge.label}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3 text-right sm:px-5">
                                                    <Link
                                                        to="/admin/users"
                                                        className="inline-flex h-8 items-center justify-center rounded-md border border-[#DDE3EC] bg-white px-3 text-[12px] font-semibold text-[#10294F] transition-colors hover:border-[#B9C8D9] hover:bg-[#F3F5F8]"
                                                    >
                                                        View Profile
                                                    </Link>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <div className="flex flex-col gap-4">
                        <section className={`${CONSOLE_CARD} overflow-hidden`} aria-labelledby="operational-logs-heading">
                            <div className="flex items-start justify-between gap-3 px-4 py-3.5 sm:px-5">
                                <div>
                                    <h2 id="operational-logs-heading" className="text-[15px] font-bold text-[#10294F]">
                                        Operational Logs &amp; Updates
                                    </h2>
                                    <p className="mt-0.5 text-[12px] text-[#718096]">Latest actions recorded across the portal.</p>
                                </div>
                                <Link
                                    to="/admin/activity-logs"
                                    className="shrink-0 text-[12px] font-semibold text-[#315B91] hover:text-[#10294F] hover:underline"
                                >
                                    View all
                                </Link>
                            </div>
                            {activity.length === 0 ? (
                                <p className="border-t border-[#EDF1F5] px-4 py-8 text-center text-[12.5px] text-[#718096] sm:px-5">
                                    No recent activity.
                                </p>
                            ) : (
                                <ul className="divide-y divide-[#EDF1F5] border-t border-[#EDF1F5]">
                                    {activity.slice(0, 5).map((log) => (
                                        <li key={log.id} className="flex items-start gap-3 px-4 py-2.5 sm:px-5">
                                            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${LOG_DOT[log.category] ?? 'bg-[#94A3B8]'}`} aria-hidden="true" />
                                            <div className="min-w-0">
                                                <p className="text-[12.5px] font-medium leading-snug text-[#263445]">
                                                    {plainDescription(log.description) || (log.action ? humanize(String(log.action).split('.').pop()) : 'Activity recorded')}
                                                </p>
                                                <p className="mt-0.5 text-[11px] text-[#718096]">{formatDateTime(log.created_at)}</p>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>

                        <section className={`${CONSOLE_CARD} p-4 sm:p-5`} aria-labelledby="quick-actions-heading">
                            <h2 id="quick-actions-heading" className="text-[15px] font-bold text-[#10294F]">
                                Operations &amp; Follow-ups
                            </h2>
                            <p className="mt-0.5 text-[12px] text-[#718096]">
                                {pendingDocs > 0
                                    ? `${pendingDocs} document${pendingDocs === 1 ? '' : 's'} awaiting verification.`
                                    : 'Routine administrative tasks.'}
                            </p>
                            <ul className="mt-3 space-y-1">
                                {QUICK_ACTIONS.map((item) => (
                                    <li key={item.to}>
                                        <Link
                                            to={item.to}
                                            className="group flex items-center gap-2.5 rounded-md px-2 py-2 text-[12.5px] font-medium text-[#263445] transition-colors hover:bg-[#F3F5F8] hover:text-[#10294F]"
                                        >
                                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#F1F5F9] text-[#10294F]">
                                                <Icon path={item.icon} className="h-3.5 w-3.5" />
                                            </span>
                                            <span className="min-w-0 flex-1">{item.label}</span>
                                            <Icon path={ICONS.chevronRight} className="h-3.5 w-3.5 text-[#94A3B8] transition-transform group-hover:translate-x-0.5" />
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function AdminDashboard() {
    const { fullName } = useAuth();
    const [loading, setLoading] = useState(true);
    const [applications, setApplications] = useState([]);
    const [profiles, setProfiles] = useState([]);
    const [announcements, setAnnouncements] = useState([]);
    const [documents, setDocuments] = useState([]);
    const [requests, setRequests] = useState([]);
    const [settings, setSettings] = useState({});
    const [applicants, setApplicants] = useState({});
    const [allocations, setAllocations] = useState([]);
    const [beneficiaries, setBeneficiaries] = useState([]);
    const [activity, setActivity] = useState([]);

    // The pictured "Admin Console & Analytics" layout is for the Windows
    // desktop theme only; phones and other operating systems keep the
    // original dashboard above (see PanelLayout for the same OS gate).
    const [windowsDesktop, setWindowsDesktop] = useState(
        () =>
            typeof window !== 'undefined' &&
            document.documentElement.dataset.os === 'windows' &&
            window.matchMedia('(min-width: 768px)').matches
    );

    useEffect(() => {
        if (typeof window === 'undefined' || document.documentElement.dataset.os !== 'windows') return undefined;
        const query = window.matchMedia('(min-width: 768px)');
        const update = () => setWindowsDesktop(query.matches);
        update();
        query.addEventListener('change', update);
        return () => query.removeEventListener('change', update);
    }, []);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const [apps, people, news, docs, openRequests, config, allocationRows, beneficiaryRows, recentActivity] = await Promise.all([
                    fetchStaffApplications(),
                    fetchAllProfiles(),
                    fetchAllAnnouncements(),
                    fetchDocumentRows(),
                    fetchOpenDocumentRequests(),
                    fetchSettings(),
                    fetchGrantAllocations().catch(() => []),
                    fetchBeneficiaries().catch(() => []),
                    fetchRecentActivity(6).catch(() => []),
                ]);
                if (!active) return;
                // Archived records are soft-hidden; keep them out of the stats.
                const activeApps = apps.filter((app) => !app.is_archived);
                const activeAppIds = new Set(activeApps.map((app) => app.id));
                let applicantMap = {};
                try {
                    applicantMap = await fetchApplicantsByUser([...new Set(activeApps.map((app) => app.user_id))]);
                } catch {
                    applicantMap = {};
                }
                if (!active) return;
                setApplications(activeApps);
                setApplicants(applicantMap ?? {});
                setProfiles(people.filter((person) => !person.is_archived));
                setAnnouncements(news.filter((item) => !item.is_archived));
                setDocuments(docs.filter((doc) => activeAppIds.has(doc.application_id)));
                setRequests(openRequests.filter((row) => activeAppIds.has(row.application_id)));
                setSettings(config);
                setAllocations(allocationRows ?? []);
                setBeneficiaries(beneficiaryRows ?? []);
                setActivity(recentActivity ?? []);
            } catch {
                // Individual sections fail silently; the dashboard still renders.
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, []);

    const c = useMemo(() => {
        const byStatus = {};
        applications.forEach((app) => {
            byStatus[app.status] = (byStatus[app.status] ?? 0) + 1;
        });
        return byStatus;
    }, [applications]);

    const u = useMemo(() => {
        const byRole = {};
        profiles.forEach((person) => {
            byRole[person.role] = (byRole[person.role] ?? 0) + 1;
        });
        return byRole;
    }, [profiles]);

    if (loading) {
        return (
            <AdminLayout title="Admin Console" subtitle="System-wide view of applications, accounts, announcements and scholarship settings.">
                <PageSkeleton rows={4} />
            </AdminLayout>
        );
    }

    if (windowsDesktop) {
        return (
            <AdminLayout
                title="Admin Console & Analytics"
                subtitle="Municipal Scholarship & Educational Assistance Management System"
                hideHeading
            >
                <WindowsAdminConsole
                    applications={applications}
                    applicants={applicants}
                    beneficiaries={beneficiaries}
                    allocations={allocations}
                    documents={documents}
                    activity={activity}
                    settings={settings}
                    byStatus={c}
                />
            </AdminLayout>
        );
    }

    const totalApplications = applications.length;
    const totalUsers = profiles.length;
    const studentCount = u.student ?? 0;
    const staffCount = u.staff ?? 0;
    const adminCount = u.admin ?? 0;

    const deadline = settings.application_deadline ? new Date(`${settings.application_deadline}T00:00:00`) : null;
    const deadlineText = deadline
        ? deadline.toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' })
        : '—';

    const documentsToVerify = documents.filter((doc) => ['submitted', 'under_verification'].includes(doc.document_status)).length;
    const inactiveUsers = profiles.filter((person) => person.is_active === false).length;
    const recentApplications = applications.slice(0, 5);
    const latestAnnouncements = announcements.slice(0, 4);

    // Hero figures (pictured layout).
    const evaluated = (c.approved ?? 0) + (c.rejected ?? 0) + (c.waitlisted ?? 0) + (c.incomplete ?? 0);
    const progressPct = totalApplications ? Math.round((evaluated / totalApplications) * 100) : 0;
    const daysLeft = deadline ? Math.max(0, Math.ceil((deadline - new Date()) / 86400000)) : null;
    const adminName = fullName || 'Admin';
    const periodLabel = `AY ${settings.academic_year ?? '—'}${settings.semester ? ` · ${settings.semester}` : ''}`;

    return (
        <AdminLayout
            title="Admin Console"
            subtitle="System-wide view of applications, accounts, announcements and scholarship settings."
        >
            <div className="panel-table-page space-y-6">
            {/* Admin hero */}
            <div className="page-hero relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1F3F] via-[#0E254B] to-[#143D73] p-6 text-white ring-1 ring-black/5 sm:p-8">
                <svg
                    className="pointer-events-none absolute -right-16 -top-28 h-80 w-80 text-[#F4B400]/25"
                    viewBox="0 0 200 200"
                    fill="none"
                    aria-hidden="true"
                >
                    <circle cx="140" cy="60" r="120" stroke="currentColor" strokeWidth="1.5" />
                    <circle cx="140" cy="60" r="84" stroke="currentColor" strokeWidth="1.2" opacity=".65" />
                </svg>
                <div className="pointer-events-none absolute -right-6 bottom-[-70px] h-48 w-48 rounded-full bg-white/[0.04]" />

                <div className="relative">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0">
                            <p className="mb-1.5 text-sm text-white/60">Welcome back, {adminName}</p>
                            <h2 className="text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-3xl">
                                Naujan Educational Assistance Program
                            </h2>
                        </div>
                        <div className="inline-flex items-center gap-2 rounded-xl border border-[#F4B400]/40 bg-[#F4B400]/[0.13] px-3 py-1.5 text-xs font-bold tracking-wide text-[#F8D77E] shadow-sm">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#F4B400]" />
                            {periodLabel}
                        </div>
                    </div>

                    <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-white/70">
                        {c.under_review ?? 0} application{(c.under_review ?? 0) === 1 ? '' : 's'} awaiting evaluation and {documentsToVerify} document{documentsToVerify === 1 ? '' : 's'} to verify.
                    </p>

                    <div className="mt-5 max-w-xl">
                        <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
                            <span className="text-[#F8D77E]">{progressPct}%</span>
                            <span className="text-white/60">{evaluated} of {totalApplications} evaluated</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10 ring-1 ring-inset ring-white/10">
                            <div
                                className="h-full rounded-full bg-gradient-to-r from-[#F4B400] to-[#E9A200] transition-all"
                                style={{ width: `${progressPct}%` }}
                            />
                        </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85 ring-1 ring-white/15">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
                            Under Review: {c.under_review ?? 0}
                        </span>
                        <span className="inline-block rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85 ring-1 ring-white/15">
                            Documents to verify: {documentsToVerify}
                        </span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/85 ring-1 ring-white/15">
                            <svg className="h-3.5 w-3.5 text-white/55" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
                            </svg>
                            Deadline: {deadlineText}
                            {daysLeft !== null && (
                                <span className="text-white/45">· {daysLeft} day{daysLeft === 1 ? '' : 's'} left</span>
                            )}
                        </span>
                    </div>

                    <div className="mt-5 flex flex-col gap-4 border-t border-white/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-white/60">
                            <span className="inline-flex items-center gap-1.5">
                                <svg className="h-4 w-4 text-white/45" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" />
                                </svg>
                                User accounts
                                <span className="font-bold text-white">{totalUsers}</span>
                                <span className="text-white/45">({studentCount} students · {staffCount} staff · {adminCount} admin)</span>
                            </span>
                        </div>
                        <Link
                            to="/admin/users"
                            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#C92A2A] px-7 py-3.5 text-base font-extrabold text-white shadow-lg shadow-black/10 transition-all hover:-translate-y-0.5 hover:bg-[#AD2121] sm:w-auto"
                        >
                            Manage Accounts
                            <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                            </svg>
                        </Link>
                    </div>
                </div>
            </div>

            {/* Application overview */}
            <section>
                <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500">Application Overview</h2>
                <div className="stat-strip grid grid-cols-2 gap-4 sm:gap-5 md:grid-cols-3 xl:grid-cols-5">
                    <StatCard label="Total" value={totalApplications} hint="all applications" icon={ICONS.clipboard} />
                    <StatCard label="Under Review" value={c.under_review ?? 0} hint="awaiting evaluation" tone="amber" icon={ICONS.eye} />
                    <StatCard label="Waitlisted" value={c.waitlisted ?? 0} hint="awaiting slot" tone="blue" icon={ICONS.list} />
                    <StatCard label="Approved" value={c.approved ?? 0} hint="active scholars" tone="green" icon={ICONS.check} />
                    <StatCard label="Rejected" value={c.rejected ?? 0} hint="not qualified" tone="red" icon={ICONS.x} />
                </div>
            </section>

            {/* Operations snapshot */}
            <section>
                <div className="stat-strip grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-3">
                    <StatCard label="User Accounts" value={totalUsers} hint={`${studentCount} students · ${staffCount} staff · ${adminCount} admin`} icon={ICONS.users} to="/admin/users" />
                    <StatCard label="Documents to Verify" value={documentsToVerify} hint="received, pending verification" tone="amber" icon={ICONS.folder} />
                    <StatCard label="Open Requests" value={requests.length} hint={`${inactiveUsers} deactivated account(s)`} tone="red" icon={ICONS.alert} />
                </div>
            </section>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 sm:gap-6">
                {/* Recent applications */}
                <section className="lg:col-span-2">
                    <div className="mb-3 flex items-center justify-between">
                        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">Recent Applications</h2>
                    </div>
                    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                        <div className="space-y-3 p-3 md:hidden">
                            {recentApplications.length === 0 ? (
                                <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-400">No applications yet.</p>
                            ) : recentApplications.map((app) => {
                                const status = STATUS_CARD[app.status];
                                return (
                                    <RecordCard
                                        key={app.id}
                                        code={app.reference_no ?? '—'}
                                        codeIcon="document"
                                        status={status?.label ?? app.status}
                                        statusClass={status?.cls ?? 'bg-slate-100 text-slate-600'}
                                        title={studentName(app)}
                                        subtitle={[app.application_type === 'renewal' ? 'Renewal' : 'New application'].filter(Boolean).join(' · ')}
                                        meta={[
                                            { icon: 'calendar', text: app.submitted_at ? new Date(app.submitted_at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Not yet submitted' },
                                        ]}
                                    />
                                );
                            })}
                        </div>
                        <div className="hidden overflow-x-auto md:block">
                            <table className="data-table w-full text-sm">
                                <thead>
                                    <tr className="border-b border-slate-200 bg-slate-50">
                                        <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Reference</th>
                                        <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Student</th>
                                        <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">Status</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {recentApplications.length === 0 ? (
                                        <tr>
                                            <td colSpan={3} className="px-4 py-10 text-center text-sm text-slate-400">No applications yet.</td>
                                        </tr>
                                    ) : recentApplications.map((app) => (
                                        <tr key={app.id} className="transition-colors hover:bg-slate-50">
                                            <td data-label="Reference" className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-700">{app.reference_no ?? '—'}</td>
                                            <td data-label="Student" className="px-4 py-3 font-medium text-slate-800">{studentName(app)}</td>
                                            <td data-label="Status" className="px-4 py-3"><StatusBadge status={app.status} /></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </section>

                {/* Announcements feed */}
                <section>
                    <div className="mb-3 flex items-center justify-between">
                        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">Latest Announcements</h2>
                        <Link to="/admin/announcements" className="text-sm font-semibold text-[#0E254B] hover:underline">
                            Manage →
                        </Link>
                    </div>
                    <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                        {latestAnnouncements.length === 0 ? (
                            <p className="px-5 py-10 text-center text-sm text-slate-400">No announcements yet.</p>
                        ) : latestAnnouncements.map((a) => (
                            <div key={a.id} className="px-5 py-4">
                                <div className="mb-1 flex items-center gap-2">
                                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${CATEGORY_STYLES[a.category] ?? CATEGORY_STYLES.info}`}>
                                        {a.category}
                                    </span>
                                    {!a.is_published && (
                                        <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                                            Hidden
                                        </span>
                                    )}
                                </div>
                                <p className="text-sm font-semibold leading-snug text-[#0E254B]">{a.title}</p>
                                <p className="mt-1 line-clamp-2 text-xs text-slate-500">{a.body}</p>
                                <p className="mt-1.5 text-[11px] text-slate-400">
                                    {new Date(a.published_at ?? a.created_at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })}
                                </p>
                            </div>
                        ))}
                    </div>
                </section>
            </div>

            {/* Operations launcher */}
            <section>
                <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500">NEAP Operations</h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
                    {OPERATIONS.map((op) => (
                        <Link
                            key={op.label}
                            to={op.to}
                            className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:border-[#0E254B]/30 hover:shadow-md"
                        >
                            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#0E254B]/[0.07] text-[#0E254B] transition-colors group-hover:bg-[#0E254B] group-hover:text-white">
                                <svg className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d={op.icon} />
                                </svg>
                            </span>
                            <p className="mt-2.5 text-sm font-bold text-slate-800">{op.label}</p>
                            <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{op.desc}</p>
                        </Link>
                    ))}
                </div>
            </section>
            </div>
        </AdminLayout>
    );
}
