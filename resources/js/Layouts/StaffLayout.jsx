import { Link, usePage } from '@inertiajs/react';
import MobileBottomNav from '../Components/MobileBottomNav';
import SkeletonGate from '../Components/SkeletonGate';

const NAV = [
    {
        key: 'dashboard',
        label: 'Dashboard',
        shortLabel: 'Dashboard',
        href: () => route('staff.dashboard'),
        icon: 'M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z',
    },
    {
        key: 'applications',
        label: 'Applications',
        shortLabel: 'Applications',
        href: () => route('staff.applications'),
        icon: 'M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z',
    },
    {
        key: 'documents',
        label: 'Document Verification',
        shortLabel: 'Documents',
        href: () => route('staff.documents.index'),
        icon: 'M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z M6.75 12h.008v.008H6.75V12Zm0 3h.008v.008H6.75V15Zm0 3h.008v.008H6.75V18Z',
    },
    {
        key: 'beneficiaries',
        label: 'Beneficiaries',
        shortLabel: 'Beneficiaries',
        href: () => route('staff.beneficiaries'),
        icon: 'M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z',
    },
    {
        key: 'service',
        label: 'Service Obligations',
        shortLabel: 'Service',
        href: () => route('staff.service.index'),
        icon: 'M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    },
    {
        key: 'releases',
        label: 'Scholarship Releases',
        shortLabel: 'Releases',
        href: () => route('staff.releases.index'),
        icon: 'M2.25 18.75a60.07 60.07 0 0 1 15.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 0 1 3 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 0 0-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 0 1-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 0 0 3 15h-.75M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm3 0h.008v.008H18V10.5Zm-12 0h.008v.008H6V10.5Z',
    },
    {
        key: 'reports',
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

    const navLinkClass = (isActive) => (
        `flex items-center gap-2 px-3 py-2 rounded-lg text-[13px] font-semibold whitespace-nowrap transition-colors ${
            isActive
                ? 'bg-[#0E254B] text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-[#0E254B]'
        }`
    );

    return (
        <>
            <div className="min-h-screen bg-[#F4F6F9] flex flex-col" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>

                {/* ── TOP HEADER ── */}
                <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-sm print:hidden">
                    <div className="w-full px-4 sm:px-6 lg:px-8">

                        {/* Row 1: brand + account actions */}
                        <div className="h-16 flex items-center justify-between gap-3">
                            <Link href={route('staff.dashboard')} className="flex items-center gap-2.5 min-w-0">
                                <img src="/images/logo.png" alt="E-NEAP" className="w-9 h-9 object-contain shrink-0" />
                                <div className="leading-tight min-w-0">
                                    <p className="font-extrabold text-[#0E254B] text-sm sm:text-base leading-tight truncate">E-NEAP</p>
                                    <p className="text-[10px] sm:text-xs text-slate-400 leading-tight truncate">Staff Console</p>
                                </div>
                            </Link>

                            <div className="flex items-center gap-1 sm:gap-2">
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

                        {/* Row 2: desktop navigation (mobile uses the floating bottom bar) */}
                        <nav className="hidden md:flex items-center gap-1 pb-2 overflow-x-auto no-scrollbar">
                            {NAV.map((item) => {
                                const isActive = active === item.key;
                                return (
                                    <Link
                                        key={item.key}
                                        href={item.href()}
                                        onClick={isActive ? (e) => e.preventDefault() : undefined}
                                        aria-current={isActive ? 'page' : undefined}
                                        className={navLinkClass(isActive)}
                                    >
                                        <NavIcon path={item.icon} />
                                        <span>{item.shortLabel}</span>
                                    </Link>
                                );
                            })}
                        </nav>
                    </div>
                </header>

                {/* ── PAGE CONTENT ── */}
                <main className="flex-1 w-full">
                    <div className="w-full px-4 pb-[calc(env(safe-area-inset-bottom)+84px)] pt-6 sm:px-6 sm:pt-8 md:pb-8 lg:px-8">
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
