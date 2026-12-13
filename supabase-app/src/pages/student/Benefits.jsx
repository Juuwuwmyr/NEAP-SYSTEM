import { useEffect, useMemo, useState } from 'react';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import { fetchFullApplication, fetchMyReleases, fetchSettings } from '@/lib/data';
import { formatDate, formatMoney } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { EmptyState, SectionCard, StatusChip } from '@/components/ui';
import PageSkeleton from '@/components/PageSkeleton';
import { FormError } from '@/components/Form';

const RELEASE_STATUS = {
    scheduled: { label: 'Scheduled', cls: 'bg-blue-50 text-blue-700 ring-blue-200' },
    released: { label: 'Released', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
    claimed: { label: 'Claimed', cls: 'bg-[#0E254B]/5 text-[#0E254B] ring-slate-300' },
    cancelled: { label: 'Cancelled', cls: 'bg-red-50 text-red-700 ring-red-200' },
};

const PAYMENT_NOTES = [
    'Benefits are released per semester after verification of all submitted requirements.',
    'You must personally claim your benefits at the NEAP Office with a valid ID.',
    'Benefits are non-transferable and cannot be claimed by a representative.',
    'Failure to complete your service obligation will delay release of benefits.',
    'Benefits are subject to availability of municipal funds.',
];

export default function Benefits() {
    const { user } = useAuth();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [education, setEducation] = useState(null);
    const [releases, setReleases] = useState([]);
    const [settings, setSettings] = useState({});

    useEffect(() => {
        let active = true;
        (async () => {
            if (!user) return;
            try {
                const [full, money, config] = await Promise.all([
                    fetchFullApplication(user.id),
                    fetchMyReleases(user.id),
                    fetchSettings(),
                ]);
                if (!active) return;
                setEducation(full.education);
                setReleases(money);
                setSettings(config);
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

    const totals = useMemo(() => {
        const released = releases
            .filter((row) => ['released', 'claimed'].includes(row.status))
            .reduce((sum, row) => sum + Number(row.amount ?? 0), 0);
        const claimed = releases
            .filter((row) => row.status === 'claimed')
            .reduce((sum, row) => sum + Number(row.amount ?? 0), 0);
        const scheduled = releases
            .filter((row) => row.status === 'scheduled')
            .reduce((sum, row) => sum + Number(row.amount ?? 0), 0);
        return { released, claimed, scheduled };
    }, [releases]);

    if (loading) {
        return (
            <StudentLayout title="Scholarship Benefits" subtitle="Benefit amount, claim details and payment records.">
                <PageSkeleton rows={3} />
            </StudentLayout>
        );
    }

    const level = String(education?.year_level ?? '').toLowerCase();
    const isSHS = level.includes('grade 12') || level.includes('senior high') || level.includes('shs') || level.includes('grade 11');
    const collegeAmount = Number(settings.college_benefit ?? 2500);
    const shsAmount = Number(settings.shs_benefit ?? 2000);
    const myAmount = isSHS ? shsAmount : collegeAmount;
    const academicYear = settings.academic_year ?? '2026–2027';

    const tiers = [
        { key: 'shs', tier: 'Senior High School', who: 'Grade 11–12 / SHS students', amount: shsAmount, icon: ICONS.doc },
        { key: 'college', tier: 'College', who: 'College / university students', amount: collegeAmount, icon: ICONS.chart },
    ];

    return (
        <StudentLayout title="Scholarship Benefits" subtitle="Benefit amount, claim details and payment records.">
            <div className="w-full space-y-5">
                <FormError>{error}</FormError>

                <section className="page-hero relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0F3D21] via-[#14532d] to-[#1B6B3A] px-5 py-6 text-white shadow-sm sm:px-7">
                    <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-white/[0.06]" />
                    <div className="relative flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
                        <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-200/90">Your current track</p>
                            <p className="mt-1.5 text-xl font-extrabold sm:text-2xl">{isSHS ? 'Senior High School' : 'College'}</p>
                            <p className="mt-1 text-sm text-white/70">NEAP Scholarship · AY {academicYear}</p>
                        </div>
                        <div className="shrink-0 sm:text-right">
                            <p className="text-4xl font-extrabold leading-none">{formatMoney(myAmount)}</p>
                            <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-200/90">per semester</p>
                        </div>
                    </div>
                </section>

                <div className="stat-strip grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {[
                        { label: 'Released to you', value: formatMoney(totals.released) },
                        { label: 'Claimed', value: formatMoney(totals.claimed) },
                        { label: 'Scheduled', value: formatMoney(totals.scheduled) },
                    ].map((stat) => (
                        <div key={stat.label} className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 shadow-sm">
                            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">{stat.label}</p>
                            <p className="mt-1 text-lg font-extrabold leading-tight text-[#0E254B]">{stat.value}</p>
                        </div>
                    ))}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                    {tiers.map((tier) => {
                        const active = (tier.key === 'shs') === isSHS;
                        return (
                            <div
                                key={tier.key}
                                className={`rounded-2xl border bg-white p-5 shadow-sm sm:p-6 ${
                                    active ? 'border-[#0E254B]/30 ring-1 ring-[#0E254B]/10' : 'border-slate-200/70'
                                }`}
                            >
                                <div className="mb-4 flex items-center justify-between gap-3">
                                    <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${active ? 'bg-[#0E254B] text-white' : 'bg-slate-100 text-slate-400'}`}>
                                        <Icon path={tier.icon} className="h-5 w-5" />
                                    </span>
                                    {active && (
                                        <span className="rounded-full bg-[#0E254B] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
                                            Your level
                                        </span>
                                    )}
                                </div>
                                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">{tier.tier}</p>
                                <p className="mt-1 text-sm text-slate-500">{tier.who}</p>
                                <p className="mt-4 text-3xl font-extrabold leading-none text-[#0E254B] sm:text-4xl">{formatMoney(tier.amount)}</p>
                                <p className="mt-1.5 text-xs text-slate-400">per semester</p>
                            </div>
                        );
                    })}
                </div>

                <SectionCard title="Release records" subtitle="Every benefit the NEAP Office has recorded for you.">
                    {releases.length === 0 ? (
                        <EmptyState
                            title="No releases yet"
                            message="Your scholarship benefit will appear here once NEAP schedules a release."
                            icon={<Icon path={ICONS.gift} className="h-5 w-5" />}
                        />
                    ) : (
                        <div className="space-y-2.5">
                            {releases.map((row) => {
                                const status = RELEASE_STATUS[row.status] ?? RELEASE_STATUS.scheduled;
                                return (
                                    <div key={row.id} className="rounded-xl border border-slate-200 px-4 py-3">
                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="text-[13.5px] font-bold text-slate-800">
                                                    {row.school_year} · {row.semester}
                                                </p>
                                                <p className="mt-0.5 text-[11.5px] text-slate-400">
                                                    {row.status === 'released' || row.status === 'claimed'
                                                        ? `Released ${formatDate(row.release_date)}`
                                                        : row.status === 'scheduled'
                                                          ? `Scheduled ${formatDate(row.release_date)}`
                                                          : 'Cancelled'}
                                                </p>
                                            </div>
                                            <div className="flex shrink-0 items-center gap-2">
                                                <p className="text-sm font-extrabold text-[#0E254B]">{formatMoney(row.amount)}</p>
                                                <StatusChip label={status.label} cls={status.cls} />
                                            </div>
                                        </div>
                                        {row.notes && <p className="mt-2 text-[11.5px] leading-relaxed text-slate-500">{row.notes}</p>}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </SectionCard>

                <div className="grid items-start gap-3 sm:gap-4 lg:grid-cols-3">
                    <div className="rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm sm:p-6 lg:col-span-2">
                        <h3 className="mb-4 font-bold text-[#0E254B]">Payment notes</h3>
                        <ul className="space-y-3">
                            {PAYMENT_NOTES.map((note, index) => (
                                <li key={note} className="flex items-start gap-3 text-sm leading-relaxed text-slate-600">
                                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0E254B]/[0.08] text-[10px] font-bold text-[#0E254B]">
                                        {index + 1}
                                    </span>
                                    {note}
                                </li>
                            ))}
                        </ul>
                    </div>

                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6">
                        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Reminder</p>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600">
                            Keep your contact details updated in My Profile so NEAP can reach you when benefits are ready
                            for release. Office hours: {settings.office_hours ?? 'Mon–Fri, 8:00 AM – 5:00 PM'}.
                        </p>
                    </div>
                </div>
            </div>
        </StudentLayout>
    );
}
