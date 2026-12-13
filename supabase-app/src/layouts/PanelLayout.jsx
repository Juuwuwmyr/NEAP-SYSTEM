import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { initialsOf } from '@/lib/format';
import { BrandLogo, Icon, ICONS } from '@/components/icons';
import MobileBottomNav from '@/components/MobileBottomNav';

/**
 * Shared signed-in shell for the student, staff and admin panels: sticky
 * header, desktop nav row with a "More" dropdown, page heading and the
 * floating mobile bottom bar.
 */
export default function PanelLayout({ portal, home, navItems = [], accent = 'navy', title, subtitle, children, hideHeading = false }) {
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const { profile, fullName, signOut } = useAuth();
    const [moreOpen, setMoreOpen] = useState(false);

    useEffect(() => setMoreOpen(false), [pathname]);

    useEffect(() => {
        if (!moreOpen) return;
        const onKey = (event) => {
            if (event.key === 'Escape') setMoreOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [moreOpen]);

    const isActive = (to) => (to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`));
    const initials = initialsOf(fullName || profile?.email);
    const primary = navItems.filter((item) => item.primary);
    const more = navItems.filter((item) => !item.primary);

    const handleSignOut = async () => {
        await signOut();
        navigate('/#signin', { replace: true });
    };

    const linkClass = (active) =>
        `flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-[13px] font-semibold transition-colors ${
            active
                ? accent === 'red'
                    ? 'bg-[#C92A2A] text-white shadow-sm'
                    : 'bg-[#0E254B] text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-[#0E254B]'
        }`;

    const bottomItems = primary.slice(0, 4).map((item) => ({
        key: item.to,
        label: item.label,
        shortLabel: item.shortLabel ?? item.label,
        href: item.to,
        icon: item.icon,
        active: isActive(item.to),
    }));
    const bottomKeys = bottomItems.map((item) => item.key);
    const sheetItems = navItems
        .filter((item) => !bottomKeys.includes(item.to))
        .map((item) => ({ ...item, href: item.to, active: isActive(item.to) }));

    return (
        <div className="flex min-h-screen flex-col bg-[#F4F6F9]">
            <header className="sticky top-0 z-40 border-b border-slate-200 bg-white shadow-sm print:hidden">
                <div className="w-full px-4 sm:px-6 lg:px-8">
                    <div className="flex h-16 items-center justify-between gap-3">
                        <Link to={home} className="flex min-w-0 items-center gap-2.5">
                            <BrandLogo className="h-9 w-9 shrink-0" />
                            <div className="min-w-0 leading-tight">
                                <p className="truncate text-sm font-extrabold leading-tight text-[#0E254B] sm:text-base">E-NEAP</p>
                                <p className="truncate text-[10px] leading-tight text-slate-400 sm:text-xs">{portal} Portal</p>
                            </div>
                        </Link>

                        <div className="flex items-center gap-1 sm:gap-2">
                            <div className="hidden min-w-0 items-center gap-2 border-l border-slate-200 pl-2 sm:flex sm:pl-3">
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0E254B]">
                                    <span className="text-[11px] font-bold text-white">{initials}</span>
                                </div>
                                <div className="hidden min-w-0 md:block">
                                    <p className="max-w-[170px] truncate text-xs font-semibold leading-tight text-slate-700">{fullName || 'Account'}</p>
                                    <p className="text-[10px] leading-tight text-slate-400">{profile?.student_id_no ?? portal}</p>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={handleSignOut}
                                className="ml-1 hidden items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600 sm:inline-flex"
                            >
                                <Icon path={ICONS.logout} className="h-[18px] w-[18px]" />
                                <span className="hidden lg:inline">Sign Out</span>
                            </button>
                        </div>
                    </div>

                    <nav className="no-scrollbar hidden items-center gap-1 overflow-x-auto pb-2 md:flex">
                        {primary.map((item) => (
                            <Link key={item.to} to={item.to} aria-current={isActive(item.to) ? 'page' : undefined} className={linkClass(isActive(item.to))}>
                                {item.icon}
                                <span>{item.shortLabel ?? item.label}</span>
                            </Link>
                        ))}

                        {more.length > 0 && (
                            <div className="relative hidden md:block">
                                <button type="button" onClick={() => setMoreOpen((value) => !value)} aria-expanded={moreOpen} className={`${linkClass(more.some((item) => isActive(item.to)) || moreOpen)} cursor-pointer`}>
                                    <Icon path={ICONS.more} className="h-[18px] w-[18px]" />
                                    <span>More</span>
                                    <Icon path={ICONS.chevronDown} className={`h-3.5 w-3.5 transition-transform ${moreOpen ? 'rotate-180' : ''}`} strokeWidth={2} />
                                </button>

                                {moreOpen && (
                                    <>
                                        <div className="fixed inset-0 z-30" onClick={() => setMoreOpen(false)} aria-hidden="true" />
                                        <div className="absolute right-0 top-full z-40 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                                            {more.map((item) => (
                                                <Link
                                                    key={item.to}
                                                    to={item.to}
                                                    className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-semibold transition-colors ${
                                                        isActive(item.to) ? 'bg-[#0E254B]/5 text-[#0E254B]' : 'text-slate-600 hover:bg-slate-50'
                                                    }`}
                                                >
                                                    <span className={isActive(item.to) ? 'text-[#0E254B]' : 'text-slate-400'}>{item.icon}</span>
                                                    <span>{item.label}</span>
                                                </Link>
                                            ))}
                                        </div>
                                    </>
                                )}
                            </div>
                        )}
                    </nav>
                </div>
            </header>

            <main className="w-full flex-1">
                <div className="w-full px-4 pb-28 pt-6 sm:px-6 sm:pt-8 md:pb-10 lg:px-8">
                    {!hideHeading && (title || subtitle) && (
                        <div className="mb-5 hidden print:hidden md:block sm:mb-7">
                            <h1 className="text-xl font-extrabold leading-tight tracking-tight text-[#0E254B] sm:text-2xl">{title}</h1>
                            {subtitle && <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-500">{subtitle}</p>}
                        </div>
                    )}
                    {children}
                </div>
            </main>

            <MobileBottomNav
                accent={accent}
                items={bottomItems}
                moreItems={sheetItems}
                initials={initials}
                account={{ name: fullName || 'Account', email: profile?.email ?? '' }}
                onSignOut={handleSignOut}
            />
        </div>
    );
}
