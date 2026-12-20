import { useEffect, useState } from 'react';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import { fetchScholarshipBenefit, fetchSettings } from '@/lib/data';
import { formatBenefitAmount } from '@/lib/scholarship';
import { Icon, ICONS } from '@/components/icons';
import PageSkeleton from '@/components/PageSkeleton';
import { FormError } from '@/components/Form';

const BENEFIT_NOTES = [
    'The amount shown is the current per-semester benefit for your grant level.',
    'Keep your LandBank account details updated in My Profile so NEAP can verify the account information on file.',
    'The LandBank account must be in your own name and cannot be transferred to a parent, guardian or representative.',
    'Complete your service obligation and respond to document requests to remain eligible.',
    'Benefits are subject to program rules and availability of municipal funds.',
];

export default function Benefits() {
    const { user } = useAuth();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [settings, setSettings] = useState({});
    const [benefit, setBenefit] = useState(null);

    useEffect(() => {
        let active = true;
        (async () => {
            if (!user) return;
            try {
                const [config, currentBenefit] = await Promise.all([
                    fetchSettings(),
                    fetchScholarshipBenefit('college'),
                ]);
                if (!active) return;
                setSettings(config);
                setBenefit(currentBenefit);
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

    if (loading) {
        return (
            <StudentLayout title="Scholarship Benefits" subtitle="Current benefit amount and account-verification guidance.">
                <PageSkeleton rows={3} />
            </StudentLayout>
        );
    }

    const collegeAmount = benefit?.amount ?? null;
    const collegeCurrency = benefit?.currency ?? 'PHP';
    const collegeAmountLabel = collegeAmount === null ? 'To be announced' : formatBenefitAmount(collegeAmount, collegeCurrency);
    const academicYear = benefit?.academicYear ?? settings.academic_year ?? '2026–2027';

    const tiers = [
        { key: 'college', tier: 'College', who: 'College / university students', amount: collegeAmount, currency: collegeCurrency, icon: ICONS.chart },
    ];

    return (
        <StudentLayout title="Scholarship Benefits" subtitle="Current benefit amount and account-verification guidance.">
            <div className="w-full space-y-5">
                <FormError>{error}</FormError>

                <section className="page-hero relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0F3D21] via-[#14532d] to-[#1B6B3A] px-5 py-6 text-white shadow-sm sm:px-7">
                    <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-white/[0.06]" />
                    <div className="relative flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
                        <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-200/90">Your current track</p>
                            <p className="mt-1.5 text-xl font-extrabold sm:text-2xl">College</p>
                            <p className="mt-1 text-sm text-white/70">NEAP Scholarship · AY {academicYear}</p>
                        </div>
                        <div className="shrink-0 sm:text-right">
                            <p className="text-4xl font-extrabold leading-none">{collegeAmountLabel}</p>
                            <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-200/90">per semester</p>
                        </div>
                    </div>
                </section>

                <div className="grid grid-cols-1 gap-3 sm:gap-4">
                    {tiers.map((tier) => {
                        const active = tier.key === 'college';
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
                                <p className="mt-4 text-3xl font-extrabold leading-none text-[#0E254B] sm:text-4xl">
                                    {tier.amount === null ? 'To be announced' : formatBenefitAmount(tier.amount, tier.currency)}
                                </p>
                                <p className="mt-1.5 text-xs text-slate-400">per semester</p>
                            </div>
                        );
                    })}
                </div>

                <div className="grid items-start gap-3 sm:gap-4 lg:grid-cols-3">
                    <div className="rounded-2xl border border-slate-200/70 bg-white p-5 shadow-sm sm:p-6 lg:col-span-2">
                        <h3 className="mb-4 font-bold text-[#0E254B]">Benefit guidance</h3>
                        <ul className="space-y-3">
                            {BENEFIT_NOTES.map((note, index) => (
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
                            Keep your contact details and LandBank account information updated in My Profile so NEAP can reach you
                            and verify the account details on file. Office hours: {settings.office_hours ?? 'Mon–Fri, 8:00 AM – 5:00 PM'}.
                        </p>
                    </div>
                </div>
            </div>
        </StudentLayout>
    );
}
