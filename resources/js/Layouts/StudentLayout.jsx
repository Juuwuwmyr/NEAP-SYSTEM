import { useEffect, useState } from 'react';
import { Head, Link, usePage } from '@inertiajs/react';
import MobileBottomNav from '../Components/MobileBottomNav';
import SkeletonGate from '../Components/SkeletonGate';

const NAV_ITEMS = [
    {
        label: 'Dashboard',
        shortLabel: 'Dashboard',
        routeName: 'dashboard',
        icon: (
            <svg className="w-[18px] h-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z" />
            </svg>
        ),
    },
    {
        label: 'Scholarship Application',
        shortLabel: 'Application',
        routeName: 'apply.index',
        icon: (
            <svg className="w-[18px] h-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125" />
            </svg>
        ),
    },
    {
        label: 'Semester Renewal',
        shortLabel: 'Renewal',
        routeName: 'student.renewal',
        icon: (
            <svg className="w-[18px] h-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182m0-4.991v4.99" />
            </svg>
        ),
    },
    {
        label: 'My Requirements',
        shortLabel: 'Requirements',
        routeName: 'student.requirements',
        icon: (
            <svg className="w-[18px] h-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12.75V12A2.25 2.25 0 0 1 4.5 9.75h15A2.25 2.25 0 0 1 21.75 12v.75m-8.69-6.44-2.12-2.12a1.5 1.5 0 0 0-1.061-.44H4.5A2.25 2.25 0 0 0 2.25 6v12a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9a2.25 2.25 0 0 0-2.25-2.25h-5.379a1.5 1.5 0 0 1-1.06-.44Z" />
            </svg>
        ),
    },
    {
        label: 'Application Tracking',
        shortLabel: 'Tracking',
        routeName: 'student.tracking',
        icon: (
            <svg className="w-[18px] h-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0ZM3.75 12h.007v.008H3.75V12Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm-.375 5.25h.007v.008H3.75v-.008Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z" />
            </svg>
        ),
    },
    {
        label: 'My Profile',
        shortLabel: 'Profile',
        routeName: 'student.profile',
        icon: (
            <svg className="w-[18px] h-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
            </svg>
        ),
    },
    {
        label: 'Scholarship Benefits',
        shortLabel: 'Benefits',
        routeName: 'student.benefits',
        icon: (
            <svg className="w-[18px] h-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 11.25v8.25a1.5 1.5 0 0 1-1.5 1.5H5.25a1.5 1.5 0 0 1-1.5-1.5v-8.25M12 4.875A2.625 2.625 0 1 0 9.375 7.5H12m0-2.625V7.5m0-2.625A2.625 2.625 0 1 1 14.625 7.5H12m0 0V21m-8.625-9.75h18c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125h-18c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125Z" />
            </svg>
        ),
    },
    {
        label: 'Service Obligations',
        shortLabel: 'Obligations',
        routeName: 'student.obligations',
        icon: (
            <svg className="w-[18px] h-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12Z" />
            </svg>
        ),
    },
    {
        label: 'Notifications',
        shortLabel: 'Notifications',
        routeName: 'student.notifications',
        icon: (
            <svg className="w-[18px] h-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" />
            </svg>
        ),
    },
    {
        label: 'Digital Affidavit',
        shortLabel: 'Affidavit',
        routeName: 'student.affidavit',
        icon: (
            <svg className="w-[18px] h-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
            </svg>
        ),
    },
    {
        label: 'Account Settings',
        shortLabel: 'Settings',
        routeName: 'student.settings',
        icon: (
            <svg className="w-[18px] h-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
            </svg>
        ),
    },
];

// Items shown directly in the desktop navigation bar; the rest live under "More".
const PRIMARY_ORDER = [
    'dashboard',
    'apply.index',
    'student.renewal',
    'student.requirements',
    'student.tracking',
    'student.profile',
];

const LogoutIcon = () => (
    <svg className="w-[18px] h-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0 0 13.5 3h-6a2.25 2.25 0 0 0-2.25 2.25v13.5A2.25 2.25 0 0 0 7.5 21h6a2.25 2.25 0 0 0 2.25-2.25V15m3 0 3-3m0 0-3-3m3 3H9" />
    </svg>
);

export default function StudentLayout({ children, title, subtitle, auth, hideHeading = false }) {
    const { url, props } = usePage();
    const user = auth?.user ?? props.auth?.user;
    const isBeneficiary = props.isBeneficiary;

    const [moreOpen, setMoreOpen] = useState(false);

    // Close the dropdown whenever the page changes.
    useEffect(() => {
        setMoreOpen(false);
    }, [url]);

    // Close the dropdown with the Escape key.
    useEffect(() => {
        if (!moreOpen) return;
        const onKey = (e) => {
            if (e.key === 'Escape') setMoreOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [moreOpen]);

    // First-time applicants start a new application; approved scholars renew it.
    const canApply = !isBeneficiary
        && (!props.applicationStatus || ['draft', 'rejected', 'incomplete'].includes(props.applicationStatus));

    const navItems = NAV_ITEMS.filter((item) => {
        if (item.routeName === 'student.renewal') return isBeneficiary;
        if (item.routeName === 'apply.index') return canApply;
        return true;
    });

    const primaryItems = PRIMARY_ORDER
        .map((name) => navItems.find((item) => item.routeName === name))
        .filter(Boolean);
    const moreItems = navItems.filter((item) => !PRIMARY_ORDER.includes(item.routeName));

    const initials = user?.name
        ? user.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()
        : 'ST';

    const isActive = (routeName) => {
        try {
            return route().current(routeName);
        } catch {
            return url.startsWith('/' + routeName.replace('.', '/'));
        }
    };

    const hrefFor = (routeName) => {
        try {
            return route(routeName);
        } catch {
            return '#';
        }
    };

    const moreActive = moreItems.some((item) => isActive(item.routeName));

    // Mobile: four quick actions live in the floating bar, the rest in its sheet.
    const bottomItems = primaryItems.slice(0, 4).map((item) => ({
        key: item.routeName,
        label: item.label,
        shortLabel: item.shortLabel,
        href: hrefFor(item.routeName),
        icon: item.icon,
        active: isActive(item.routeName),
    }));
    const bottomKeys = bottomItems.map((item) => item.key);
    const sheetItems = navItems
        .filter((item) => !bottomKeys.includes(item.routeName))
        .map((item) => ({
            key: item.routeName,
            label: item.label,
            href: hrefFor(item.routeName),
            icon: item.icon,
            active: isActive(item.routeName),
        }));

    const navLinkClass = (active) => (
        `flex items-center gap-2 px-3 py-2 rounded-lg text-[13px] font-semibold whitespace-nowrap transition-colors ${
            active
                ? 'bg-[#0E254B] text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-[#0E254B]'
        }`
    );

    return (
        <>
            <Head title={`${title} — E-NEAP`} />
            <div className="min-h-screen bg-[#F4F6F9] flex flex-col" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>

                {/* ── TOP HEADER ── */}
                <header className="sticky top-0 z-40 bg-white border-b border-slate-200 shadow-sm print:hidden">
                    <div className="w-full px-4 sm:px-6 lg:px-8">

                        {/* Row 1: brand + account actions */}
                        <div className="h-16 flex items-center justify-between gap-3">
                            <Link href={hrefFor('dashboard')} className="flex items-center gap-2.5 min-w-0">
                                <img src="/images/logo.png" alt="E-NEAP" className="w-9 h-9 object-contain shrink-0" />
                                <div className="leading-tight min-w-0">
                                    <p className="font-extrabold text-[#0E254B] text-sm sm:text-base leading-tight truncate">E-NEAP</p>
                                    <p className="text-[10px] sm:text-xs text-slate-400 leading-tight truncate">Student Portal</p>
                                </div>
                            </Link>

                            <div className="flex items-center gap-1 sm:gap-2">
                                <Link
                                    href={hrefFor('student.notifications')}
                                    aria-label="Notifications"
                                    className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-[#0E254B] transition-colors"
                                >
                                    <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" />
                                    </svg>
                                </Link>

                                <div className="hidden sm:flex items-center gap-2 pl-2 sm:pl-3 border-l border-slate-200 min-w-0">
                                    <div className="w-8 h-8 rounded-full bg-[#0E254B] flex items-center justify-center shrink-0">
                                        <span className="text-white text-[11px] font-bold">{initials}</span>
                                    </div>
                                    <div className="min-w-0 hidden md:block">
                                        <p className="text-xs font-semibold text-slate-700 truncate max-w-[160px] leading-tight">{user?.name ?? 'Student'}</p>
                                        <p className="text-[10px] text-slate-400 leading-tight">Student</p>
                                    </div>
                                </div>

                                <Link
                                    href={hrefFor('logout')}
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
                            {primaryItems.map((item) => {
                                const active = isActive(item.routeName);
                                return (
                                    <Link
                                        key={item.routeName}
                                        href={hrefFor(item.routeName)}
                                        onClick={active ? (e) => e.preventDefault() : undefined}
                                        aria-current={active ? 'page' : undefined}
                                        className={navLinkClass(active)}
                                    >
                                        {item.icon}
                                        <span>{item.shortLabel}</span>
                                    </Link>
                                );
                            })}

                            {moreItems.length > 0 && (
                                <div className="relative hidden md:block">
                                    <button
                                        type="button"
                                        onClick={() => setMoreOpen((v) => !v)}
                                        aria-haspopup="menu"
                                        aria-expanded={moreOpen}
                                        className={`${navLinkClass(moreActive || moreOpen)} cursor-pointer`}
                                    >
                                        <svg className="w-[18px] h-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM12.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM18.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" />
                                        </svg>
                                        <span>More</span>
                                        <svg className={`w-3.5 h-3.5 transition-transform ${moreOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                                        </svg>
                                    </button>

                                    {moreOpen && (
                                        <>
                                            <div className="fixed inset-0 z-30" onClick={() => setMoreOpen(false)} />
                                            <div className="absolute right-0 top-full mt-2 z-40 w-64 bg-white border border-slate-200 rounded-xl shadow-lg p-1.5">
                                                {moreItems.map((item) => {
                                                    const active = isActive(item.routeName);
                                                    return (
                                                        <Link
                                                            key={item.routeName}
                                                            href={hrefFor(item.routeName)}
                                                            onClick={active ? (e) => e.preventDefault() : undefined}
                                                            aria-current={active ? 'page' : undefined}
                                                            className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-semibold transition-colors ${
                                                                active
                                                                    ? 'bg-[#0E254B]/5 text-[#0E254B]'
                                                                    : 'text-slate-600 hover:bg-slate-50'
                                                            }`}
                                                        >
                                                            <span className={active ? 'text-[#0E254B]' : 'text-slate-400'}>{item.icon}</span>
                                                            <span>{item.label}</span>
                                                        </Link>
                                                    );
                                                })}
                                            </div>
                                        </>
                                    )}
                                </div>
                            )}
                        </nav>
                    </div>
                </header>

                {/* ── PAGE CONTENT ── */}
                <main className="flex-1 w-full">
                    <div className="w-full px-4 pb-28 pt-6 sm:px-6 sm:pt-8 md:pb-8 lg:px-8">
                        {!hideHeading && (
                            <div className="hidden md:block print:hidden mb-5 sm:mb-7">
                                <h1 className="text-xl sm:text-2xl font-extrabold text-[#0E254B] leading-tight tracking-tight">{title}</h1>
                                {subtitle && (
                                    <p className="text-sm text-slate-500 mt-1.5 max-w-3xl leading-relaxed">{subtitle}</p>
                                )}
                            </div>
                        )}
                        <SkeletonGate>{children}</SkeletonGate>
                    </div>
                </main>
                <MobileBottomNav
                    accent="navy"
                    items={bottomItems}
                    moreItems={sheetItems}
                    initials={initials}
                    account={{ name: user?.name ?? 'Student', email: user?.email ?? '' }}
                />
            </div>
        </>
    );
}
