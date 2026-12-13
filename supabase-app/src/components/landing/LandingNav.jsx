import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { homePathFor } from '@/lib/roles';
import { InstallAppButton } from '@/components/InstallApp';

const LINKS = [
    { label: 'About',        id: 'about' },
    { label: 'Benefits',     id: 'benefits' },
    { label: 'How It Works', id: 'how-it-works' },
    { label: 'Requirements', id: 'requirements' },
    { label: 'FAQs',         id: 'faqs' },
];

const ACTION_CLASS = {
    signIn: 'rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-[13px] font-semibold text-[#0E254B] transition-colors hover:border-[#0E254B] hover:bg-slate-50',
    apply: 'rounded-lg bg-[#C92A2A] px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#AD2121]',
    signInMobile: 'rounded-lg border border-slate-300 py-2.5 text-center text-sm font-semibold text-[#0E254B]',
    applyMobile: 'rounded-lg bg-[#C92A2A] py-2.5 text-center text-sm font-semibold text-white',
};

export default function LandingNav({ onSignIn = null, onApply = null }) {
    const { session, role } = useAuth();
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(null);

    useEffect(() => {
        const onScroll = () => {
            let current = null;
            for (const link of LINKS) {
                const el = document.getElementById(link.id);
                if (el && el.getBoundingClientRect().top <= 150) current = link.id;
            }
            setActive(current);
        };

        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    useEffect(() => {
        const onKey = (e) => {
            if (e.key === 'Escape') setOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    // A signed-in visitor always returns to the panel that owns their role;
    // when the role is still loading the landing guard resolves it for us.
    const dashboardHref = role ? homePathFor(role) : '/';

    return (
        <div className="fixed inset-x-0 top-0 z-50 px-3 sm:px-5 lg:px-8 pt-3">
            <div className="mx-auto max-w-[1320px] rounded-2xl border border-slate-200/90 bg-white/95 shadow-[0_12px_40px_-14px_rgba(9,26,54,0.35)] backdrop-blur-md">

                {/* Top row */}
                <div className="flex h-[62px] items-center justify-between gap-4 px-4 sm:px-6">

                    {/* Brand */}
                    <Link to="/" className="flex items-center gap-3 shrink-0" onClick={() => setOpen(false)}>
                        <img src="/images/logo.png" alt="E-NEAP Logo" className="h-10 w-10 object-contain" />
                        <div className="leading-tight">
                            <div className="flex items-center gap-2">
                                <div className="text-[17px] font-extrabold tracking-tight text-[#0E254B]">E-NEAP</div>
                                <span className="rounded-full bg-[#F4B400]/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-[#8a5a00] ring-1 ring-[#F4B400]/40">
                                    Beta Test
                                </span>
                            </div>
                            <div className="hidden text-[10.5px] font-medium text-slate-500 sm:block">Naujan Educational Assistance Program</div>
                        </div>
                    </Link>

                    {/* Desktop links */}
                    <nav className="hidden lg:flex items-center gap-1">
                        {LINKS.map((link) => {
                            const isActive = active === link.id;
                            return (
                                <a
                                    key={link.id}
                                    href={`#${link.id}`}
                                    className={`relative rounded-lg px-3.5 py-2 text-[13.5px] transition-colors ${
                                        isActive
                                            ? 'font-bold text-[#0E254B]'
                                            : 'font-medium text-slate-600 hover:bg-slate-50 hover:text-[#0E254B]'
                                    }`}
                                >
                                    {link.label}
                                    {isActive && (
                                        <span className="absolute inset-x-3.5 -bottom-0.5 h-[2.5px] rounded-full bg-[#F4B400]" />
                                    )}
                                </a>
                            );
                        })}
                    </nav>

                    {/* Actions */}
                    <div className="hidden sm:flex items-center gap-2.5 shrink-0">
                        <InstallAppButton
                            className="hidden items-center gap-1.5 rounded-lg border border-[#0E254B]/20 px-3.5 py-2.5 text-[13px] font-semibold text-[#0E254B] transition-colors hover:bg-slate-50 md:inline-flex"
                            label="Install"
                        />
                        {session ? (
                            <Link
                                to={dashboardHref}
                                className="rounded-lg bg-[#0E254B] px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#103B70]"
                            >
                                Go to Dashboard
                            </Link>
                        ) : (
                            <>
                                {onSignIn ? (
                                    <button type="button" onClick={onSignIn} className={ACTION_CLASS.signIn}>
                                        Sign In
                                    </button>
                                ) : (
                                    <Link to="/" state={{ authModal: 'signin' }} className={ACTION_CLASS.signIn}>
                                        Sign In
                                    </Link>
                                )}
                                {onApply ? (
                                    <button type="button" onClick={onApply} className={ACTION_CLASS.apply}>
                                        Apply Now
                                    </button>
                                ) : (
                                    <Link to="/register" className={ACTION_CLASS.apply}>
                                        Apply Now
                                    </Link>
                                )}
                            </>
                        )}
                    </div>

                    {/* Mobile toggle */}
                    <button
                        type="button"
                        onClick={() => setOpen((v) => !v)}
                        aria-label="Toggle navigation"
                        aria-expanded={open}
                        className="lg:hidden rounded-lg p-2 text-[#0E254B] hover:bg-slate-100"
                    >
                        {open ? (
                            <svg className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                            </svg>
                        ) : (
                            <svg className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
                            </svg>
                        )}
                    </button>
                </div>

                {/* Mobile panel */}
                {open && (
                    <div className="lg:hidden border-t border-slate-100 px-3 py-3">
                        <div className="space-y-1">
                            {LINKS.map((link) => (
                                <a
                                    key={link.id}
                                    href={`#${link.id}`}
                                    onClick={() => setOpen(false)}
                                    className={`block rounded-lg px-3 py-2.5 text-sm font-medium ${
                                        active === link.id
                                            ? 'bg-[#0E254B] text-white'
                                            : 'text-slate-700 hover:bg-slate-50'
                                    }`}
                                >
                                    {link.label}
                                </a>
                            ))}
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
                            <InstallAppButton
                                onClick={() => setOpen(false)}
                                className="col-span-2 flex items-center justify-center gap-2 rounded-lg border border-[#0E254B]/20 px-4 py-2.5 text-sm font-semibold text-[#0E254B] transition-colors hover:bg-slate-50"
                                label="Install App"
                            />
                            {session ? (
                                <Link to={dashboardHref} className="col-span-2 rounded-lg bg-[#0E254B] py-2.5 text-center text-sm font-semibold text-white">
                                    Go to Dashboard
                                </Link>
                            ) : (
                                <>
                                    {onSignIn ? (
                                        <button type="button" onClick={() => { setOpen(false); onSignIn(); }} className={ACTION_CLASS.signInMobile}>
                                            Sign In
                                        </button>
                                    ) : (
                                        <Link to="/" state={{ authModal: 'signin' }} className={ACTION_CLASS.signInMobile}>
                                            Sign In
                                        </Link>
                                    )}
                                    {onApply ? (
                                        <button type="button" onClick={() => { setOpen(false); onApply(); }} className={ACTION_CLASS.applyMobile}>
                                            Apply Now
                                        </button>
                                    ) : (
                                        <Link to="/register" className={ACTION_CLASS.applyMobile}>
                                            Apply Now
                                        </Link>
                                    )}
                                </>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
