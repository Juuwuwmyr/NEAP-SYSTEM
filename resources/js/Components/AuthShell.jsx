import PublicNav from '@/Components/PublicNav';

function CheckIcon() {
    return (
        <svg className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.8" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
        </svg>
    );
}

function ShieldIcon() {
    return (
        <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.96 11.96 0 0 1 3.598 6 12 12 0 0 0 3 9.75c0 5.592 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.57-.598-3.75h-.152c-3.196 0-6.1-1.25-8.25-3.286Z" />
        </svg>
    );
}

function BrandPanel({ eyebrow, headline, description, points = [], stats = [] }) {
    return (
        <aside className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0E254B] via-[#123258] to-[#0A1C38] p-10 lg:flex xl:p-12">
            <div className="pointer-events-none absolute inset-0">
                <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full border-[28px] border-white/[0.04]" />
                <div className="absolute -bottom-32 -left-20 h-80 w-80 rounded-full border-[38px] border-[#C92A2A]/10" />
                <div className="absolute bottom-24 right-10 h-24 w-24 rotate-12 rounded-3xl bg-[#F4B400]/10" />
                <div className="absolute left-1/3 top-1/3 h-40 w-40 rounded-full bg-[#2C6BA8]/20 blur-3xl" />
            </div>

            <div className="relative z-10 flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/15">
                    <img src="/images/logo.png" alt="E-NEAP" className="h-8 w-8 object-contain" />
                </span>
                <div>
                    <div className="text-lg font-extrabold leading-tight tracking-tight text-white">E-NEAP</div>
                    <div className="text-[11px] font-medium text-white/55">Naujan Educational Assistance Program</div>
                </div>
            </div>

            <div className="relative z-10 py-10">
                {eyebrow && (
                    <span className="inline-flex items-center gap-2 rounded-full border border-[#F4B400]/25 bg-[#F4B400]/10 px-3 py-1.5 text-[11px] font-semibold text-[#FFD666]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#F4B400]" />
                        {eyebrow}
                    </span>
                )}

                <h2 className="mt-5 text-[2rem] font-extrabold leading-[1.15] tracking-tight text-white xl:text-[2.35rem]">
                    {headline}
                </h2>

                {description && (
                    <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/60">{description}</p>
                )}

                {points.length > 0 && (
                    <ul className="mt-7 space-y-3">
                        {points.map((point) => (
                            <li key={point} className="flex items-start gap-3 text-sm text-white/75">
                                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-400/25">
                                    <CheckIcon />
                                </span>
                                {point}
                            </li>
                        ))}
                    </ul>
                )}

                {stats.length > 0 && (
                    <div className="mt-8 grid grid-cols-3 gap-3">
                        {stats.map((stat) => (
                            <div key={stat.label} className="rounded-2xl bg-white/[0.07] px-3 py-3 text-center ring-1 ring-white/10">
                                <div className="text-lg font-extrabold leading-none text-white">{stat.value}</div>
                                <div className="mt-1.5 text-[10.5px] font-medium text-white/50">{stat.label}</div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <div className="relative z-10 flex items-center justify-between gap-4 border-t border-white/10 pt-5 text-[11px] text-white/40">
                <span>© 2026 Municipality of Naujan</span>
                <span className="inline-flex items-center gap-1.5">
                    <ShieldIcon />
                    Data Privacy Act Compliant
                </span>
            </div>
        </aside>
    );
}

export default function AuthShell({
    eyebrow,
    headline,
    description,
    points = [],
    stats = [],
    title,
    subtitle,
    badge,
    children,
    mode = 'page',
    tabs = null,
}) {
    const isModal = mode === 'modal';

    const card = (
        <div
            className={`mx-auto grid w-full rounded-[26px] border border-white/70 bg-white shadow-[0_30px_80px_-30px_rgba(14,37,75,0.45)] lg:grid-cols-[1.02fr_1fr] ${
                isModal
                    ? 'max-h-[calc(100dvh-1.5rem)] overflow-y-auto overflow-x-hidden'
                    : 'overflow-hidden'
            }`}
        >
            <BrandPanel
                eyebrow={eyebrow}
                headline={headline}
                description={description}
                points={points}
                stats={stats}
            />

            {/* Form panel */}
            <section className="relative flex flex-col justify-center px-5 py-8 sm:px-10 sm:py-11 lg:px-12">
                {tabs && <div className="mb-6">{tabs}</div>}

                <div className="mb-7 flex items-center gap-3 lg:hidden">
                    <img src="/images/logo.png" alt="E-NEAP" className="h-10 w-10 object-contain" />
                    <div>
                        <div className="text-base font-extrabold leading-tight text-[#0E254B]">E-NEAP</div>
                        <div className="text-[11px] text-slate-500">Naujan Educational Assistance Program</div>
                    </div>
                </div>

                {badge && (
                    <span className="mb-4 inline-flex w-fit items-center gap-1.5 rounded-full bg-[#0E254B]/[0.06] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#0E254B]">
                        {badge}
                    </span>
                )}

                <h1 className="text-[26px] font-extrabold tracking-tight text-[#0E254B] sm:text-[28px]">{title}</h1>
                {subtitle && <p className="mt-1.5 text-sm leading-relaxed text-slate-500">{subtitle}</p>}

                <div className="mt-7">{children}</div>
            </section>
        </div>
    );

    if (isModal) {
        return <div style={{ fontFamily: "'Inter', sans-serif" }}>{card}</div>;
    }

    return (
        <div
            className="relative min-h-screen overflow-hidden bg-[#EEF2F7]"
            style={{ fontFamily: "'Inter', sans-serif" }}
        >
            <PublicNav />

            {/* Ambient background */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
                <div className="absolute -left-32 top-24 h-96 w-96 rounded-full bg-[#0E254B]/[0.07] blur-3xl" />
                <div className="absolute -right-24 bottom-0 h-[28rem] w-[28rem] rounded-full bg-[#C92A2A]/[0.06] blur-3xl" />
                <div className="absolute left-1/2 top-0 h-72 w-72 -translate-x-1/2 rounded-full bg-[#F4B400]/10 blur-3xl" />
                <svg className="absolute inset-x-0 bottom-0 h-40 w-full text-[#0E254B]/[0.035]" preserveAspectRatio="none" viewBox="0 0 1440 160" fill="currentColor">
                    <path d="M0 96 120 84c120-12 240-36 360-32s240 36 360 40 240-8 360-20l240-24v96H0Z" />
                </svg>
            </div>

            <main className="relative mx-auto flex min-h-screen w-full max-w-6xl items-center px-3 pb-8 pt-24 sm:px-6 sm:pt-28 lg:pb-14">
                {card}
            </main>
        </div>
    );
}
