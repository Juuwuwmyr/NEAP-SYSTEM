import { Link, usePage } from '@inertiajs/react';
import MobileBottomNav from '../Components/MobileBottomNav';
import SkeletonGate from '../Components/SkeletonGate';

const NAV = [
    {
        key: 'dashboard',
        group: 'Overview',
        shortLabel: 'Dashboard',
        href: () => route('admin.dashboard'),
        icon: 'M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z',
    },
    {
        key: 'users',
        group: 'Administration',
        shortLabel: 'User Accounts',
        href: () => route('admin.users'),
        icon: 'M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z',
    },
    {
        key: 'announcements',
        group: 'Administration',
        shortLabel: 'Announcements',
        href: () => route('admin.announcements'),
        icon: 'M10.34 15.84c-.688-.06-1.386-.09-2.09-.09H7.5a4.5 4.5 0 1 1 0-9h.75c.704 0 1.402-.03 2.09-.09m0 9.18c.253.962.584 1.892.985 2.783.247.55.06 1.21-.463 1.511l-.657.38c-.551.318-1.26.117-1.527-.461a20.845 20.845 0 0 1-1.44-4.282m3.102.069a18.03 18.03 0 0 1-.59-4.59c0-1.586.205-3.124.59-4.59m0 9.18a23.848 23.848 0 0 1 8.835 2.535M10.34 6.66a23.847 23.847 0 0 0 8.835-2.535m0 0A23.74 23.74 0 0 0 18.795 3m.38 1.125a23.91 23.91 0 0 1 1.014 5.395m-1.014 8.855c-.118.38-.245.754-.38 1.125m.38-1.125a23.91 23.91 0 0 0 1.014-5.395m0-3.46c.495.413.811 1.035.811 1.73 0 .695-.316 1.317-.811 1.73m0-3.46a24.347 24.347 0 0 1 0 3.46',
    },
    {
        key: 'activity',
        group: 'Records & System',
        shortLabel: 'Activity Log',
        href: () => route('admin.activity-logs'),
        icon: 'M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z',
    },
    {
        key: 'settings',
        group: 'Records & System',
        shortLabel: 'Settings',
        href: () => route('admin.settings'),
        icon: 'M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z',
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

export default function AdminLayout({ title, subtitle, active, headerExtra = null, children }) {
    const { props } = usePage();
    const { auth, flash } = props;
    const adminName = auth?.user?.name ?? 'NEAP Admin';
    const today = new Date().toLocaleDateString('en-PH', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

    const initials = adminName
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
    const currentLabel = title || activeItem?.shortLabel || 'Dashboard';

    // Mobile: three quick sections in the bar; Settings + account live in the sheet.
    const bottomKeys = ['dashboard', 'users', 'announcements'];
    const toBottomItem = (item) => ({
        key: item.key,
        label: item.shortLabel,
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
                    <Link href={route('admin.dashboard')} className="flex items-center gap-2.5 px-4 pt-5 pb-4">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white p-1">
                            <img src="/images/logo.png" alt="E-NEAP" className="h-full w-full object-contain" />
                        </span>
                        <span className="min-w-0 leading-tight">
                            <span className="block truncate text-[15px] font-extrabold leading-tight text-white">E-NEAP</span>
                            <span className="block truncate text-[10.5px] font-semibold uppercase leading-tight tracking-[0.12em] text-[#F2B233]">Admin Portal</span>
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
                                <p className="truncate text-[12px] font-bold leading-tight text-white">{adminName}</p>
                                <p className="truncate text-[10px] leading-tight text-white/50">Administrator · Municipal Hall</p>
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
                                <Link href={route('admin.dashboard')} className="flex items-center gap-2.5 min-w-0 md:hidden">
                                    <img src="/images/logo.png" alt="E-NEAP" className="w-9 h-9 object-contain shrink-0" />
                                    <div className="leading-tight min-w-0">
                                        <p className="font-extrabold text-[#0E254B] text-sm sm:text-base leading-tight truncate">E-NEAP</p>
                                        <p className="text-[10px] sm:text-xs text-slate-400 leading-tight truncate">Admin Console</p>
                                    </div>
                                </Link>

                                {/* Desktop breadcrumb */}
                                <nav aria-label="Breadcrumb" className="hidden md:flex min-w-0 flex-1 items-center gap-1.5">
                                    <span className="hidden lg:flex shrink-0 items-center gap-1.5">
                                        <span className="hidden xl:inline shrink-0 text-[12px] font-medium text-slate-400">Naujan Gov Portal</span>
                                        <ChevronIcon className="hidden xl:block" />
                                        <span className="shrink-0 text-[12px] font-medium text-slate-400">E-NEAP</span>
                                        <ChevronIcon />
                                        <span className="shrink-0 text-[12px] font-medium text-slate-400">Admin Portal</span>
                                        <ChevronIcon />
                                    </span>
                                    <span className="truncate text-[12.5px] font-bold text-[#0E254B]">{currentLabel}</span>
                                </nav>

                                <div className="flex items-center gap-1 sm:gap-2 ml-auto">
                                    <span className="hidden lg:block text-xs text-slate-400 mr-2">{today}</span>

                                    <div className="hidden sm:flex items-center gap-2 pl-2 sm:pl-3 border-l border-slate-200 min-w-0">
                                        <div className="w-8 h-8 rounded-full bg-[#C92A2A] flex items-center justify-center shrink-0">
                                            <span className="text-white text-[11px] font-bold">{initials}</span>
                                        </div>
                                        <div className="min-w-0 hidden md:block">
                                            <p className="text-xs font-semibold text-slate-700 truncate max-w-[160px] leading-tight">{adminName}</p>
                                            <p className="text-[10px] text-slate-400 leading-tight">Administrator</p>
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
                    accent="red"
                    items={bottomItems}
                    moreItems={sheetItems}
                    initials={initials}
                    account={{ name: adminName, email: auth?.user?.email ?? '' }}
                />
            </div>
        </>
    );
}
