import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import {
    fetchDocumentRequests,
    fetchDocuments,
    fetchLatestApplication,
    fetchVerifications,
} from '@/lib/data';
import { documentLabel } from '@/constants/scholarship';
import { APPLICATION_STATUS, ELIGIBILITY_STATUS, formatDate, formatDateTime, humanize } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { EmptyState, ProgressBar, SectionCard, StatusChip } from '@/components/ui';
import PageSkeleton from '@/components/PageSkeleton';
import { FormError } from '@/components/Form';

const DECISION_STYLE = {
    verified: { label: 'Verified', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    for_correction: { label: 'For correction', cls: 'bg-orange-50 text-orange-700 ring-orange-200' },
    rejected: { label: 'Rejected', cls: 'bg-red-50 text-red-700 ring-red-200' },
    investigation: { label: 'Under investigation', cls: 'bg-purple-50 text-purple-700 ring-purple-200' },
};

function TimelineItem({ title, detail, date, tone = 'done', last = false }) {
    const toneClass = {
        done: 'bg-[#0E254B] text-white',
        current: 'bg-amber-400 text-white ring-4 ring-amber-100',
        pending: 'bg-slate-100 text-slate-400',
        danger: 'bg-red-500 text-white',
    }[tone];

    return (
        <li className="relative flex gap-3.5 pb-6 last:pb-0">
            {!last && <span className="absolute left-[13px] top-7 h-[calc(100%-1.75rem)] w-px bg-slate-200" aria-hidden="true" />}
            <span className={`relative z-10 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${toneClass}`}>
                {tone === 'done' ? <Icon path={ICONS.check} className="h-3.5 w-3.5" strokeWidth={3} /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
            </span>
            <div className="min-w-0 pt-0.5">
                <p className={`text-[13px] font-bold leading-snug ${tone === 'pending' ? 'text-slate-400' : 'text-slate-800'}`}>{title}</p>
                {detail && <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500">{detail}</p>}
                {date && <p className="mt-1 text-[11px] font-medium text-slate-400">{date}</p>}
            </div>
        </li>
    );
}

export default function Tracking() {
    const { user } = useAuth();
    const [loading, setLoading] = useState(true);
    const [application, setApplication] = useState(null);
    const [documents, setDocuments] = useState([]);
    const [verifications, setVerifications] = useState([]);
    const [requests, setRequests] = useState([]);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        (async () => {
            if (!user) return;
            try {
                const app = await fetchLatestApplication(user.id);
                if (!active) return;
                setApplication(app);
                if (app) {
                    const docs = await fetchDocuments(app.id);
                    const [history, openRequests] = await Promise.all([
                        fetchVerifications(docs.map((doc) => doc.id)),
                        fetchDocumentRequests(app.id),
                    ]);
                    if (!active) return;
                    setDocuments(docs);
                    setVerifications(history);
                    setRequests(openRequests);
                }
            } catch (loadError) {
                if (active) setError(loadError.message);
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, [user]);

    const isRenewal = application?.application_type === 'renewal';
    const verificationMap = useMemo(() => {
        const names = Object.fromEntries(documents.map((doc) => [doc.id, doc.document_type]));
        return [...verifications]
            .sort((a, b) => new Date(b.verification_date) - new Date(a.verification_date))
            .map((row) => ({ ...row, document_type: names[row.document_id] }));
    }, [verifications, documents]);

    const openRequests = requests.filter((request) => request.status === 'requested');
    const status = APPLICATION_STATUS[application?.status] ?? APPLICATION_STATUS.draft;
    const eligibility = ELIGIBILITY_STATUS[application?.eligibility] ?? ELIGIBILITY_STATUS.pending;
    const verifiedCount = documents.filter((doc) => doc.document_status === 'verified').length;
    const documentsTotal = isRenewal ? 5 : 5;

    const milestones = useMemo(() => {
        if (!application) return [];
        const items = [
            {
                title: 'Application started',
                detail: isRenewal ? 'Semester renewal application created.' : 'New scholarship application created.',
                date: formatDateTime(application.created_at),
                tone: 'done',
            },
            {
                title: 'Application submitted',
                detail: application.submitted_at ? 'Your application was submitted for review.' : 'Capture your requirements and submit to send it to the NEAP Office.',
                date: application.submitted_at ? formatDateTime(application.submitted_at) : null,
                tone: application.submitted_at ? 'done' : 'current',
            },
            {
                title: 'Evaluation by NEAP Staff',
                detail: application.evaluated_at ? 'Staff reviewed your application and documents.' : 'Waiting for staff evaluation.',
                date: application.evaluated_at ? formatDateTime(application.evaluated_at) : null,
                tone: application.evaluated_at ? 'done' : application.submitted_at ? 'current' : 'pending',
            },
            {
                title: 'Forwarded for approval',
                detail: application.forwarded_to_head ? 'Recommended for approval and forwarded to the Program Head.' : 'Not yet forwarded for approval.',
                date: application.forwarded_at ? formatDateTime(application.forwarded_at) : null,
                tone: application.forwarded_at ? 'done' : application.evaluated_at ? 'current' : 'pending',
            },
            {
                title: application.status === 'rejected' ? 'Application rejected' : 'Final decision',
                detail:
                    application.status === 'rejected'
                        ? application.remarks || application.evaluation_remarks || 'Please contact the NEAP Office for details.'
                        : application.status === 'approved'
                          ? 'Your application has been approved.'
                          : 'The final decision will appear here once released.',
                date: application.reviewed_at ? formatDateTime(application.reviewed_at) : null,
                tone: application.status === 'rejected' ? 'danger' : application.status === 'approved' ? 'done' : 'pending',
            },
        ];
        return items;
    }, [application, isRenewal]);

    if (loading) {
        return (
            <StudentLayout title="Track Application" subtitle="Follow your application from submission to release.">
                <PageSkeleton rows={3} />
            </StudentLayout>
        );
    }

    return (
        <StudentLayout title="Track Application" subtitle="Follow your application from submission to release.">
            <div className="w-full space-y-5">
                <FormError>{error}</FormError>

                {!application ? (
                    <EmptyState
                        title="No application yet"
                        message="Start your scholarship application to see its progress here."
                        icon={<Icon path={ICONS.clipboard} className="h-5 w-5" />}
                    />
                ) : (
                    <>
                        <section className="page-hero relative overflow-hidden rounded-2xl bg-[#0E254B] px-5 py-5 text-white shadow-sm sm:px-6">
                            <div className="pointer-events-none absolute -right-14 -top-16 h-44 w-44 rounded-full bg-white/5" />
                            <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                <div className="min-w-0">
                                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/40">Reference No.</p>
                                    <p className="mt-1 break-all font-mono text-lg font-extrabold tracking-wide">{application.reference_no ?? '—'}</p>
                                    <p className="mt-1 text-[12px] text-white/60">
                                        {isRenewal ? 'Semester renewal' : 'New scholarship application'} · {application.school_year ?? '—'}
                                    </p>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    <StatusChip label={status.label} cls="bg-white/15 text-white ring-white/20" />
                                    <StatusChip label={eligibility.label} cls="bg-white/10 text-white/80 ring-white/15" />
                                </div>
                            </div>
                        </section>

                        <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
                            <SectionCard title="Application timeline" subtitle="Milestones recorded by the NEAP Office.">
                                <ol className="mt-1">
                                    {milestones.map((item, index) => (
                                        <TimelineItem
                                            key={item.title}
                                            {...item}
                                            last={index === milestones.length - 1}
                                        />
                                    ))}
                                </ol>
                                {application.remarks && (
                                    <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[12px] leading-relaxed text-slate-600">
                                        <span className="font-bold text-slate-700">Office remarks:</span> {application.remarks}
                                    </p>
                                )}
                            </SectionCard>

                            <div className="space-y-4">
                                <SectionCard title="Document verification" subtitle={`${verifiedCount} of ${documentsTotal} requirements verified.`}>
                                    <ProgressBar value={verifiedCount} max={documentsTotal} className="mb-4" />
                                    {verificationMap.length === 0 ? (
                                        <p className="rounded-xl bg-slate-50 px-3.5 py-3 text-[12px] leading-relaxed text-slate-500">
                                            No staff verification decisions yet. Capture your requirements with the camera to begin.
                                        </p>
                                    ) : (
                                        <ul className="space-y-2">
                                            {verificationMap.map((row) => {
                                                const decision = DECISION_STYLE[row.verification_status];
                                                return (
                                                    <li key={row.id} className="rounded-xl border border-slate-200 px-3.5 py-3">
                                                        <div className="flex items-start justify-between gap-2">
                                                            <p className="min-w-0 text-[12.5px] font-bold leading-snug text-slate-800">
                                                                {documentLabel(row.document_type, isRenewal)}
                                                            </p>
                                                            <StatusChip label={decision?.label ?? humanize(row.verification_status)} cls={decision?.cls} />
                                                        </div>
                                                        {row.verification_remarks && (
                                                            <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">{row.verification_remarks}</p>
                                                        )}
                                                        <p className="mt-1 text-[10.5px] text-slate-400">{formatDateTime(row.verification_date)}</p>
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    )}
                                </SectionCard>

                                <SectionCard title="Open staff requests" subtitle="Documents the NEAP Office needs from you.">
                                    {openRequests.length === 0 ? (
                                        <p className="text-[12px] text-slate-400">No open requests. You're all set for now.</p>
                                    ) : (
                                        <ul className="space-y-2">
                                            {openRequests.map((request) => (
                                                <li key={request.id} className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3">
                                                    <p className="text-[12.5px] font-bold text-amber-900">{documentLabel(request.document_type, isRenewal)}</p>
                                                    <p className="mt-0.5 text-[12px] leading-relaxed text-amber-800">{request.message || 'Please submit this requirement.'}</p>
                                                    <p className="mt-1 text-[10.5px] text-amber-700/70">Requested {formatDate(request.created_at)}</p>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                    <Link to="/student/requirements" className="mt-3 inline-flex items-center gap-1 text-[12px] font-bold text-[#2C6BA8] hover:underline">
                                        Go to my requirements
                                        <Icon path={ICONS.chevronRight} className="h-3.5 w-3.5" />
                                    </Link>
                                </SectionCard>
                            </div>
                        </div>

                        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                            <Link to="/student/application/print" className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2.5 text-[13px] font-semibold text-slate-600 hover:bg-slate-50">
                                <Icon path={ICONS.print} className="h-4 w-4" />
                                Print application form
                            </Link>
                            <Link to="/student/requirements" className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0E254B] px-4 py-2.5 text-[13px] font-bold text-white hover:bg-[#143D73]">
                                <Icon path={ICONS.camera} className="h-4 w-4" />
                                Capture requirements
                            </Link>
                        </div>
                    </>
                )}
            </div>
        </StudentLayout>
    );
}
