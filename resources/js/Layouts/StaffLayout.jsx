import { Link, usePage } from '@inertiajs/react';
import MobileBottomNav from '../Components/MobileBottomNav';
import SkeletonGate from '../Components/SkeletonGate';

const NAV = [
    {
        key: 'dashboard',
        group: 'Overview',
        label: 'Dashboard',
        shortLabel: 'Dashboard',
        href: () => route('staff.dashboard'),
        icon: 'M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z',
    },
    {
        key: 'applications',
        group: 'Scholarship Operations',
        label: 'Applications',
        shortLabel: 'Applications',
        href: () => route('staff.applications'),
        icon: 'M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z',
    },
    {
        key: 'documents',
        group: 'Scholarship Operations',
        label: 'Document Verification',
        shortLabel: 'Documents',
        href: () => route('staff.documents.index'),
        icon: 'M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z M6.75 12h.008v.008H6.75V12Zm0 3h.008v.008H6.75V15Zm0 3h.008v.008H6.75V18Z',
    },
    {
        key: 'beneficiaries',
        group: 'Scholarship Operations',
        label: 'Beneficiaries',
        shortLabel: 'Beneficiaries',
        href: () => route('staff.beneficiaries'),
        icon: 'M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z',
    },
    {
        key: 'service',
        group: 'Disbursements & Reports',
        label: 'Service Obligations',
        shortLabel: 'Service',
        href: () => route('staff.service.index'),
        icon: 'M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    },
    {
        key: 'releases',
        group: 'Disbursements & Reports',
        label: 'Scholarship Releases',
        shortLabel: 'Releases',
        href: () => route('staff.releases.index'),
        icon: 'M2.25 18.75a60.07 60.07 0 0 1 15.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 0 1 3 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 0 0-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 0 1-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 0 0 3 15h-.75M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm3 0h.008v.008H18V10.5Zm-12 0h.008v.008H6V10.5Z',
    },
    {
        key: 'reports',
        group: 'Disbursements & Reports',
        label: 'Reports',
        shortLabel: 'Reports',
        href: () => route('staff.reports.index'),
        icon: 'M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z',
    },
];

function NavIcon({ path, className = 'w-[18px] h-[18px]' }) {
    return (
        <svg className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d={path} />
        </svg>
    );
}

const LogoutIcon = () => (
    <svg className="w-[18px] h-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9" />
    </svg>
);

const ChevronIcon = ({ className = '' }) => (
    <svg className={`w-3 h-3 shrink-0 text-slate-300 ${className}`} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
    </svg>
);

export default function StaffLayout({ title, subtitle, active, headerExtra = null, children }) {
    const { props } = usePage();
    const { auth, flash } = props;
    const staffName = auth?.user?.name ?? 'NEAP Staff';
    const roleLabel = auth?.user?.role === 'admin' ? 'Administrator' : 'NEAP Staff';
    const today = new Date().toLocaleDateString('en-PH', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

    const initials = staffName
        .split(' ')
        .map((word) => word[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();

    // Sidebar groups keep the order in which groups first appear in NAV.
    const navGroups = [];
    NAV.forEach((item) => {
        const key = item.group ?? '';
        let group = navGroups.find((entry) => entry.key === key);
        if (!group) {
            group = { key, items: [] };
            navGroups.push(group);
        }
        group.items.push(item);
    });
    const activeItem = NAV.find((item) => item.key === active);
    const currentLabel = title || activeItem?.label || activeItem?.shortLabel || 'Dashboard';

    // Mobile: four quick actions live in the floating bar, the rest in its sheet.
    const bottomKeys = ['dashboard', 'applications', 'beneficiaries', 'releases'];
    const toBottomItem = (item) => ({
        key: item.key,
        label: item.label,
        shortLabel: item.shortLabel,
        href: item.href(),
        icon: <NavIcon path={item.icon} />,
        active: active === item.key,
    });
    const bottomItems = NAV.filter((item) => bottomKeys.includes(item.key)).map(toBottomItem);
    const sheetItems = NAV.filter((item) => !bottomKeys.includes(item.key)).map(toBottomItem);

    return (
        <>
            <div className="min-h-screen bg-[#F4F6F9] flex" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>

                {/* ── LEFT SIDEBAR (desktop) ── */}
                <aside className="hidden md:flex w-[252px] shrink-0 flex-col bg-[#0E254B] sticky top-0 h-screen print:hidden">
                    <Link href={route('staff.dashboard')} className="flex items-center gap-2.5 px-4 pt-5 pb-4">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white p-1">
                            <img src="/images/logo.png" alt="E-NEAP" className="h-full w-full object-contain" />
                        </span>
                        <span className="min-w-0 leading-tight">
                            <span className="block truncate text-[15px] font-extrabold leading-tight text-white">E-NEAP</span>
                            <span className="block truncate text-[10.5px] font-semibold uppercase leading-tight tracking-[0.12em] text-[#F2B233]">Staff Portal</span>
                        </span>
                    </Link>

                    <div className="mx-3 mb-2 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5">
                        <p className="text-[10px] font-semibold leading-snug text-white/65">Municipality of Naujan</p>
                        <p className="text-[10px] leading-snug text-white/40">Oriental Mindoro</p>
                    </div>

                    <nav aria-label="Main navigation" className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-0 pb-4 pt-1">
                        {navGroups.map((group) => (
                            <div key={group.key || 'main'} className="mb-4 last:mb-0">
                                {group.key && (
                                    <p className="px-4 pb-1.5 pt-2 text-[9.5px] font-bold uppercase tracking-[0.14em] text-white/60">{group.key}</p>
                                )}
                                <div className="space-y-0.5">
                                    {group.items.map((item) => {
                                        const isActive = active === item.key;
                                        return (
                                            <Link
                                                key={item.key}
                                                href={item.href()}
                                                onClick={isActive ? (event) => event.preventDefault() : undefined}
                                                aria-current={isActive ? 'page' : undefined}
                                                className={`relative flex items-center gap-2.5 px-4 py-2 text-[13px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/50 ${
                                                    isActive
                                                        ? 'bg-white/[0.12] font-semibold text-white'
                                                        : 'font-medium text-white/75 hover:bg-white/[0.06] hover:text-white'
                                                }`}
                                            >
                                                <span className={`flex h-5 w-5 shrink-0 items-center justify-center ${isActive ? 'text-white' : 'text-white/45'}`}>
                                                    <NavIcon path={item.icon} />
                                                </span>
                                                <span className="truncate">{item.label ?? item.shortLabel}</span>
                                            </Link>
                                        );
                                    })}
                                </div>
                            </div>
                        ))}
                    </nav>

                    <div className="shrink-0 border-t border-white/10 p-3">
                        <div className="flex items-center gap-2.5 rounded-xl bg-white/[0.06] px-3 py-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/25">
                                <span className="text-white text-[10px] font-bold">{initials}</span>
                            </span>
                            <div className="min-w-0">
                                <p className="truncate text-[12px] font-bold leading-tight text-white">{staffName}</p>
                                <p className="truncate text-[10px] leading-tight text-white/50">{roleLabel} · Municipal Hall</p>
                            </div>
                        </div>
                    </div>
                </aside>

                {/* ── CONTENT COLUMN ── */}
                <div className="flex min-h-screen min-w-0 flex-1 flex-col">

                    {/* ── TOP BAR ── */}
                    <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-sm print:hidden">
                        <div className="w-full px-4 sm:px-6 lg:px-8">
                            <div className="h-16 flex items-center justify-between gap-3">
                                {/* Mobile brand */}
                                <Link href={route('staff.dashboard')} className="flex items-center gap-2.5 min-w-0 md:hidden">
                                    <img src="/images/logo.png" alt="E-NEAP" className="w-9 h-9 object-contain shrink-0" />
                                    <div className="leading-tight min-w-0">
                                        <p className="font-extrabold text-[#0E254B] text-sm sm:text-base leading-tight truncate">E-NEAP</p>
                                        <p className="text-[10px] sm:text-xs text-slate-400 leading-tight truncate">Staff Console</p>
                                    </div>
                                </Link>

                                {/* Desktop breadcrumb */}
                                <nav aria-label="Breadcrumb" className="hidden md:flex min-w-0 flex-1 items-center gap-1.5">
                                    <span className="hidden lg:flex shrink-0 items-center gap-1.5">
                                        <span className="hidden xl:inline shrink-0 text-[12px] font-medium text-slate-400">Naujan Gov Portal</span>
                                        <ChevronIcon className="hidden xl:block" />
                                        <span className="shrink-0 text-[12px] font-medium text-slate-400">E-NEAP</span>
                                        <ChevronIcon />
                                        <span className="shrink-0 text-[12px] font-medium text-slate-400">Staff Portal</span>
                                        <ChevronIcon />
                                    </span>
                                    <span className="truncate text-[12.5px] font-bold text-[#0E254B]">{currentLabel}</span>
                                </nav>

                                <div className="flex items-center gap-1 sm:gap-2 ml-auto">
                                    <span className="hidden lg:block text-xs text-slate-400 mr-2">{today}</span>

                                    <div className="hidden sm:flex items-center gap-2 pl-2 sm:pl-3 border-l border-slate-200 min-w-0">
                                        <div className="w-8 h-8 rounded-full bg-[#0E254B] flex items-center justify-center shrink-0">
                                            <span className="text-white text-[11px] font-bold">{initials}</span>
                                        </div>
                                        <div className="min-w-0 hidden md:block">
                                            <p className="text-xs font-semibold text-slate-700 truncate max-w-[160px] leading-tight">{staffName}</p>
                                            <p className="text-[10px] text-slate-400 leading-tight">{roleLabel}</p>
                                        </div>
                                    </div>

                                    <Link
                                        href={route('logout')}
                                        method="post"
                                        as="button"
                                        className="hidden sm:inline-flex items-center gap-1.5 ml-1 px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-500 hover:bg-red-50 hover:text-red-600 transition-colors"
                                    >
                                        <LogoutIcon />
                                        <span className="hidden lg:inline">Sign Out</span>
                                    </Link>
                                </div>
                            </div>
                        </div>
                    </header>

                    {/* ── PAGE CONTENT ── */}
                    <main className="flex-1 w-full">
                        <div className="panel-page w-full px-4 pt-6 sm:px-6 sm:pt-8 md:pb-8 lg:px-8">
                            {/* Mobile: page actions docked to the top edge, rounded bottom corners */}
                            {headerExtra && (
                                <div className="-mx-4 -mt-6 mb-5 rounded-b-2xl border-b border-slate-200 bg-white px-4 py-3 sm:-mx-6 sm:-mt-8 sm:px-6 md:hidden">
                                    {headerExtra}
                                </div>
                            )}

                            <div className="mb-5 hidden flex-wrap items-start justify-between gap-3 sm:mb-7 md:flex">
                                <div className="min-w-0">
                                    <h1 className="text-xl sm:text-2xl font-extrabold text-[#0E254B] leading-tight tracking-tight">{title}</h1>
                                    {subtitle && (
                                        <p className="text-sm text-slate-500 mt-1.5 max-w-3xl leading-relaxed">{subtitle}</p>
                                    )}
                                </div>
                                {headerExtra && <div className="shrink-0 pt-1 ml-auto">{headerExtra}</div>}
                            </div>

                            <SkeletonGate>
                                <div className="space-y-6">
                                    {flash?.success && (
                                        <div className="bg-green-50 border border-green-200 text-green-800 rounded-xl px-5 py-3 text-sm font-medium">
                                            {flash.success}
                                        </div>
                                    )}
                                    {flash?.error && (
                                        <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl px-5 py-3 text-sm font-medium">
                                            {flash.error}
                                        </div>
                                    )}
                                    {children}
                                </div>
                            </SkeletonGate>
                        </div>
                    </main>
                </div>

                <MobileBottomNav
                    accent="navy"
                    items={bottomItems}
                    moreItems={sheetItems}
                    initials={initials}
                    account={{ name: staffName, email: auth?.user?.email ?? '' }}
                />
            </div>
        </>
    );
}
