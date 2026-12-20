import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import StaffLayout from '@/layouts/StaffLayout';
import { useAuth } from '@/context/AuthContext';
import {
    fetchApplicantsByUser,
    fetchBeneficiaries,
    fetchDocumentRows,
    fetchGrantAllocations,
    fetchOpenDocumentRequests,
    fetchSettings,
    fetchStaffApplications,
    fetchUpcomingActivities,
} from '@/lib/data';
import { formatDate, formatMoney } from '@/lib/format';
import PageSkeleton from '@/components/PageSkeleton';
import { Icon, ICONS } from '@/components/icons';
import { FormError } from '@/components/Form';

const CARD =
    'rounded-xl border border-[#DDE3EC] bg-white shadow-[0_1px_2px_rgba(16,41,79,0.04)]';

const STATUS_META = {
    draft: { label: 'Draft', icon: ICONS.edit, iconCls: 'text-[#718096]', dot: 'bg-[#94A3B8]', badge: 'bg-[#EEF2F6] text-[#4A5A6E]' },
    submitted: { label: 'Submitted', icon: ICONS.doc, iconCls: 'text-[#315B91]', dot: 'bg-[#315B91]', badge: 'bg-[#EAF1F9] text-[#315B91]' },
    under_review: { label: 'Under Review', icon: ICONS.eye, iconCls: 'text-[#9A6A10]', dot: 'bg-[#C08A2E]', badge: 'bg-[#FBF3E2] text-[#8A5D00]' },
    waitlisted: { label: 'Waitlisted', icon: ICONS.list, iconCls: 'text-violet-700', dot: 'bg-violet-500', badge: 'bg-violet-50 text-violet-700' },
    approved: { label: 'Approved', icon: ICONS.check, iconCls: 'text-[#2F7D4F]', dot: 'bg-[#2F7D4F]', badge: 'bg-[#E9F4EE] text-[#276749]' },
    rejected: { label: 'Rejected', icon: ICONS.x, iconCls: 'text-[#B83A3A]', dot: 'bg-[#B83A3A]', badge: 'bg-[#FAECEC] text-[#A83232]' },
    incomplete: { label: 'Incomplete', icon: ICONS.alert, iconCls: 'text-[#C2701E]', dot: 'bg-[#C2701E]', badge: 'bg-[#FDF0E6] text-[#B45F1A]' },
};

const DONUT_SIZE = 148;
const DONUT_STROKE = 15;
const DONUT_RADIUS = (DONUT_SIZE - DONUT_STROKE) / 2;
const DONUT_CIRC = 2 * Math.PI * DONUT_RADIUS;

const STAFF_QUICK_ACTIONS = [
    { label: 'Verify Documents', to: '/staff/documents', icon: ICONS.folder },
    { label: 'Manage Service Activities', to: '/staff/service', icon: ICONS.calendar },
    { label: 'Generate Official Reports', to: '/staff/reports', icon: ICONS.chart },
];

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

function StatusBadge({ status }) {
    const meta = STATUS_META[status] ?? { label: status ?? '—', badge: 'bg-[#EEF2F6] text-[#4A5A6E]' };
    return (
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold ${meta.badge}`}>
            <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" aria-hidden="true" />
            {meta.label}
        </span>
    );
}

function MetricCard({ label, value, icon, iconCls = 'text-[#718096]', hint, to }) {
    const text = String(value);
    // Long peso figures (e.g. ₱1,250,000.00) step down a size so they stay on one line.
    const valueSize = text.length > 11
        ? 'text-[20px] sm:text-[22px]'
        : text.length > 7
            ? 'text-[24px] sm:text-[26px]'
            : 'text-[26px] sm:text-[28px]';

    const body = (
        <div className={`${CARD} flex h-full min-h-[108px] flex-col justify-between px-4 py-4 transition-colors hover:border-[#C3D1E0] sm:px-5`}>
            <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-semibold leading-snug text-[#5B6B7F] sm:text-[12.5px]">{label}</p>
                {icon && <Icon path={icon} className={`mt-0.5 h-[18px] w-[18px] shrink-0 ${iconCls}`} />}
            </div>
            <div className="mt-3">
                <p className={`${valueSize} font-bold leading-none tracking-tight text-[#10294F] tabular-nums`}>{value}</p>
                {hint && <p className="mt-2 text-[12px] leading-relaxed text-[#718096]">{hint}</p>}
            </div>
        </div>
    );

    return to ? (
        <Link to={to} className="block h-full rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#315B91]/40">
            {body}
        </Link>
    ) : (
        body
    );
}

function studentName(app, applicants) {
    const applicant = app.user_id ? applicants[app.user_id] : null;
    if (applicant) return `${applicant.last_name}, ${applicant.given_name}`;
    return app.student?.full_name ?? '—';
}

function EmptyPanel({ icon, title, message }) {
    return (
        <div className="px-4 py-6 text-center sm:px-5 sm:py-10">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-[#DDE3EC] bg-[#F7F9FB] text-[#718096]">
                <Icon path={icon} className="h-5 w-5" />
            </div>
            <p className="mt-3 text-[13px] font-semibold text-[#263445]">{title}</p>
            <p className="mx-auto mt-1 max-w-sm text-[12px] leading-relaxed text-[#718096]">{message}</p>
        </div>
    );
}

// ── Windows desktop console (matches the Admin Console visual system) ───────

function WindowsStaffConsole({
    applications,
    applicants,
    beneficiaries,
    allocations,
    documents,
    requests,
    activities,
    settings,
    byStatus,
    error,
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
    const openPct = allocationTotal > 0 ? Math.min(100, Math.round((openAllocationTotal / allocationTotal) * 100)) : 0;

    const activeBeneficiaryRows = beneficiaries.filter((row) => row.status === 'active');
    const activeBeneficiaries = beneficiaries.length > 0 ? activeBeneficiaryRows.length : approved;
    const collegeCount = activeBeneficiaryRows.filter((row) => row.level === 'college').length;
    const shsCount = activeBeneficiaryRows.filter((row) => row.level === 'shs').length;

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
    const deadlineDate = settings.application_deadline ? new Date(`${settings.application_deadline}T00:00:00`) : null;
    const daysLeft = deadlineDate ? Math.max(0, Math.ceil((deadlineDate - new Date()) / 86400000)) : null;
    const deadlineText = deadlineDate
        ? deadlineDate.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
        : 'Not set';
    const deadlineNote = !deadlineDate
        ? 'Application deadline is not set.'
        : daysLeft === 0
            ? 'Application deadline is today.'
            : `${daysLeft} day${daysLeft === 1 ? '' : 's'} remaining before the application deadline.`;

    const applicantName = (app) => {
        const applicant = app.user_id ? applicants[app.user_id] : null;
        if (applicant) return `${applicant.last_name}, ${applicant.given_name}`;
        return app.student?.full_name ?? '—';
    };
    const barangayOf = (app) => applicants[app.user_id]?.barangay?.trim() || '—';
    const tierOf = (app) => {
        const level = beneficiaryByApplication.get(app.id)?.level;
        return level === 'college' ? 'College' : level === 'shs' ? 'SHS' : '—';
    };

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

    const valueSize = (value) => {
        const length = String(value).length;
        if (length > 11) return 'text-[20px]';
        if (length > 7) return 'text-[23px]';
        return 'text-[26px]';
    };

    const kpis = [
        {
            key: 'total',
            label: 'Total Applications',
            value: total,
            icon: ICONS.clipboard,
            hint: `Program applications for AY ${academicYear}`,
            footer: (
                <p className="border-t border-[#EDF1F5] pt-2.5 text-[11.5px] text-[#52637A]">
                    <span className="font-semibold text-[#10294F]">{total - (byStatus.draft ?? 0)} submitted</span>
                    {' · '}
                    <span className="font-semibold text-[#10294F]">{evaluated} evaluated</span>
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
            key: 'beneficiaries',
            label: 'Active Beneficiaries',
            value: activeBeneficiaries,
            icon: ICONS.users,
            hint: beneficiaries.length > 0
                ? shsCount + collegeCount > 0
                    ? `${shsCount} SHS · ${collegeCount} College`
                    : `${activeBeneficiaries} registered · assistance tier not assigned`
                : `${approved} approved application${approved === 1 ? '' : 's'}`,
            footer: <ConsolePill tone="green">{activeBeneficiaries} registered</ConsolePill>,
        },
        {
            key: 'allocation',
            label: 'Program Allocation',
            value: formatMoney(allocationTotal),
            icon: ICONS.money,
            hint: `${openAllocations} open allocation${openAllocations === 1 ? '' : 's'}`,
            footer: <ConsolePill tone="gray">{fundedLevels} grant level{fundedLevels === 1 ? '' : 's'} funded</ConsolePill>,
        },
        {
            key: 'documents',
            label: 'Pending Requirements',
            value: `${pendingDocs} Document${pendingDocs === 1 ? '' : 's'}`,
            icon: ICONS.folder,
            hint: `${requests.length} open document request${requests.length === 1 ? '' : 's'}`,
            footer: documents.length === 0 ? (
                <ConsolePill tone="gray">No documents on file</ConsolePill>
            ) : (
                <ConsolePill tone={verifiedPct >= 100 ? 'green' : 'gray'}>
                    <Icon path={ICONS.check} className="h-3 w-3" strokeWidth={2.4} /> Verified: {verifiedPct}%
                </ConsolePill>
            ),
        },
    ];

    const openArc = allocationTotal > 0 ? (Math.min(openAllocationTotal, allocationTotal) / allocationTotal) * DONUT_CIRC : 0;
    const otherArc = allocationTotal > 0 ? Math.max(DONUT_CIRC - openArc, 0) : 0;
    const donutCenter = DONUT_SIZE / 2;

    return (
        <div className="staff-dashboard -mx-4 -mt-6 bg-[#F3F5F8] px-4 pb-4 pt-4 sm:-mx-6 sm:-mt-8 sm:px-6 sm:pt-6 lg:-mx-8 lg:px-8">
            <div className="mx-auto w-full max-w-[1400px] space-y-4">
                <FormError>{error}</FormError>

                <header className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                        <h1 className="text-[22px] font-bold leading-tight tracking-[-0.01em] text-[#10294F] sm:text-[24px]">
                            Staff Console &amp; Analytics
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
                            to="/staff/applications"
                            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-[#10294F] px-3.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#1B3A66]"
                        >
                            <Icon path={ICONS.clipboard} className="h-3.5 w-3.5" strokeWidth={2.2} />
                            Review Applications
                        </Link>
                        <Link
                            to="/staff/reports"
                            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-[#DDE3EC] bg-white px-3.5 text-[12.5px] font-semibold text-[#10294F] transition-colors hover:border-[#B9C8D9] hover:bg-[#F3F5F8]"
                        >
                            <Icon path={ICONS.chart} className="h-3.5 w-3.5" />
                            Official Reports
                        </Link>
                    </div>
                </header>

                <section aria-label="Program overview" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
                    {kpis.map((kpi) => (
                        <div key={kpi.key} className={`${CARD} flex h-full flex-col p-4`}>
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

                <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
                    <section className={`${CARD} p-4 sm:p-5`} aria-labelledby="staff-pipeline-heading">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <h2 id="staff-pipeline-heading" className="text-[15px] font-bold text-[#10294F]">
                                    Application Pipeline &amp; Assessment
                                </h2>
                                <p className="mt-0.5 text-[12px] text-[#718096]">
                                    Progress of current applications through each workflow stage.
                                </p>
                            </div>
                            <Link
                                to="/staff/applications"
                                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#DDE3EC] bg-white px-3 text-[12px] font-semibold text-[#10294F] transition-colors hover:border-[#B9C8D9] hover:bg-[#F3F5F8]"
                            >
                                View Applications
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

                    <section className={`${CARD} p-4 sm:p-5`} aria-labelledby="staff-budget-heading">
                        <h2 id="staff-budget-heading" className="text-[15px] font-bold text-[#10294F]">
                            Budget &amp; Allocation Overview
                        </h2>
                        <p className="mt-0.5 text-[12px] text-[#718096]">Recorded budget available across grant levels</p>
                        <div className="mt-3 flex items-center justify-center gap-3">
                            <span className="text-[16px] font-bold text-[#10294F]" aria-hidden="true">₱</span>
                            <svg
                                viewBox={`0 0 ${DONUT_SIZE} ${DONUT_SIZE}`}
                                className="h-[132px] w-[132px]"
                                role="img"
                                aria-label="Open allocation share"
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
                                No budget allocation has been recorded yet. Grant levels and benefit amounts are managed in Grant Configuration.
                            </p>
                        )}
                    </section>
                </div>

                <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
                    <section className={`${CARD} overflow-hidden`} aria-labelledby="staff-recent-actions-heading">
                        <div className="px-4 py-3.5 sm:px-5">
                            <h2 id="staff-recent-actions-heading" className="text-[15px] font-bold text-[#10294F]">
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
                                    ) : recentApplications.map((app) => (
                                        <tr key={app.id} className="transition-colors hover:bg-[#F7F9FB]">
                                            <td className="px-4 py-3 sm:px-5">
                                                <p className="font-semibold text-[#10294F]">{applicantName(app)}</p>
                                                <p className="mt-0.5 text-[11px] text-[#718096]">
                                                    {app.reference_no ?? '—'} · {app.application_type === 'renewal' ? 'Renewal' : 'New Application'}
                                                </p>
                                            </td>
                                            <td className="px-4 py-3 text-[#52637A]">{barangayOf(app)}</td>
                                            <td className="px-4 py-3 text-[#52637A]">{tierOf(app)}</td>
                                            <td className="px-4 py-3"><StatusBadge status={app.status} /></td>
                                            <td className="px-4 py-3 text-right sm:px-5">
                                                <Link
                                                    to={`/staff/applications/${app.id}`}
                                                    className="inline-flex h-8 items-center justify-center rounded-md border border-[#DDE3EC] bg-white px-3 text-[12px] font-semibold text-[#10294F] transition-colors hover:border-[#B9C8D9] hover:bg-[#F3F5F8]"
                                                >
                                                    Review
                                                </Link>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <section className={`${CARD} p-4 sm:p-5`} aria-labelledby="staff-operations-heading">
                        <h2 id="staff-operations-heading" className="text-[15px] font-bold text-[#10294F]">
                            Operations &amp; Follow-ups
                        </h2>
                        <p className="mt-0.5 text-[12px] text-[#718096]">
                            {pendingDocs > 0
                                ? `${pendingDocs} document${pendingDocs === 1 ? '' : 's'} awaiting verification.`
                                : 'Routine document verification is up to date.'}
                        </p>
                        <ul className="mt-3 space-y-1">
                            {STAFF_QUICK_ACTIONS.map((item) => (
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
                        <div className="mt-3 border-t border-[#EDF1F5] pt-3">
                            <p className="text-[11.5px] font-semibold text-[#263445]">Application Deadline</p>
                            <p className="mt-0.5 text-[11.5px] text-[#718096]">{deadlineText} · {deadlineNote}</p>
                        </div>
                    </section>
                </div>

                <section className={CARD} aria-labelledby="staff-activities-heading">
                    <div className="flex items-center justify-between gap-3 border-b border-[#EDF1F5] px-4 py-3.5 sm:px-5">
                        <div>
                            <h2 id="staff-activities-heading" className="text-[15px] font-bold text-[#10294F]">Upcoming Service Activities</h2>
                            <p className="mt-0.5 text-[12px] text-[#718096]">Scheduled activities for student service obligation.</p>
                        </div>
                        <Link to="/staff/service" className="shrink-0 text-[12px] font-semibold text-[#315B91] hover:text-[#10294F] hover:underline">
                            View all
                        </Link>
                    </div>
                        {activities.length === 0 ? (
                            <EmptyPanel
                                icon={ICONS.calendar}
                                title="No planned activities"
                                message="Scheduled service activities will appear here once they are added."
                            />
                        ) : (
                            <ul className="divide-y divide-[#EDF1F5]">
                                {activities.map((activity) => {
                                    const statusLabel = activity.status
                                        ? activity.status.charAt(0).toUpperCase() + activity.status.slice(1)
                                        : 'Planned';
                                    const badgeCls = activity.status === 'ongoing' ? 'bg-[#EAF1F9] text-[#315B91]' : 'bg-[#EEF2F6] text-[#4A5A6E]';
                                    const meta = [
                                        activity.activity_date
                                            ? formatDate(activity.activity_date, { month: 'short', day: 'numeric', year: 'numeric' })
                                            : 'No date set',
                                        activity.location,
                                        activity.obligation_type ? activity.obligation_type.replace(/_/g, ' ') : null,
                                    ].filter(Boolean);
                                    return (
                                        <li key={activity.id} className="flex items-start justify-between gap-3 px-4 py-3 sm:px-5">
                                            <div className="flex min-w-0 items-start gap-3">
                                                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#F3F5F8] text-[#315B91]">
                                                    <Icon path={ICONS.calendar} className="h-4 w-4" />
                                                </span>
                                                <div className="min-w-0">
                                                    <p className="text-[13px] font-semibold leading-snug text-[#263445]">{activity.title}</p>
                                                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-[#718096]">{meta.join(' · ')}</p>
                                                </div>
                                            </div>
                                            <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold ${badgeCls}`}>
                                                <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" aria-hidden="true" />
                                                {statusLabel}
                                            </span>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                </section>
            </div>
        </div>
    );
}

export default function StaffDashboard() {
    const { fullName } = useAuth();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [applications, setApplications] = useState([]);
    const [applicants, setApplicants] = useState({});
    const [documents, setDocuments] = useState([]);
    const [requests, setRequests] = useState([]);
    const [activities, setActivities] = useState([]);
    const [allocations, setAllocations] = useState([]);
    const [beneficiaries, setBeneficiaries] = useState([]);
    const [settings, setSettings] = useState({});

    // Match the Admin Console on Windows desktop only. Phones and other
    // operating systems keep the established staff dashboard below.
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
                const [apps, docs, openRequests, serviceActivities, config, allocationRows, beneficiaryRows] = await Promise.all([
                    fetchStaffApplications(),
                    fetchDocumentRows(),
                    fetchOpenDocumentRequests(),
                    fetchUpcomingActivities(4),
                    fetchSettings(),
                    fetchGrantAllocations().catch(() => []),
                    fetchBeneficiaries().catch(() => []),
                ]);
                if (!active) return;
                // Archived applications and their documents stay out of the stats.
                const activeApps = apps.filter((app) => !app.is_archived);
                const activeAppIds = new Set(activeApps.map((app) => app.id));
                const userIds = [...new Set(activeApps.map((app) => app.user_id))];
                let people = {};
                try {
                    people = await fetchApplicantsByUser(userIds);
                } catch {
                    // Applicant names are supplementary; the operational totals still render.
                }
                if (!active) return;
                setApplications(activeApps);
                setApplicants(people ?? {});
                setDocuments(docs.filter((doc) => activeAppIds.has(doc.application_id)));
                setRequests(openRequests.filter((row) => activeAppIds.has(row.application_id)));
                setActivities(serviceActivities);
                setAllocations(allocationRows ?? []);
                setBeneficiaries(beneficiaryRows ?? []);
                setSettings(config ?? {});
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
        const byStatus = {};
        applications.forEach((app) => {
            byStatus[app.status] = (byStatus[app.status] ?? 0) + 1;
        });
        return byStatus;
    }, [applications]);

    const pendingDocuments = documents.filter((doc) => ['submitted', 'under_verification'].includes(doc.document_status)).length;

    if (loading) {
        return (
            <StaffLayout title="Staff Dashboard" subtitle="Application processing, requirements, beneficiaries and budget allocations at a glance.">
                <PageSkeleton rows={4} />
            </StaffLayout>
        );
    }

    if (windowsDesktop) {
        return (
            <StaffLayout
                title="Staff Console & Analytics"
                subtitle="Municipal Scholarship & Educational Assistance Management System"
                hideHeading
            >
                <WindowsStaffConsole
                    applications={applications}
                    applicants={applicants}
                    beneficiaries={beneficiaries}
                    allocations={allocations}
                    documents={documents}
                    requests={requests}
                    activities={activities}
                    settings={settings}
                    byStatus={counts}
                    error={error}
                />
            </StaffLayout>
        );
    }

    const total = applications.length;
    const c = counts;
    const recentApplications = applications.slice(0, 6);
    const approvedBeneficiaries = c.approved ?? 0;

    const academicYear = settings.academic_year ?? '2026–2027';
    const deadlineDate = settings.application_deadline ? new Date(`${settings.application_deadline}T00:00:00`) : null;
    const deadlineText = deadlineDate
        ? deadlineDate.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })
        : '—';
    const daysLeft = deadlineDate ? Math.max(0, Math.ceil((deadlineDate - new Date()) / 86400000)) : null;
    const deadlineNote = deadlineDate
        ? daysLeft === 0
            ? 'Deadline is today'
            : `${daysLeft} day${daysLeft === 1 ? '' : 's'} remaining`
        : 'Deadline not set';
    const evaluated = (c.approved ?? 0) + (c.rejected ?? 0) + (c.waitlisted ?? 0) + (c.incomplete ?? 0);
    const progressPct = total ? Math.round((evaluated / total) * 100) : 0;
    const staffName = fullName || 'NEAP Staff';
    const managementItems = [
        {
            key: 'documents',
            label: 'Documents to Verify',
            value: pendingDocuments,
            icon: ICONS.folder,
            iconCls: 'text-[#9A6A10]',
            hint: `${requests.length} open document request${requests.length === 1 ? '' : 's'}`,
            to: '/staff/documents',
        },
        {
            key: 'beneficiaries',
            label: 'Active Beneficiaries',
            value: approvedBeneficiaries,
            icon: ICONS.users,
            iconCls: 'text-[#2F7D4F]',
            hint: 'Registered scholars and service obligations',
            to: '/staff/applications',
        },
        {
            key: 'activities',
            label: 'Upcoming Service Activities',
            value: activities.length,
            icon: ICONS.calendar,
            iconCls: 'text-[#315B91]',
            hint: 'Assign and verify student participation',
        },
    ];

    return (
        <StaffLayout
            title="Staff Dashboard"
            subtitle="Application processing, requirements, beneficiaries and budget allocations at a glance."
            hideHeading
        >
            <div className="staff-dashboard -mx-4 -mt-6 bg-[#F3F5F8] px-4 pb-2 pt-4 sm:-mx-6 sm:-mt-8 sm:px-6 sm:pt-6 lg:-mx-8 lg:px-8">
                <div className="mx-auto w-full max-w-[1400px] space-y-4 sm:space-y-5">
                    <FormError>{error}</FormError>

                    {/* Page heading */}
                    <header className="flex items-center justify-between gap-2 border-b border-[#DDE3EC] pb-3 sm:items-end sm:gap-3 sm:pb-4">
                        <div className="min-w-0">
                            <h1 className="text-[20px] font-bold leading-tight tracking-[-0.01em] text-[#10294F] sm:text-[24px]">
                                Staff Dashboard
                            </h1>
                            <p className="mt-1 hidden text-[13px] leading-relaxed text-[#718096] sm:block">
                                Application processing, requirements, beneficiaries and budget allocations at a glance.
                            </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                            <span className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[#DDE3EC] bg-white px-2 text-[11px] font-semibold text-[#263445] sm:h-8 sm:gap-2 sm:px-3 sm:text-[12px]">
                                <span className="h-1.5 w-1.5 rounded-full bg-[#D5A52C]" aria-hidden="true" />
                                <span className="sm:hidden">AY {academicYear}</span>
                                <span className="hidden sm:inline">Academic Year {academicYear}</span>
                            </span>
                        </div>
                    </header>

                    {/* Program summary */}
                    <section className="rounded-xl bg-[#10294F] p-4 text-white sm:p-6" aria-label="Program summary">
                        <div className="grid gap-4 sm:gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] xl:items-center">
                            <div className="min-w-0">
                                <p className="text-[12px] font-medium text-white/70 sm:text-[12.5px]">Welcome back, {staffName}</p>
                                <h2 className="mt-1 text-[18px] font-bold leading-snug sm:text-[22px]">
                                    Naujan Educational Assistance Program
                                </h2>
                                <p className="mt-1 hidden text-[12px] text-white/65 sm:block sm:text-[12.5px]">
                                    Academic Year {academicYear} · Scholarship administration overview
                                </p>
                                {/* Phones get full-width stacked actions for comfortable tapping; desktop keeps them inline. */}
                                <div className="mt-3 grid grid-cols-1 gap-2 sm:mt-4 sm:flex sm:flex-wrap sm:items-center">
                                    <Link
                                        to="/staff/applications"
                                        className="inline-flex h-11 items-center justify-center gap-1.5 rounded-md bg-[#D5A52C] px-4 text-[13px] font-bold text-[#10294F] transition-colors hover:bg-[#C7971F] sm:h-9 sm:text-[13px]"
                                    >
                                        Review Applications
                                        <Icon path={ICONS.chevronRight} className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" strokeWidth={2.2} />
                                    </Link>
                                    <Link
                                        to="/staff/documents"
                                        className="inline-flex h-11 items-center justify-center gap-1.5 rounded-md border border-white/25 px-4 text-[13px] font-semibold text-white transition-colors hover:bg-white/10 sm:h-9 sm:text-[13px]"
                                    >
                                        Verify Documents
                                    </Link>
                                </div>
                            </div>

                            {/* Phones show the four actionable figures; active beneficiaries repeat in
                                Management Overview directly below. Desktop shows all five. */}
                            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5">
                                <div className="rounded-lg bg-white/[0.07] px-3 py-2.5 sm:px-3.5 sm:py-3">
                                    <dt className="text-[11px] font-medium leading-tight text-white/65 sm:text-[11px] sm:leading-snug">Applications under review</dt>
                                    <dd className="mt-1 text-[16px] font-bold leading-none tabular-nums sm:mt-1.5 sm:text-[18px]">{c.under_review ?? 0}</dd>
                                </div>
                                <div className="rounded-lg bg-white/[0.07] px-3 py-2.5 sm:px-3.5 sm:py-3">
                                    <dt className="text-[11px] font-medium leading-tight text-white/65 sm:text-[11px] sm:leading-snug">Documents awaiting verification</dt>
                                    <dd className="mt-1 text-[16px] font-bold leading-none tabular-nums sm:mt-1.5 sm:text-[18px]">{pendingDocuments}</dd>
                                </div>
                                <div className="rounded-lg bg-white/[0.07] px-3 py-2.5 sm:px-3.5 sm:py-3">
                                    <dt className="text-[11px] font-medium leading-tight text-white/65 sm:text-[11px] sm:leading-snug">Evaluation progress</dt>
                                    <dd className="mt-1 flex items-baseline gap-1.5 sm:mt-1.5">
                                        <span className="text-[16px] font-bold leading-none tabular-nums sm:text-[18px]">{progressPct}%</span>
                                        <span className="text-[10px] text-white/60 sm:text-[10.5px]">{evaluated} of {total} evaluated</span>
                                    </dd>
                                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-sm bg-white/15 sm:mt-2">
                                        <div className="h-full rounded-sm bg-[#D5A52C] transition-all" style={{ width: `${progressPct}%` }} />
                                    </div>
                                </div>
                                <div className="rounded-lg bg-white/[0.07] px-3 py-2.5 sm:px-3.5 sm:py-3">
                                    <dt className="text-[11px] font-medium leading-tight text-white/65 sm:text-[11px] sm:leading-snug">Application deadline</dt>
                                    <dd className="mt-1 text-[14px] font-bold leading-tight tabular-nums sm:mt-1.5 sm:text-[16px]">{deadlineText}</dd>
                                    <dd className="mt-0.5 text-[10px] text-white/60 sm:text-[10.5px]">{deadlineNote}</dd>
                                </div>
                                <div className="hidden rounded-lg bg-white/[0.07] px-3 py-2.5 sm:block sm:px-3.5 sm:py-3">
                                    <dt className="text-[10.5px] font-medium leading-tight text-white/65 sm:text-[11px] sm:leading-snug">Active beneficiaries</dt>
                                    <dd className="mt-1 text-[16px] font-bold leading-none tabular-nums sm:mt-1.5 sm:text-[18px]">{approvedBeneficiaries}</dd>
                                </div>
                            </dl>
                        </div>
                    </section>

                    {/* Application statistics */}
                    <section aria-labelledby="applications-heading">
                        <div className="mb-2 flex items-center justify-between gap-3 sm:mb-2.5">
                            <h2 id="applications-heading" className="text-[15px] font-bold text-[#263445] sm:text-[14px]">Applications</h2>
                            <Link
                                to="/staff/applications"
                                className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#315B91] hover:text-[#10294F] hover:underline sm:text-[12px]"
                            >
                                View all applications
                                <Icon path={ICONS.chevronRight} className="h-3.5 w-3.5 sm:h-3 sm:w-3" strokeWidth={2.2} />
                            </Link>
                        </div>

                        {/* Mobile compact stats */}
                        <div className="space-y-2 sm:hidden">
                            <div className={`${CARD} flex items-center justify-between gap-2 px-4 py-3`}>
                                <span className="flex items-center gap-2 text-[13px] font-semibold text-[#52637A]">
                                    <Icon path={ICONS.clipboard} className="h-4 w-4 text-[#10294F]" />
                                    Total Applications
                                </span>
                                <span className="text-[20px] font-bold leading-none tracking-tight text-[#10294F] tabular-nums">{total}</span>
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                                {['submitted', 'under_review', 'waitlisted', 'approved', 'rejected', 'incomplete', 'draft'].map((key) => {
                                    const meta = STATUS_META[key];
                                    return (
                                        <div key={key} className={`${CARD} px-2.5 py-2.5`}>
                                            <p className="flex items-start gap-1.5 text-[10.5px] font-semibold leading-tight text-[#718096] min-[360px]:text-[11px]">
                                                <span className={`mt-[3px] h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`} aria-hidden="true" />
                                                <span className="min-w-0">{meta.label}</span>
                                            </p>
                                            <p className="mt-1.5 text-[18px] font-bold leading-none tracking-tight text-[#10294F] tabular-nums">{c[key] ?? 0}</p>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        <div className="hidden grid-cols-2 gap-4 sm:grid md:grid-cols-4 2xl:grid-cols-8">
                            <MetricCard label="Total Applications" value={total} icon={ICONS.clipboard} iconCls="text-[#10294F]" />
                            {['submitted', 'under_review', 'waitlisted', 'approved', 'rejected', 'incomplete', 'draft'].map((key) => {
                                const meta = STATUS_META[key];
                                return (
                                    <MetricCard
                                        key={key}
                                        label={meta.label}
                                        value={c[key] ?? 0}
                                        icon={meta.icon}
                                        iconCls={meta.iconCls}
                                    />
                                );
                            })}
                        </div>
                    </section>

                    {/* Management statistics */}
                    <section aria-labelledby="management-heading">
                        <div className="mb-2 sm:mb-2.5">
                            <h2 id="management-heading" className="text-[15px] font-bold text-[#263445] sm:text-[14px]">Management Overview</h2>
                        </div>

                        {/* Mobile compact rows */}
                        <div className="space-y-2 sm:hidden">
                            {managementItems.map(({ key, label, value, icon, iconCls, hint, to }) => {
                                const content = (
                                    <>
                                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F3F5F8]">
                                            <Icon path={icon} className={`h-4 w-4 ${iconCls}`} />
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <p className="text-[13px] font-semibold leading-tight text-[#263445]">{label}</p>
                                            <p className="mt-1 truncate text-[11.5px] leading-tight text-[#718096]">{hint}</p>
                                        </div>
                                        <p className="shrink-0 text-[16px] font-bold leading-none tracking-tight text-[#10294F] tabular-nums">{value}</p>
                                        {to && <Icon path={ICONS.chevronRight} className="h-4 w-4 shrink-0 text-[#718096]" strokeWidth={2.2} />}
                                    </>
                                );
                                const rowCls = `${CARD} flex items-center gap-3 px-4 py-3`;
                                return to ? (
                                    <Link key={key} to={to} className={`${rowCls} transition-colors hover:border-[#C3D1E0]`}>
                                        {content}
                                    </Link>
                                ) : (
                                    <div key={key} className={rowCls}>
                                        {content}
                                    </div>
                                );
                            })}
                        </div>

                        <div className="hidden gap-4 sm:grid sm:grid-cols-2 xl:grid-cols-3">
                            {managementItems.map(({ key, ...item }) => (
                                <MetricCard key={key} {...item} />
                            ))}
                        </div>
                    </section>

                    {/* Recent applications */}
                    <section aria-labelledby="recent-heading" className={CARD}>
                        <div className="flex items-center justify-between gap-2 border-b border-[#EDF1F5] px-4 py-3 sm:gap-3 sm:px-5 sm:py-3.5">
                            <div className="min-w-0">
                                <h2 id="recent-heading" className="text-[15px] font-bold text-[#263445] sm:text-[14px]">Recent Applications</h2>
                                <p className="mt-0.5 hidden text-[12px] text-[#718096] sm:block">Latest applications received and their current status.</p>
                            </div>
                            <Link
                                to="/staff/applications"
                                className="inline-flex shrink-0 items-center gap-1 text-[12.5px] font-semibold text-[#315B91] hover:text-[#10294F] hover:underline sm:text-[12px]"
                            >
                                <span className="sm:hidden">View all</span>
                                <span className="hidden sm:inline">View All Applications</span>
                                <Icon path={ICONS.chevronRight} className="h-3.5 w-3.5 sm:h-3 sm:w-3" strokeWidth={2.2} />
                            </Link>
                        </div>

                        {recentApplications.length === 0 ? (
                            <EmptyPanel
                                icon={ICONS.clipboard}
                                title="No applications yet"
                                message="Applications submitted by students will appear here for review."
                            />
                        ) : (
                            <>
                                {/* Mobile list: four recent rows keeps the phone page short; full list is one tap away. */}
                                <ul className="divide-y divide-[#EDF1F5] md:hidden">
                                    {recentApplications.slice(0, 4).map((app) => {
                                        const applicant = applicants[app.user_id];
                                        return (
                                            <li key={app.id} className="px-4 py-3.5">
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <p className="truncate text-[13.5px] font-semibold text-[#10294F]">
                                                            {studentName(app, applicants)}
                                                        </p>
                                                        <p className="mt-1 font-mono text-[11.5px] text-[#718096]">
                                                            {app.reference_no ?? '—'}
                                                        </p>
                                                    </div>
                                                    <StatusBadge status={app.status} />
                                                </div>
                                                <div className="mt-2.5 flex items-center justify-between gap-3">
                                                    <p className="min-w-0 truncate text-[11.5px] text-[#718096]">
                                                        {app.application_type === 'renewal' ? 'Renewal' : 'New Application'}
                                                        {' · '}
                                                        {app.submitted_at
                                                            ? formatDate(app.submitted_at, { month: 'short', day: 'numeric', year: 'numeric' })
                                                            : 'Not submitted'}
                                                        {applicant?.barangay ? ` · Brgy. ${applicant.barangay}` : ''}
                                                    </p>
                                                    <Link
                                                        to={`/staff/applications/${app.id}`}
                                                        className="inline-flex h-9 shrink-0 items-center justify-center rounded-md border border-[#DDE3EC] bg-white px-3.5 text-[12.5px] font-semibold text-[#10294F] transition-colors hover:border-[#B9C8D9] hover:bg-[#F3F5F8]"
                                                    >
                                                        View
                                                    </Link>
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>

                                {/* Desktop table */}
                                <div className="hidden overflow-x-auto md:block">
                                    <table className="w-full min-w-[820px] border-collapse text-left">
                                        <thead>
                                            <tr className="border-b border-[#EDF1F5] bg-[#F7F9FB]">
                                                <th scope="col" className="px-5 py-2.5 text-[11.5px] font-semibold text-[#5E6E82]">Applicant Name</th>
                                                <th scope="col" className="px-5 py-2.5 text-[11.5px] font-semibold text-[#5E6E82]">Application Number</th>
                                                <th scope="col" className="px-5 py-2.5 text-[11.5px] font-semibold text-[#5E6E82]">Date Submitted</th>
                                                <th scope="col" className="px-5 py-2.5 text-[11.5px] font-semibold text-[#5E6E82]">Application Type</th>
                                                <th scope="col" className="px-5 py-2.5 text-[11.5px] font-semibold text-[#5E6E82]">Application Status</th>
                                                <th scope="col" className="px-5 py-2.5 text-right text-[11.5px] font-semibold text-[#5E6E82]">Action</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {recentApplications.map((app) => {
                                                const applicant = applicants[app.user_id];
                                                return (
                                                    <tr key={app.id} className="border-b border-[#EDF1F5] transition-colors last:border-0 hover:bg-[#F7F9FB]">
                                                        <td className="px-5 py-3">
                                                            <p className="text-[13px] font-semibold text-[#10294F]">{studentName(app, applicants)}</p>
                                                            <p className="mt-0.5 text-[11.5px] text-[#718096]">
                                                                {applicant?.barangay ? `Brgy. ${applicant.barangay}` : 'Barangay not provided'}
                                                            </p>
                                                        </td>
                                                        <td className="px-5 py-3">
                                                            <span className="font-mono text-[12px] text-[#52637A]">{app.reference_no ?? '—'}</span>
                                                        </td>
                                                        <td className="px-5 py-3 text-[12.5px] text-[#52637A]">
                                                            {app.submitted_at
                                                                ? formatDate(app.submitted_at, { month: 'short', day: 'numeric', year: 'numeric' })
                                                                : '—'}
                                                        </td>
                                                        <td className="px-5 py-3 text-[12.5px] text-[#52637A]">
                                                            {app.application_type === 'renewal' ? 'Renewal' : 'New Application'}
                                                        </td>
                                                        <td className="px-5 py-3">
                                                            <StatusBadge status={app.status} />
                                                        </td>
                                                        <td className="px-5 py-3 text-right">
                                                            <Link
                                                                to={`/staff/applications/${app.id}`}
                                                                className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-[#DDE3EC] bg-white px-3 text-[12px] font-semibold text-[#10294F] transition-colors hover:border-[#B9C8D9] hover:bg-[#F3F5F8]"
                                                            >
                                                                View
                                                                <Icon path={ICONS.chevronRight} className="h-3 w-3" strokeWidth={2.2} />
                                                            </Link>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        )}
                    </section>

                    {/* Service activities */}
                    <section className={CARD} aria-labelledby="staff-fallback-activities-heading">
                        <div className="border-b border-[#EDF1F5] px-4 py-3 sm:px-5 sm:py-3.5">
                            <h2 id="staff-fallback-activities-heading" className="text-[15px] font-bold text-[#263445] sm:text-[14px]">Upcoming Service Activities</h2>
                            <p className="mt-0.5 hidden text-[12px] text-[#718096] sm:block">Scheduled activities for student service obligation.</p>
                        </div>
                            {activities.length === 0 ? (
                                <EmptyPanel
                                    icon={ICONS.calendar}
                                    title="No planned activities"
                                    message="Scheduled service activities will appear here once they are added."
                                />
                            ) : (
                                <ul className="divide-y divide-[#EDF1F5]">
                                    {activities.map((activity) => {
                                        const statusLabel = activity.status
                                            ? activity.status.charAt(0).toUpperCase() + activity.status.slice(1)
                                            : 'Planned';
                                        const badgeCls = activity.status === 'ongoing' ? 'bg-[#EAF1F9] text-[#315B91]' : 'bg-[#EEF2F6] text-[#4A5A6E]';
                                        const meta = [
                                            activity.activity_date
                                                ? formatDate(activity.activity_date, { month: 'short', day: 'numeric', year: 'numeric' })
                                                : 'No date set',
                                            activity.location,
                                            activity.obligation_type ? activity.obligation_type.replace(/_/g, ' ') : null,
                                        ].filter(Boolean);
                                        return (
                                            <li key={activity.id} className="flex items-start justify-between gap-3 px-4 py-3 sm:px-5">
                                                <div className="flex min-w-0 items-start gap-3">
                                                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#F3F5F8] text-[#315B91]">
                                                        <Icon path={ICONS.calendar} className="h-4 w-4" />
                                                    </span>
                                                    <div className="min-w-0">
                                                        <p className="text-[13px] font-semibold leading-snug text-[#263445]">{activity.title}</p>
                                                        <p className="mt-0.5 text-[11.5px] leading-relaxed text-[#718096]">{meta.join(' · ')}</p>
                                                    </div>
                                                </div>
                                                <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold ${badgeCls}`}>
                                                    <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" aria-hidden="true" />
                                                    {statusLabel}
                                                </span>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                    </section>
                </div>
            </div>
        </StaffLayout>
    );
}
