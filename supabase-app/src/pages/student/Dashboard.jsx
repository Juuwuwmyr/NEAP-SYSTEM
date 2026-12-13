import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import {
    fetchAnnouncements,
    fetchDocuments,
    fetchFullApplication,
    fetchLatestApplication,
    fetchMyParticipations,
    fetchMyReleases,
    fetchSettings,
} from '@/lib/data';
import { APPLICATION_STATUS, DOCUMENT_STATUS, formatDate, formatMoney } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { ProgressBar, SectionCard, StatusChip } from '@/components/ui';
import PageSkeleton from '@/components/PageSkeleton';

function StatCard({ label, value, hint, icon }) {
    return (
        <div className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">{label}</p>
                    <p className="mt-1 text-xl font-extrabold leading-tight text-[#0E254B]">{value}</p>
                    {hint && <p className="mt-0.5 text-[11px] leading-snug text-slate-400">{hint}</p>}
                </div>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0E254B]/5 text-[#0E254B]">{icon}</span>
            </div>
        </div>
    );
}

export default function Dashboard() {
    const { user, profile, fullName } = useAuth();
    const [loading, setLoading] = useState(true);
    const [application, setApplication] = useState(null);
    const [details, setDetails] = useState({});
    const [documents, setDocuments] = useState([]);
    const [announcements, setAnnouncements] = useState([]);
    const [releases, setReleases] = useState([]);
    const [participations, setParticipations] = useState([]);
    const [settings, setSettings] = useState({});

    useEffect(() => {
        let active = true;
        (async () => {
            if (!user) return;
            try {
                const [app, full, news, money, service, config] = await Promise.all([
                    fetchLatestApplication(user.id),
                    fetchFullApplication(user.id),
                    fetchAnnouncements(3),
                    fetchMyReleases(user.id),
                    fetchMyParticipations(user.id),
                    fetchSettings(),
                ]);
                if (!active) return;
                setApplication(app);
                setDetails(full);
                setAnnouncements(news);
                setReleases(money);
                setParticipations(service);
                setSettings(config);
                if (app) {
                    const docs = await fetchDocuments(app.id);
                    if (active) setDocuments(docs);
                }
            } catch {
                // Individual sections fail silently; the dashboard still renders.
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, [user]);

    const stats = useMemo(() => {
        const verified = documents.filter((doc) => doc.document_status === 'verified').length;
        const submitted = documents.length;
        const total = application?.application_type === 'renewal' ? 5 : 5;
        const released = releases.filter((row) => row.status === 'released').reduce((sum, row) => sum + Number(row.amount ?? 0), 0);
        const completedService = participations.filter((row) => row.status === 'completed').length;
        return { verified, submitted, total, released, completedService };
    }, [documents, releases, participations, application]);

    const status = APPLICATION_STATUS[application?.status] ?? APPLICATION_STATUS.draft;
    const firstIncomplete = !details.applicant || !details.education || !details.family || !details.guardian;

    if (loading) {
        return (
            <StudentLayout title="Dashboard" subtitle="Your scholarship at a glance.">
                <PageSkeleton />
            </StudentLayout>
        );
    }

    const isRenewal = application?.application_type === 'renewal';

    return (
        <StudentLayout title="Dashboard" subtitle="Your scholarship at a glance.">
            <div className="space-y-5">
                <section className="page-hero relative overflow-hidden rounded-2xl bg-[#0E254B] px-5 py-5 text-white shadow-sm sm:px-6 sm:py-6">
                    <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-white/5" />
                    <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/40">Welcome back</p>
                            <h2 className="mt-1 truncate text-xl font-extrabold leading-tight sm:text-2xl">{fullName || 'Student'}</h2>
                            <p className="mt-1 text-[12px] text-white/60">
                                {profile?.student_id_no ? `Student ID / LRN: ${profile.student_id_no}` : 'NEAP Scholar Portal'}
                            </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                            {application?.reference_no && (
                                <span className="rounded-lg bg-white/10 px-3 py-1.5 font-mono text-[11px] font-bold tracking-tight text-white/80 ring-1 ring-white/15">
                                    {application.reference_no}
                                </span>
                            )}
                            <span className={`rounded-full px-3 py-1.5 text-[11px] font-bold ${application ? 'bg-white/15 text-white' : 'bg-amber-400/20 text-amber-200'}`}>
                                {application ? status.label : 'No application yet'}
                            </span>
                        </div>
                    </div>
                </section>

                <div className="stat-strip grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <StatCard label="Documents verified" value={`${stats.verified}/${stats.total}`} hint={`${stats.submitted} submitted`} icon={<Icon path={ICONS.shield} className="h-4 w-4" />} />
                    <StatCard label="Application status" value={application ? status.label : 'Not started'} hint={isRenewal ? 'Semester renewal' : 'New application'} icon={<Icon path={ICONS.clipboard} className="h-4 w-4" />} />
                    <StatCard label="Benefits released" value={formatMoney(stats.released)} hint={`${releases.length} release record${releases.length === 1 ? '' : 's'}`} icon={<Icon path={ICONS.money} className="h-4 w-4" />} />
                    <StatCard label="Service activities" value={`${stats.completedService}/${participations.length}`} hint="Completed obligations" icon={<Icon path={ICONS.heart} className="h-4 w-4" />} />
                </div>

                {(!application || ['draft', 'incomplete', 'rejected'].includes(application.status)) && (
                    <div className="rounded-2xl border border-[#0E254B]/15 bg-white p-5 shadow-sm">
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                                <h3 className="text-sm font-extrabold text-[#0E254B]">
                                    {application ? 'Continue your application' : 'Start your scholarship application'}
                                </h3>
                                <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-slate-500">
                                    {firstIncomplete
                                        ? 'Complete your personal, educational, family and essay information, then capture your requirements.'
                                        : 'Your information is saved. Capture your requirements and submit your application for review.'}
                                </p>
                            </div>
                            <div className="flex shrink-0 flex-wrap gap-2">
                                <Link to="/apply" className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E254B] px-4 py-2.5 text-[13px] font-bold text-white hover:bg-[#143D73]">
                                    {application ? 'Continue application' : 'Apply now'}
                                    <Icon path={ICONS.chevronRight} className="h-4 w-4" />
                                </Link>
                                {application && (
                                    <Link to="/student/requirements" className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2.5 text-[13px] font-semibold text-slate-600 hover:bg-slate-50">
                                        My requirements
                                    </Link>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
                    <SectionCard
                        title="Document progress"
                        subtitle="Camera-captured requirements and their verification status."
                        action={<Link to="/student/requirements" className="text-[12px] font-bold text-[#2C6BA8] hover:underline">View all</Link>}
                    >
                        <div className="mb-4">
                            <div className="flex items-center justify-between text-[11px] text-slate-400">
                                <span>{stats.verified} verified · {stats.submitted} submitted</span>
                                <span>{Math.round((stats.submitted / stats.total) * 100)}%</span>
                            </div>
                            <ProgressBar value={stats.submitted} max={stats.total} className="mt-1.5" />
                        </div>

                        {documents.length === 0 ? (
                            <p className="rounded-xl bg-slate-50 px-3.5 py-3 text-[12px] leading-relaxed text-slate-500">
                                No documents captured yet. Open My Requirements to capture your first document with the camera.
                            </p>
                        ) : (
                            <div className="space-y-2">
                                {documents.slice(0, 5).map((doc) => {
                                    const chip = DOCUMENT_STATUS[doc.document_status] ?? DOCUMENT_STATUS.submitted;
                                    return (
                                        <div key={doc.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2.5">
                                            <p className="min-w-0 truncate text-[12.5px] font-semibold text-slate-700">{doc.document_type.replace(/_/g, ' ')}</p>
                                            <StatusChip label={chip.label} cls={chip.cls} />
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </SectionCard>

                    <SectionCard title="Announcements" subtitle="Latest from the NEAP Office.">
                        {announcements.length === 0 ? (
                            <p className="text-[12px] text-slate-400">No announcements yet.</p>
                        ) : (
                            <div className="space-y-3">
                                {announcements.map((item) => (
                                    <div key={item.id} className="rounded-xl border border-slate-200 p-3">
                                        <p className="text-[12.5px] font-bold leading-snug text-slate-800">{item.title}</p>
                                        <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-slate-500">{item.body}</p>
                                        <p className="mt-1.5 text-[10px] text-slate-400">{formatDate(item.published_at)}</p>
                                    </div>
                                ))}
                                <Link to="/student/notifications" className="inline-flex items-center gap-1 text-[12px] font-bold text-[#2C6BA8] hover:underline">
                                    All announcements & updates
                                    <Icon path={ICONS.chevronRight} className="h-3.5 w-3.5" />
                                </Link>
                            </div>
                        )}
                    </SectionCard>
                </div>

                <SectionCard title="Quick actions" subtitle="Everything you need during the application period.">
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                        {[
                            { to: '/student/requirements', label: 'Capture requirements', icon: ICONS.camera },
                            { to: '/student/tracking', label: 'Track application', icon: ICONS.list },
                            { to: '/student/benefits', label: 'Scholarship benefits', icon: ICONS.gift },
                            { to: isRenewal || application?.status === 'approved' ? '/student/renewal' : '/student/obligations', label: isRenewal || application?.status === 'approved' ? 'Renew for the semester' : 'Service obligations', icon: isRenewal || application?.status === 'approved' ? ICONS.refresh : ICONS.heart },
                        ].map((action) => (
                            <Link key={action.to} to={action.to} className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3.5 py-3 text-[12.5px] font-semibold text-slate-600 transition-colors hover:border-[#0E254B]/30 hover:bg-slate-50">
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0E254B]/5 text-[#0E254B]">
                                    <Icon path={action.icon} className="h-4 w-4" />
                                </span>
                                {action.label}
                            </Link>
                        ))}
                    </div>
                </SectionCard>

                {settings.application_deadline && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-[12px] leading-relaxed text-amber-800">
                        <strong className="font-bold">Deadline reminder:</strong> Applications and complete requirements are due on{' '}
                        {formatDate(settings.application_deadline)}. Office hours: {settings.office_hours ?? 'Mon–Fri, 8:00 AM – 5:00 PM'}.
                    </div>
                )}
            </div>
        </StudentLayout>
    );
}
