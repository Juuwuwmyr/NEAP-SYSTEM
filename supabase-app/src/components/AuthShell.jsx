import { Link } from 'react-router-dom';
import { BrandLogo } from './icons';

export default function AuthShell({ title, subtitle, children, footer }) {
    return (
        <div className="flex min-h-screen bg-[#F4F6F9]">
            <div className="hidden w-1/2 flex-col justify-between bg-[#0E254B] p-10 text-white lg:flex xl:p-14">
                <Link to="/" className="flex items-center gap-3">
                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 p-1.5 ring-1 ring-white/20">
                        <BrandLogo className="h-8 w-8" />
                    </span>
                    <div>
                        <p className="text-base font-extrabold leading-tight">E-NEAP</p>
                        <p className="text-[11px] text-white/50">Naujan Scholarship Portal</p>
                    </div>
                </Link>

                <div className="max-w-md">
                    <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/40">Naujan Educational Assistance Program</p>
                    <h2 className="mt-4 text-3xl font-extrabold leading-tight xl:text-4xl">
                        Your scholarship journey, all in one place.
                    </h2>
                    <p className="mt-4 text-sm leading-relaxed text-white/60">
                        Apply for the NEAP scholarship, capture your requirements securely with your camera, and follow
                        every step of your application from submission to approval.
                    </p>
                    <div className="mt-8 space-y-3">
                        {['Secure camera-only document capture', 'Real-time application tracking', 'Direct verification by NEAP Staff'].map((line) => (
                            <div key={line} className="flex items-center gap-2.5 text-sm text-white/70">
                                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-400/20 text-emerald-300">
                                    <svg className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                    </svg>
                                </span>
                                {line}
                            </div>
                        ))}
                    </div>
                </div>

                <p className="text-[11px] leading-relaxed text-white/30">
                    Municipality of Naujan, Oriental Mindoro · NEAP Office, Municipal Hall, Santiago
                </p>
            </div>

            <div className="flex w-full items-center justify-center px-4 py-10 lg:w-1/2">
                <div className="w-full max-w-md">
                    <Link to="/" className="mb-8 flex items-center gap-2.5 lg:hidden">
                        <BrandLogo className="h-10 w-10" />
                        <div className="leading-tight">
                            <p className="text-sm font-extrabold text-[#0E254B]">E-NEAP</p>
                            <p className="text-[11px] text-slate-400">Naujan Scholarship Portal</p>
                        </div>
                    </Link>

                    <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
                        <h1 className="text-xl font-extrabold text-[#0E254B]">{title}</h1>
                        {subtitle && <p className="mt-1.5 text-sm leading-relaxed text-slate-500">{subtitle}</p>}
                        <div className="mt-6">{children}</div>
                    </div>

                    {footer && <div className="mt-4 text-center text-sm text-slate-500">{footer}</div>}

                    <p className="mt-6 text-center text-[11px] leading-relaxed text-slate-400">
                        <Link to="/" className="font-semibold text-slate-500 hover:text-[#0E254B]">← Back to the public page</Link>
                    </p>
                </div>
            </div>
        </div>
    );
}
