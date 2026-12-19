import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import StaffLayout from '@/layouts/StaffLayout';
import { useAuth } from '@/context/AuthContext';
import {
    fetchApplicantsByUser,
    fetchAllReleasesWithStudent,
    fetchDocumentRows,
    fetchOpenDocumentRequests,
    fetchSettings,
    fetchStaffApplications,
    fetchUpcomingActivities,
} from '@/lib/data';
import { formatDate } from '@/lib/format';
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

const RELEASE_META = {
    scheduled: { label: 'Scheduled', badge: 'bg-[#EEF2F6] text-[#4A5A6E]' },
    released: { label: 'Released', badge: 'bg-[#EAF1F9] text-[#315B91]' },
    claimed: { label: 'Claimed', badge: 'bg-[#E9F4EE] text-[#276749]' },
    cancelled: { label: 'Cancelled', badge: 'bg-[#FAECEC] text-[#A83232]' },
};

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

export default function StaffDashboard() {
    const { fullName } = useAuth();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [applications, setApplications] = useState([]);
    const [applicants, setApplicants] = useState({});
    const [documents, setDocuments] = useState([]);
    const [requests, setRequests] = useState([]);
    const [activities, setActivities] = useState([]);
    const [releases, setReleases] = useState([]);
    const [settings, setSettings] = useState({});

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const [apps, docs, openRequests, serviceActivities, recentReleases, config] = await Promise.all([
                    fetchStaffApplications(),
                    fetchDocumentRows(),
                    fetchOpenDocumentRequests(),
                    fetchUpcomingActivities(4),
                    fetchAllReleasesWithStudent(4),
                    fetchSettings(),
                ]);
                if (!active) return;
                // Archived applications and their documents stay out of the stats.
                const activeApps = apps.filter((app) => !app.is_archived);
                const activeAppIds = new Set(activeApps.map((app) => app.id));
                const userIds = [...new Set(activeApps.map((app) => app.user_id))];
                const people = await fetchApplicantsByUser(userIds);
                if (!active) return;
                setApplications(activeApps);
                setApplicants(people);
                setDocuments(docs.filter((doc) => activeAppIds.has(doc.application_id)));
                setRequests(openRequests.filter((row) => activeAppIds.has(row.application_id)));
                setActivities(serviceActivities);
                setReleases(recentReleases);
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
            <StaffLayout title="Staff Dashboard" subtitle="Application processing, requirements, beneficiaries and releases at a glance.">
                <PageSkeleton rows={4} />
            </StaffLayout>
        );
    }

    const total = applications.length;
    const c = counts;
    const recentApplications = applications.slice(0, 6);
    const releasedTotal = releases
        .filter((row) => ['released', 'claimed'].includes(row.status))
        .reduce((sum, row) => sum + Number(row.amount ?? 0), 0);
    const beneficiaries = c.approved ?? 0;
    const renewalsPending = applications.filter((app) => app.application_type === 'renewal' && ['submitted', 'under_review'].includes(app.status)).length;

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
    const releasedText = `₱${releasedTotal.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;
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
            value: beneficiaries,
            icon: ICONS.users,
            iconCls: 'text-[#2F7D4F]',
            hint: `${renewalsPending} renewal${renewalsPending === 1 ? '' : 's'} awaiting action`,
            to: '/staff/applications',
        },
        {
            key: 'released',
            label: 'Assistance Released',
            value: releasedText,
            icon: ICONS.money,
            iconCls: 'text-[#10294F]',
            hint: `${releases.length} recent release record${releases.length === 1 ? '' : 's'}`,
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
            subtitle="Application processing, requirements, beneficiaries and releases at a glance."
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
                                Application processing, requirements, beneficiaries and releases at a glance.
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

                            {/* Phones show the four actionable figures; beneficiaries and released totals
                                repeat in Management Overview directly below. Desktop shows all six. */}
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
                                    <dd className="mt-1 text-[16px] font-bold leading-none tabular-nums sm:mt-1.5 sm:text-[18px]">{beneficiaries}</dd>
                                </div>
                                <div className="hidden rounded-lg bg-white/[0.07] px-3 py-2.5 sm:block sm:px-3.5 sm:py-3">
                                    <dt className="text-[10.5px] font-medium leading-tight text-white/65 sm:text-[11px] sm:leading-snug">Total assistance released</dt>
                                    <dd className="mt-1 text-[14px] font-bold leading-tight tabular-nums sm:mt-1.5 sm:text-[16px]">{releasedText}</dd>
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

                        <div className="hidden gap-4 sm:grid sm:grid-cols-2 xl:grid-cols-4">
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

                    {/* Activities + releases */}
                    <section className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-2">
                        <div className={CARD}>
                            <div className="border-b border-[#EDF1F5] px-4 py-3 sm:px-5 sm:py-3.5">
                                <h2 className="text-[15px] font-bold text-[#263445] sm:text-[14px]">Upcoming Service Activities</h2>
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
                        </div>

                        <div className={CARD}>
                            <div className="border-b border-[#EDF1F5] px-4 py-3 sm:px-5 sm:py-3.5">
                                <h2 className="text-[15px] font-bold text-[#263445] sm:text-[14px]">Recent Releases</h2>
                                <p className="mt-0.5 hidden text-[12px] text-[#718096] sm:block">Latest scholarship assistance releases recorded.</p>
                            </div>
                            {releases.length === 0 ? (
                                <EmptyPanel
                                    icon={ICONS.money}
                                    title="No releases recorded"
                                    message="Scholarship releases will appear here once they are scheduled."
                                />
                            ) : (
                                <ul className="divide-y divide-[#EDF1F5]">
                                    {releases.map((release) => {
                                        const status = RELEASE_META[release.status] ?? { label: release.status ?? '—', badge: 'bg-[#EEF2F6] text-[#4A5A6E]' };
                                        return (
                                            <li key={release.id} className="flex items-start justify-between gap-3 px-4 py-3 sm:px-5">
                                                <div className="flex min-w-0 items-start gap-3">
                                                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#F3F5F8] text-[#10294F]">
                                                        <Icon path={ICONS.money} className="h-4 w-4" />
                                                    </span>
                                                    <div className="min-w-0">
                                                        <p className="text-[13px] font-semibold leading-snug text-[#263445]">
                                                            {release.student?.full_name ?? '—'}
                                                        </p>
                                                        <p className="mt-0.5 text-[11.5px] text-[#718096]">
                                                            {release.school_year ?? '—'} · {release.semester ?? '—'}
                                                        </p>
                                                    </div>
                                                </div>
                                                <div className="shrink-0 text-right">
                                                    <p className="text-[12.5px] font-bold tabular-nums text-[#10294F]">
                                                        ₱{Number(release.amount ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                    </p>
                                                    <span className={`mt-1 inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold ${status.badge}`}>
                                                        <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" aria-hidden="true" />
                                                        {status.label}
                                                    </span>
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </div>
                    </section>
                </div>
            </div>
        </StaffLayout>
    );
}
