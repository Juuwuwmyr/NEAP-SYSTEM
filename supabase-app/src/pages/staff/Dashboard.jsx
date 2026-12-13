import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import StaffLayout from '@/layouts/StaffLayout';
import { useAuth } from '@/context/AuthContext';
import {
    fetchApplicantsByUser,
    fetchDocumentRows,
    fetchRecentActivity,
    fetchStaffApplications,
} from '@/lib/data';
import { APPLICATION_STATUS, formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { documentLabel } from '@/constants/scholarship';
import { Icon, ICONS } from '@/components/icons';
import { RecordCard } from '@/components/RecordCard';
import { SectionCard, StatusChip } from '@/components/ui';
import PageSkeleton from '@/components/PageSkeleton';
import { FormError } from '@/components/Form';

function studentName(application, applicants) {
    const applicant = applicants[application.user_id];
    if (applicant) return `${applicant.last_name}, ${applicant.given_name}`;
    return application.student?.full_name ?? '—';
}

export default function StaffDashboard() {
    const { profile } = useAuth();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [applications, setApplications] = useState([]);
    const [applicants, setApplicants] = useState({});
    const [documents, setDocuments] = useState([]);
    const [activity, setActivity] = useState([]);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const [apps, docs, logs] = await Promise.all([
                    fetchStaffApplications(),
                    fetchDocumentRows(),
                    fetchRecentActivity(8),
                ]);
                if (!active) return;
                const userIds = [...new Set(apps.map((app) => app.user_id))];
                const people = await fetchApplicantsByUser(userIds);
                if (!active) return;
                setApplications(apps);
                setApplicants(people);
                setDocuments(docs);
                setActivity(logs);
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

    const pending = documents.filter((doc) => ['submitted', 'under_verification'].includes(doc.document_status));
    const verified = documents.filter((doc) => doc.document_status === 'verified');
    const recent = applications.slice(0, 6);
    const total = applications.length;

    if (loading) {
        return (
            <StaffLayout title="Staff Dashboard" subtitle="Application processing and requirements at a glance.">
                <PageSkeleton rows={4} />
            </StaffLayout>
        );
    }

    return (
        <StaffLayout title="Staff Dashboard" subtitle="Application processing, requirements and beneficiaries at a glance.">
            <div className="w-full space-y-5">
                <FormError>{error}</FormError>

                <section className="page-hero relative overflow-hidden rounded-2xl bg-[#0E254B] px-5 py-5 text-white shadow-sm sm:px-6">
                    <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-white/5" />
                    <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/40">NEAP Staff</p>
                            <h2 className="mt-1 truncate text-xl font-extrabold sm:text-2xl">{profile?.full_name ?? 'Staff'}</h2>
                            <p className="mt-1 text-[12px] text-white/60">Review applications and verify student requirements.</p>
                        </div>
                        <div className="flex shrink-0 flex-wrap gap-2">
                            <Link to="/staff/documents" className="rounded-xl bg-white/10 px-4 py-2 text-[12px] font-bold text-white ring-1 ring-white/15 hover:bg-white/15">
                                {pending.length} to verify
                            </Link>
                            <Link to="/staff/applications" className="rounded-xl bg-white px-4 py-2 text-[12px] font-bold text-[#0E254B] hover:bg-slate-100">
                                All applications
                            </Link>
                        </div>
                    </div>
                </section>

                <div className="stat-strip grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    {[
                        { label: 'Total', value: total, hint: 'All applications' },
                        { label: 'Submitted', value: counts.submitted ?? 0, hint: 'Awaiting acceptance' },
                        { label: 'Under review', value: counts.under_review ?? 0, hint: 'Being evaluated' },
                        { label: 'Approved', value: counts.approved ?? 0, hint: 'Beneficiaries' },
                        { label: 'Incomplete', value: counts.incomplete ?? 0, hint: 'Needs action' },
                        { label: 'Documents to verify', value: pending.length, hint: `${verified.length} verified` },
                    ].map((stat) => (
                        <div key={stat.label} className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 shadow-sm">
                            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">{stat.label}</p>
                            <p className="mt-1 text-xl font-extrabold leading-tight text-[#0E254B]">{stat.value}</p>
                            <p className="mt-0.5 text-[10.5px] text-slate-400">{stat.hint}</p>
                        </div>
                    ))}
                </div>

                {pending.length > 0 && (
                    <SectionCard
                        title="Documents waiting for verification"
                        subtitle="Newest camera submissions first."
                        action={<Link to="/staff/documents" className="text-[12px] font-bold text-[#2C6BA8] hover:underline">Open queue</Link>}
                    >
                        <div className="space-y-2">
                            {pending.slice(0, 5).map((doc) => {
                                const app = applications.find((row) => row.id === doc.application_id);
                                return (
                                    <div key={doc.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3.5 py-2.5">
                                        <div className="min-w-0">
                                            <p className="truncate text-[12.5px] font-bold text-slate-800">{documentLabel(doc.document_type, app?.application_type === 'renewal')}</p>
                                            <p className="text-[11px] text-slate-400">
                                                {app ? `${app.reference_no} · ${studentName(app, applicants)}` : 'Application'} · {formatDateTime(doc.submitted_at)}
                                            </p>
                                        </div>
                                        <Link to={`/staff/applications/${doc.application_id}`} className="shrink-0 rounded-lg border border-[#0E254B]/25 px-3 py-1.5 text-[11px] font-bold text-[#0E254B] hover:bg-[#0E254B]/5">
                                            Review
                                        </Link>
                                    </div>
                                );
                            })}
                        </div>
                    </SectionCard>
                )}

                <SectionCard
                    title="Recent applications"
                    subtitle="Latest submissions across new and renewal applications."
                    action={<Link to="/staff/applications" className="text-[12px] font-bold text-[#2C6BA8] hover:underline">View all</Link>}
                >
                    <div className="space-y-2.5 md:hidden">
                        {recent.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-400">No applications yet.</p>
                        ) : (
                            recent.map((app) => {
                                const status = APPLICATION_STATUS[app.status] ?? APPLICATION_STATUS.draft;
                                const applicant = applicants[app.user_id];
                                return (
                                    <RecordCard
                                        key={app.id}
                                        code={app.reference_no}
                                        codeIcon="document"
                                        status={status.label}
                                        statusClass={status.cls}
                                        title={studentName(app, applicants)}
                                        subtitle={`${app.application_type === 'renewal' ? 'Renewal' : 'New application'}${applicant?.barangay ? ` · Brgy. ${applicant.barangay}` : ''}`}
                                        meta={[
                                            { icon: 'calendar', text: app.submitted_at ? `Submitted ${formatDate(app.submitted_at)}` : 'Not yet submitted' },
                                            app.student?.student_id_no ? { icon: 'id', text: `LRN ${app.student.student_id_no}` } : null,
                                        ]}
                                        actions={(
                                            <Link to={`/staff/applications/${app.id}`} className="inline-flex flex-1 items-center justify-center rounded-lg bg-[#0E254B] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1a3a6b]">
                                                View application
                                            </Link>
                                        )}
                                    />
                                );
                            })
                        )}
                    </div>

                    <div className="hidden overflow-x-auto md:block">
                        <table className="data-table w-full text-sm">
                            <thead>
                                <tr className="border-b border-slate-200 bg-slate-50">
                                    <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">Reference</th>
                                    <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">Student</th>
                                    <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">Type</th>
                                    <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">Status</th>
                                    <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">Submitted</th>
                                    <th className="px-4 py-3" />
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {recent.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-400">No applications yet.</td>
                                    </tr>
                                ) : (
                                    recent.map((app) => {
                                        const status = APPLICATION_STATUS[app.status] ?? APPLICATION_STATUS.draft;
                                        return (
                                            <tr key={app.id} className="hover:bg-slate-50">
                                                <td data-label="Reference" className="px-4 py-3 font-mono text-xs text-slate-700">{app.reference_no}</td>
                                                <td data-label="Student" className="px-4 py-3 font-medium text-slate-800">{studentName(app, applicants)}</td>
                                                <td data-label="Type" className="px-4 py-3 capitalize text-slate-600">{app.application_type}</td>
                                                <td data-label="Status" className="px-4 py-3"><StatusChip label={status.label} cls={status.cls} /></td>
                                                <td data-label="Submitted" className="px-4 py-3 text-slate-500">{app.submitted_at ? formatDate(app.submitted_at) : '—'}</td>
                                                <td data-label="Actions" className="px-4 py-3 text-right">
                                                    <Link to={`/staff/applications/${app.id}`} className="rounded-lg bg-[#0E254B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1a3a6b]">
                                                        View
                                                    </Link>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </SectionCard>

                <SectionCard title="Recent activity" subtitle="Audit trail of actions in the portal.">
                    {activity.length === 0 ? (
                        <p className="text-[12px] text-slate-400">No activity recorded yet.</p>
                    ) : (
                        <ul className="space-y-2.5">
                            {activity.map((entry) => (
                                <li key={entry.id} className="flex items-start gap-2.5 text-[12px] leading-relaxed">
                                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2C6BA8]" />
                                    <div className="min-w-0">
                                        <p className="text-slate-700">{entry.description}</p>
                                        <p className="text-[10.5px] text-slate-400">
                                            {entry.user_name ?? 'System'} · {formatDateTime(entry.created_at)}
                                        </p>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </SectionCard>

                <p className="text-[11px] text-slate-400">
                    Benefits released this period: {formatMoney(0)} · Only approved applications can be renewed.
                </p>
            </div>
        </StaffLayout>
    );
}
