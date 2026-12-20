import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import { fetchLatestApplication, fetchMyParticipations } from '@/lib/data';
import { SERVICE_OBLIGATIONS } from '@/constants/scholarship';
import { formatDate, humanize } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { EmptyState, SectionCard, StatusChip } from '@/components/ui';
import PageSkeleton from '@/components/PageSkeleton';
import Pagination from '@/components/Pagination';
import { FormError } from '@/components/Form';

const PAGE_SIZE = 6;

const OBLIGATION_DETAILS = {
    school_cleanup: {
        label: 'School / Community Clean-up',
        desc: 'Participate in school or community clean-up activities endorsed by your school or barangay.',
        icon: ICONS.dashboard,
    },
    coastal_cleanup: {
        label: 'Coastal Clean-up',
        desc: 'Join coastal clean-up drives in Naujan Lake or shoreline areas as endorsed by NEAP.',
        icon: ICONS.location,
    },
    tree_planting: {
        label: 'Tree Planting Activity',
        desc: 'Participate in tree planting activities in designated areas endorsed by the municipality.',
        icon: ICONS.heart,
    },
};

const PARTICIPATION_STATUS = {
    assigned: { label: 'Assigned', cls: 'bg-blue-50 text-blue-700 ring-blue-200' },
    attended: { label: 'Attended', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
    completed: { label: 'Completed', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    absent: { label: 'Absent', cls: 'bg-red-50 text-red-700 ring-red-200' },
};

const HOW_IT_WORKS = [
    'Select your preferred obligation during the application.',
    'Complete it in coordination with your school, barangay, or the NEAP Office.',
    'Obtain a certificate of completion endorsed by the authority.',
    'Submit it to the NEAP Office before your renewal.',
];

export default function Obligations() {
    const { user } = useAuth();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [application, setApplication] = useState(null);
    const [participations, setParticipations] = useState([]);
    const [page, setPage] = useState(1);

    useEffect(() => {
        let active = true;
        (async () => {
            if (!user) return;
            try {
                const [app, service] = await Promise.all([
                    fetchLatestApplication(user.id),
                    fetchMyParticipations(user.id),
                ]);
                if (!active) return;
                setApplication(app);
                setParticipations(service);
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

    const selected = application?.service_obligation_choice ?? null;
    const stats = useMemo(() => {
        const completed = participations.filter((row) => row.status === 'completed').length;
        const upcoming = participations.filter((row) => ['assigned', 'attended'].includes(row.status)).length;
        return { completed, upcoming };
    }, [participations]);

    const totalPages = Math.max(1, Math.ceil(participations.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const pagedParticipations = participations.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    if (loading) {
        return (
            <StudentLayout title="Service Obligations" subtitle="Every NEAP scholar renders one service obligation per semester.">
                <PageSkeleton rows={3} />
            </StudentLayout>
        );
    }

    return (
        <StudentLayout
            title="Service Obligations"
            subtitle="Every NEAP scholar renders one service obligation per semester before benefits are renewed."
        >
            <div className="w-full space-y-5">
                <FormError>{error}</FormError>

                <section className="page-hero relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1F3F] via-[#0E254B] to-[#143D73] px-5 py-6 text-white shadow-sm sm:px-7">
                    <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-white/[0.06]" />
                    <div className="relative flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                        <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/50">Your obligation</p>
                            <p className="mt-1.5 text-xl font-extrabold sm:text-2xl">
                                {OBLIGATION_DETAILS[selected]?.label ?? 'Not yet selected'}
                            </p>
                            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-white/70">
                                One service obligation per semester is required before renewal of your NEAP benefits.
                            </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap gap-2">
                            <span className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold ${selected ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-300/30' : 'bg-white/10 text-white/80 ring-1 ring-white/20'}`}>
                                <span className={`h-2 w-2 rounded-full ${selected ? 'bg-amber-300' : 'bg-white/50'}`} />
                                {selected ? 'Selected' : 'Awaiting selection'}
                            </span>
                            {participations.length > 0 && (
                                <span className="inline-flex items-center gap-2 rounded-full bg-emerald-400/15 px-4 py-2 text-xs font-bold text-emerald-200 ring-1 ring-emerald-300/25">
                                    {stats.completed} completed
                                </span>
                            )}
                        </div>
                    </div>
                </section>

                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
                    <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">From the Affidavit of Undertaking</p>
                    <p className="text-sm italic leading-relaxed text-slate-600">
                        “That I must render ‘service obligation’ endorsed by Schools, Barangays and NEAP to the Municipality
                        of Naujan prior to renewal of my benefits from NEAP.”
                    </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-3">
                    {SERVICE_OBLIGATIONS.map((option) => {
                        const details = OBLIGATION_DETAILS[option.key];
                        const isSelected = selected === option.key;
                        return (
                            <div
                                key={option.key}
                                className={`rounded-2xl border bg-white p-5 shadow-sm ${isSelected ? 'border-[#0E254B]/35 ring-1 ring-[#0E254B]/10' : 'border-slate-200/70'}`}
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${isSelected ? 'bg-[#0E254B] text-white' : 'bg-[#0E254B]/[0.06] text-[#0E254B]'}`}>
                                        <Icon path={details?.icon ?? ICONS.heart} className="h-5 w-5" />
                                    </span>
                                    {isSelected && (
                                        <span className="rounded-full bg-[#0E254B] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white">Selected</span>
                                    )}
                                </div>
                                <p className="mt-4 font-bold leading-tight text-[#0E254B]">{details?.label ?? option.label}</p>
                                <p className="mt-1.5 text-sm leading-relaxed text-slate-500">{details?.desc ?? option.label}</p>
                            </div>
                        );
                    })}
                </div>

                {!selected && (
                    <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
                            <Icon path={ICONS.alert} className="h-[18px] w-[18px]" />
                        </span>
                        <p className="text-[13px] leading-relaxed text-amber-800">
                            You have not yet selected a service obligation. Complete the service obligation section in the{' '}
                            <Link to="/apply" className="font-bold underline">scholarship application</Link> (Applicant&apos;s Declaration step).
                        </p>
                    </div>
                )}

                <SectionCard
                    title="Your service activities"
                    subtitle="Activities assigned to you by the NEAP Office."
                >
                    {participations.length === 0 ? (
                        <EmptyState
                            title="No activities assigned yet"
                            message="When NEAP schedules a clean-up or tree planting activity, it will appear here with its date and status."
                            icon={<Icon path={ICONS.heart} className="h-5 w-5" />}
                        />
                    ) : (
                        <div className="space-y-2.5">
                            {pagedParticipations.map((row) => {
                                const activity = row.service_activities ?? {};
                                const status = PARTICIPATION_STATUS[row.status] ?? PARTICIPATION_STATUS.assigned;
                                return (
                                    <div key={row.id} className="rounded-xl border border-slate-200 px-4 py-3">
                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="text-[13.5px] font-bold leading-snug text-slate-800">{activity.title ?? 'Service activity'}</p>
                                                <p className="mt-0.5 text-[11.5px] text-slate-400">
                                                    {[activity.location, activity.activity_date ? formatDate(activity.activity_date) : null].filter(Boolean).join(' · ') || 'Schedule to be announced'}
                                                </p>
                                            </div>
                                            <StatusChip label={status.label} cls={status.cls} />
                                        </div>
                                        {activity.description && <p className="mt-2 text-[11.5px] leading-relaxed text-slate-500">{activity.description}</p>}
                                        {row.remarks && (
                                            <p className="mt-2 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] leading-relaxed text-slate-500">
                                                <span className="font-bold text-slate-600">NEAP remarks:</span> {row.remarks}
                                            </p>
                                        )}
                                        <p className="mt-1.5 text-[10.5px] text-slate-400">
                                            {activity.obligation_type ? humanize(activity.obligation_type) : 'Obligation'} · {humanize(row.status)}
                                        </p>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                    {participations.length > PAGE_SIZE && (
                        <div className="mt-3 border-t border-slate-200 pt-3">
                            <Pagination
                                page={currentPage}
                                pageSize={PAGE_SIZE}
                                total={participations.length}
                                onPageChange={setPage}
                                noun="activity"
                                nounPlural="activities"
                                tone="soft"
                            />
                        </div>
                    )}
                </SectionCard>

                <div className="rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm sm:p-6">
                    <h3 className="mb-5 font-bold text-[#0E254B]">How it works</h3>
                    <ol className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
                        {HOW_IT_WORKS.map((step, index) => (
                            <li key={step} className="rounded-xl border border-slate-200/70 bg-slate-50/60 p-4">
                                <span className="mb-2.5 inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#0E254B] text-xs font-bold text-white">
                                    {index + 1}
                                </span>
                                <p className="text-sm leading-relaxed text-slate-600">{step}</p>
                            </li>
                        ))}
                    </ol>
                </div>
            </div>
        </StudentLayout>
    );
}
