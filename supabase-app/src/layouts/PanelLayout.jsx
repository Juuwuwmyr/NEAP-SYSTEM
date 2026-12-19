import { createContext, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { formatDateTime } from '@/lib/format';
import { fetchNotificationFeed, loadReadMarkers, persistReadMarkers } from '@/lib/notifications';
import { BrandLogo, Icon, ICONS } from '@/components/icons';
import Avatar from '@/components/Avatar';
import AvatarUploader from '@/components/AvatarUploader';
import MobileBottomNav from '@/components/MobileBottomNav';
import Messaging from '@/components/Messaging';
import SlideOver from '@/components/SlideOver';
import { InstallAppMenuItem } from '@/components/InstallApp';
import IosInstallHint from '@/components/IosInstallHint';
import PushNotificationsCard from '@/components/PushNotifications';
import { Spinner } from '@/components/Form';
import { SessionsContent } from '@/components/Sessions';
import { ProfileContent } from '@/pages/student/Profile';
import { SettingsContent } from '@/pages/student/Settings';

const NOTIFICATION_ICONS = {
    check: ICONS.check,
    alert: ICONS.alert,
    document: ICONS.doc,
    mail: ICONS.mail,
    shield: ICONS.shield,
    calendar: ICONS.calendar,
    megaphone: ICONS.megaphone,
};

const NOTIFICATION_TONES = {
    success: 'bg-emerald-50 text-emerald-600',
    danger: 'bg-red-50 text-red-600',
    warning: 'bg-amber-50 text-amber-600',
    info: 'bg-blue-50 text-blue-600',
};

const EMPTY_FEED = { announcements: [], items: [], all: [] };

// Windows desktop has room for every nav link in the top bar, so the "More"
// dropdown is replaced by the full inline list there (see index.css theme).
// Read the attribute lazily: main.jsx sets data-os after this module is
// evaluated, so a module-level const would be stuck at false.
function isWindowsOs() {
    return typeof document !== 'undefined' && document.documentElement.dataset.os === 'windows';
}

/**
 * Lets a page publish its heading into the persistent shell instead of
 * mounting its own layout. When a page still renders <StudentLayout title=...>
 * (etc.) inside the routed shell, that layout calls this function instead of
 * re-rendering the whole header/nav tree.
 */
export const PanelShellContext = createContext(null);

/**
 * Shared signed-in shell for the student, staff and admin panels: a fixed
 * header and floating mobile bottom bar around an internal scroll area, so
 * neither bar ever moves or bounces while the page content scrolls.
 */
export default function PanelLayout({ portal, home, navItems = [], accent = 'navy', title, subtitle, children, hideHeading = false }) {
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const { user, profile, role, fullName, signOut } = useAuth();
    const [moreOpen, setMoreOpen] = useState(false);
    const [accountOpen, setAccountOpen] = useState(false);
    const [panel, setPanel] = useState(null); // 'notifications' | 'profile' | 'settings' | 'sessions' | null
    const [signingOut, setSigningOut] = useState(false);
    const [feed, setFeed] = useState(EMPTY_FEED);
    const [read, setRead] = useState(loadReadMarkers);
    const [heading, setHeading] = useState(null);
    const scrollRef = useRef(null);
    // Windows desktop: show every nav link inline (no "More" menu) when the
    // window is wide enough to hold them; narrower windows keep the dropdown.
    const [inlineNav, setInlineNav] = useState(
        () => isWindowsOs() && typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
    );

    useEffect(() => {
        if (!isWindowsOs()) return undefined;
        const query = window.matchMedia('(min-width: 1024px)');
        const update = () => setInlineNav(query.matches);
        update();
        query.addEventListener('change', update);
        return () => query.removeEventListener('change', update);
    }, []);

    // A page publishes { title, subtitle, hideHeading }; keep the identity
    // stable so a page effect can run without looping.
    const publishHeading = useCallback((next) => {
        setHeading((current) => {
            if (
                current &&
                current.title === next.title &&
                current.subtitle === next.subtitle &&
                current.hideHeading === next.hideHeading
            ) {
                return current;
            }
            return next;
        });
    }, []);

    const shownHeading = heading ?? { title, subtitle, hideHeading };

    useEffect(() => {
        setMoreOpen(false);
        setAccountOpen(false);
        setPanel(null);
    }, [pathname]);

    const loadFeed = useCallback(async (force = false) => {
        if (!user) return;
        try {
            const next = await fetchNotificationFeed(user.id, role, { force });
            setFeed(next);
            setRead(loadReadMarkers());
        } catch {
            // The bell is an extra — never break the panel if it cannot load.
        }
    }, [user, role]);

    useEffect(() => {
        loadFeed();
    }, [loadFeed]);

    const openPanel = (next) => {
        setAccountOpen(false);
        setMoreOpen(false);
        setPanel(next);
        if (next === 'notifications') loadFeed(true);
    };

    const closePanel = () => setPanel(null);

    const markAllRead = () => {
        const next = new Set(read);
        feed.all.forEach((item) => next.add(item.id));
        setRead(next);
        persistReadMarkers(next);
    };

    const markRead = (id) => {
        if (read.has(id)) return;
        const next = new Set(read);
        next.add(id);
        setRead(next);
        persistReadMarkers(next);
    };

    const unreadCount = feed.all.filter((item) => !read.has(item.id)).length;

    // Every route change starts at the top of the internal scroll area.
    useEffect(() => {
        scrollRef.current?.scrollTo({ top: 0 });
    }, [pathname]);

    useEffect(() => {
        if (!moreOpen) return;
        const onKey = (event) => {
            if (event.key === 'Escape') setMoreOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [moreOpen]);

    // A nav item is active on its own page and on its child routes (for example
    // /staff/applications/2 keeps "Applications" highlighted). A shorter item
    // must not stay active when a deeper nav item also matches the path, or
    // both "/admin" and "/admin/users" light up at once.
    const isActive = (to) => {
        if (to === '/') return pathname === '/';
        if (pathname === to) return true;
        if (!pathname.startsWith(`${to}/`)) return false;
        const deeperMatch = navItems.some(
            (item) =>
                item.to !== to &&
                item.to.length > to.length &&
                (pathname === item.to || pathname.startsWith(`${item.to}/`))
        );
        return !deeperMatch;
    };
    const avatarUrl = profile?.avatar_url ?? null;
    const primary = navItems.filter((item) => item.primary);
    const more = navItems.filter((item) => !item.primary);
    const desktopItems = inlineNav ? navItems : primary;

    const handleSignOut = async () => {
        if (signingOut) return;
        setSigningOut(true);
        try {
            await signOut();
            navigate('/', { replace: true });
        } finally {
            setSigningOut(false);
        }
    };

    const linkClass = (active, open = false) =>
        `relative flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-[13px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
            active
                ? `bg-white/[0.12] text-white after:absolute after:bottom-0.5 after:left-3 after:right-3 after:h-[2px] after:rounded-full after:content-[''] ${
                      accent === 'red' ? 'after:bg-[#FF6B6B]' : 'after:bg-[#D5A52C]'
                  }`
                : open
                  ? 'bg-white/[0.07] text-white'
                  : 'text-white/65 hover:bg-white/[0.06] hover:text-white'
        }`;

    const bottomItems = primary.slice(0, 4).map((item) => ({
        key: item.to,
        label: item.label,
        shortLabel: item.bottomLabel ?? item.shortLabel ?? item.label,
        href: item.to,
        icon: item.icon,
        active: isActive(item.to),
    }));
    const bottomKeys = bottomItems.map((item) => item.key);
    const sheetItems = navItems
        .filter((item) => !bottomKeys.includes(item.to))
        .map((item) => ({ ...item, href: item.to, active: isActive(item.to) }));

    return (
        <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#F4F6F9] print:h-auto print:overflow-visible">
            <header className="z-40 shrink-0 border-b border-[#D5A52C]/40 bg-[#10294F] print:hidden">
                <div className="w-full px-4 sm:px-6 lg:px-8">
                    <div className="flex h-16 items-center gap-3 lg:gap-6">
                        <Link to={home} className="flex min-w-0 items-center gap-2.5">
                            <BrandLogo className="h-9 w-9 shrink-0" />
                            <div className="min-w-0 leading-tight">
                                <p className="truncate text-sm font-extrabold leading-tight text-white sm:text-base">E-NEAP</p>
                                <p className="truncate text-[10px] leading-tight text-white/60 sm:text-xs">{portal} Portal</p>
                            </div>
                        </Link>

                        <nav aria-label="Main navigation" className="hidden min-w-0 flex-1 items-center gap-0.5 md:flex">
                            {desktopItems.map((item) => (
                                <Link key={item.to} to={item.to} aria-current={isActive(item.to) ? 'page' : undefined} className={linkClass(isActive(item.to))}>
                                    <span className="hidden lg:flex">{item.icon}</span>
                                    <span>{item.shortLabel ?? item.label}</span>
                                </Link>
                            ))}

                            {!inlineNav && more.length > 0 && (
                                <div className="relative">
                                    <button
                                        type="button"
                                        onClick={() => setMoreOpen((value) => !value)}
                                        aria-haspopup="menu"
                                        aria-expanded={moreOpen}
                                        className={`${linkClass(more.some((item) => isActive(item.to)), moreOpen)} cursor-pointer`}
                                    >
                                        <Icon path={ICONS.more} className="hidden h-[18px] w-[18px] lg:block" />
                                        <span>More</span>
                                        <Icon path={ICONS.chevronDown} className={`h-3.5 w-3.5 transition-transform ${moreOpen ? 'rotate-180' : ''}`} strokeWidth={2} />
                                    </button>

                                    {moreOpen && (
                                        <>
                                            <div className="fixed inset-0 z-30" onClick={() => setMoreOpen(false)} aria-hidden="true" />
                                            <div
                                                role="menu"
                                                className="fade-in absolute left-0 top-full z-40 mt-2 w-64 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-[0_18px_40px_-18px_rgba(9,26,54,0.45)]"
                                            >
                                                {more.map((item) => (
                                                    <Link
                                                        key={item.to}
                                                        to={item.to}
                                                        role="menuitem"
                                                        aria-current={isActive(item.to) ? 'page' : undefined}
                                                        className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-semibold transition-colors ${
                                                            isActive(item.to) ? 'bg-[#0E254B]/[0.06] text-[#0E254B]' : 'text-slate-600 hover:bg-slate-50 hover:text-[#0E254B]'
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

                        <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
                            <span id="panel-messages-slot" className="flex items-center" />
                            <button
                                type="button"
                                onClick={() => openPanel('notifications')}
                                aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
                                className="relative rounded-full p-2 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
                            >
                                <Icon path={ICONS.bell} className="h-5 w-5" />
                                {unreadCount > 0 && (
                                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#E03131] px-1 text-[9px] font-bold leading-none text-white ring-2 ring-[#0E254B]">
                                        {unreadCount > 9 ? '9+' : unreadCount}
                                    </span>
                                )}
                            </button>

                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={() => setAccountOpen((value) => !value)}
                                    aria-haspopup="menu"
                                    aria-expanded={accountOpen}
                                    aria-label="Account menu"
                                    className="flex items-center gap-1.5 rounded-full p-0.5 pr-1 transition-colors hover:bg-white/10"
                                >
                                    <Avatar
                                        url={avatarUrl}
                                        name={fullName || profile?.email}
                                        className="h-9 w-9 rounded-full text-[11px]"
                                        fallbackClassName="bg-white/15 font-bold text-white ring-1 ring-white/30"
                                    />
                                    <Icon
                                        path={ICONS.chevronDown}
                                        className={`hidden h-3.5 w-3.5 text-white/60 transition-transform sm:block ${accountOpen ? 'rotate-180' : ''}`}
                                        strokeWidth={2}
                                    />
                                </button>

                                {accountOpen && (
                                    <>
                                        <div className="fixed inset-0 z-30" onClick={() => setAccountOpen(false)} aria-hidden="true" />
                                        <div
                                            role="menu"
                                            className="absolute right-0 top-full z-40 mt-2 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
                                        >
                                            <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3.5">
                                                <Avatar
                                                    url={avatarUrl}
                                                    name={fullName || profile?.email}
                                                    className="h-10 w-10 shrink-0 rounded-full text-xs"
                                                    fallbackClassName="bg-gradient-to-br from-[#0E254B] to-[#2C6BA8] font-bold text-white"
                                                />
                                                <div className="min-w-0">
                                                    <p className="truncate text-[13px] font-bold leading-tight text-[#0E254B]">{fullName || 'Account'}</p>
                                                    <p className="truncate text-[11px] leading-tight text-slate-400">{profile?.email ?? user?.email}</p>
                                                    <p className="mt-0.5 truncate text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                                        {profile?.role ?? role ?? 'student'}
                                                        {profile?.student_id_no ? ` · ${profile.student_id_no}` : ''}
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="p-1.5">
                                                <button
                                                    type="button"
                                                    role="menuitem"
                                                    onClick={() => openPanel('profile')}
                                                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-[#0E254B]"
                                                >
                                                    <Icon path={ICONS.user} className="h-[18px] w-[18px] text-slate-400" />
                                                    My Profile
                                                </button>
                                                <button
                                                    type="button"
                                                    role="menuitem"
                                                    onClick={() => openPanel('settings')}
                                                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-[#0E254B]"
                                                >
                                                    <Icon path={ICONS.cog} className="h-[18px] w-[18px] text-slate-400" />
                                                    Account Settings
                                                </button>
                                                <button
                                                    type="button"
                                                    role="menuitem"
                                                    onClick={() => openPanel('sessions')}
                                                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-[#0E254B]"
                                                >
                                                    <Icon path={ICONS.shield} className="h-[18px] w-[18px] text-slate-400" />
                                                    Active Sessions
                                                </button>
                                                <InstallAppMenuItem />
                                            </div>

                                            <div className="border-t border-slate-100 p-1.5">
                                                <button
                                                    type="button"
                                                    role="menuitem"
                                                    onClick={handleSignOut}
                                                    disabled={signingOut}
                                                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                                                >
                                                    {signingOut ? (
                                                        <Spinner className="h-[18px] w-[18px]" label="Signing out" />
                                                    ) : (
                                                        <Icon path={ICONS.logout} className="h-[18px] w-[18px]" />
                                                    )}
                                                    {signingOut ? 'Signing out…' : 'Sign Out'}
                                                </button>
                                            </div>
                                        </div>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </header>

            <main id="panel-scroll" ref={scrollRef} className="min-h-0 w-full flex-1 overflow-y-auto overscroll-contain print:overflow-visible">
                <div key={pathname} className="page-enter w-full px-4 pb-[calc(env(safe-area-inset-bottom)+84px)] pt-6 sm:px-6 sm:pt-8 md:pb-10 lg:px-8">
                    <IosInstallHint className="mb-4" />
                    {!shownHeading.hideHeading && (shownHeading.title || shownHeading.subtitle) && (
                        <div className="mb-5 hidden print:hidden md:block sm:mb-7">
                            <h1 className="text-xl font-extrabold leading-tight tracking-tight text-[#0E254B] sm:text-2xl">{shownHeading.title}</h1>
                            {shownHeading.subtitle && <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-500">{shownHeading.subtitle}</p>}
                        </div>
                    )}
                    <PanelShellContext.Provider value={publishHeading}>{children}</PanelShellContext.Provider>
                </div>
            </main>

            <MobileBottomNav accent={accent} items={bottomItems} moreItems={sheetItems} />
            <Messaging />

            <SlideOver
                open={panel === 'notifications'}
                onClose={closePanel}
                title="Notifications"
                subtitle={role === 'student' ? 'Updates about your application and the NEAP Office.' : 'Announcements from the NEAP Office.'}
                footer={
                    unreadCount > 0 ? (
                        <button
                            type="button"
                            onClick={markAllRead}
                            className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-[12.5px] font-bold text-slate-600 transition-colors hover:bg-slate-50"
                        >
                            Mark all as read
                        </button>
                    ) : null
                }
            >
                <PushNotificationsCard className="mb-3" />
                {feed.all.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 text-center">
                        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                            <Icon path={ICONS.bell} className="h-6 w-6" />
                        </span>
                        <p className="mt-3 text-sm font-semibold text-slate-500">No updates yet</p>
                        <p className="mt-1 max-w-[240px] text-[12px] leading-relaxed text-slate-400">
                            Deadlines, document requests and announcements will appear here.
                        </p>
                    </div>
                ) : (
                    <ul className="space-y-1">
                        {feed.all.map((item) => {
                            const isUnread = !read.has(item.id);
                            const content = (
                                <div className={`flex gap-3 rounded-xl px-2.5 py-2.5 transition-colors ${isUnread ? 'bg-slate-50' : 'hover:bg-slate-50'}`}>
                                    <span
                                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                            NOTIFICATION_TONES[item.tone] ?? NOTIFICATION_TONES.info
                                        }`}
                                    >
                                        <Icon path={NOTIFICATION_ICONS[item.icon] ?? ICONS.info} className="h-4 w-4" />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-start gap-2">
                                            <p className={`flex-1 text-[12.5px] leading-snug ${isUnread ? 'font-bold text-[#0E254B]' : 'font-semibold text-slate-700'}`}>
                                                {item.title}
                                            </p>
                                            {isUnread && <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C92A2A]" />}
                                        </div>
                                        <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-slate-500">{item.body}</p>
                                        <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                                            {item.isAnnouncement ? 'Announcement · ' : ''}
                                            {formatDateTime(item.date)}
                                        </p>
                                    </div>
                                </div>
                            );
                            return (
                                <li key={item.id} onClick={() => markRead(item.id)} role="presentation">
                                    {item.link && role === 'student' ? (
                                        <Link to={item.link} className="block">
                                            {content}
                                        </Link>
                                    ) : (
                                        content
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </SlideOver>

            <SlideOver
                open={panel === 'profile'}
                onClose={closePanel}
                title="My Profile"
                subtitle={role === 'student' ? 'Your details on file with the NEAP Office.' : 'Your signed-in account details.'}
            >
                {role === 'student' ? (
                    <ProfileContent compact />
                ) : (
                    <div className="space-y-4">
                        <div className="rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
                            <AvatarUploader
                                name={fullName || profile?.full_name}
                                sizeClass="h-14 w-14"
                                roundedClass="rounded-2xl"
                                textClass="text-lg"
                                toneClass="bg-gradient-to-br from-[#0E254B] to-[#2C6BA8] font-extrabold text-white"
                            />
                            <div className="mt-3 min-w-0">
                                <p className="truncate text-base font-extrabold leading-tight text-[#0E254B]">{fullName || 'Account'}</p>
                                <p className="truncate text-[12px] text-slate-400">{profile?.email ?? user?.email}</p>
                                <span className="mt-1 inline-block rounded-full bg-[#0E254B]/[0.06] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0E254B]">
                                    {profile?.role ?? role ?? 'account'}
                                </span>
                            </div>
                        </div>

                        <div className="rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
                            {[
                                ['Full name', fullName || profile?.full_name],
                                ['Email address', profile?.email ?? user?.email],
                                ['Account role', profile?.role ?? role],
                                ['Student ID / LRN', profile?.student_id_no],
                            ].map(([label, value]) => (
                                <div key={label} className="flex flex-col gap-0.5 border-b border-slate-100 py-2.5 last:border-0">
                                    <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-400">{label}</span>
                                    <span className="break-all text-[13px] font-medium capitalize text-slate-700">{value || '—'}</span>
                                </div>
                            ))}
                        </div>

                        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5">
                            <Icon path={ICONS.info} className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                            <p className="text-xs leading-relaxed text-amber-700">
                                To update your name, LRN or email address, contact the NEAP Office at Municipal Hall, Santiago, Naujan.
                            </p>
                        </div>
                    </div>
                )}
            </SlideOver>

            <SlideOver
                open={panel === 'settings'}
                onClose={closePanel}
                title="Account Settings"
                subtitle="Your account details, password and security."
            >
                <SettingsContent stacked />
            </SlideOver>

            <SlideOver
                open={panel === 'sessions'}
                onClose={closePanel}
                title="Active Sessions"
                subtitle="Phones and computers currently signed in to your account."
            >
                <SessionsContent />
            </SlideOver>
        </div>
    );
}
