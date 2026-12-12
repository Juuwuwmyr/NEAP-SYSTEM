import PublicNav from '@/Components/PublicNav';
import { Link } from '@inertiajs/react';

export default function GuestLayout({ children }) {
    return (
        <div
            className="relative min-h-screen overflow-hidden bg-[#EEF2F7]"
            style={{ fontFamily: "'Inter', sans-serif" }}
        >
            <PublicNav />

            <div className="pointer-events-none absolute inset-0 overflow-hidden">
                <div className="absolute -left-32 top-24 h-96 w-96 rounded-full bg-[#0E254B]/[0.07] blur-3xl" />
                <div className="absolute -right-24 bottom-0 h-[28rem] w-[28rem] rounded-full bg-[#C92A2A]/[0.06] blur-3xl" />
                <div className="absolute left-1/2 top-0 h-72 w-72 -translate-x-1/2 rounded-full bg-[#F4B400]/10 blur-3xl" />
            </div>

            <main className="relative flex min-h-screen items-center justify-center px-4 pb-10 pt-24 sm:px-6 sm:pt-28">
                <div className="w-full max-w-md rounded-3xl border border-white/70 bg-white px-6 py-7 shadow-[0_30px_80px_-30px_rgba(14,37,75,0.45)] sm:px-8 sm:py-8">
                    <Link href="/" className="mb-6 flex items-center gap-3">
                        <img src="/images/logo.png" alt="E-NEAP" className="h-10 w-10 object-contain" />
                        <div>
                            <div className="text-base font-extrabold leading-tight text-[#0E254B]">E-NEAP</div>
                            <div className="text-[11px] text-slate-500">Naujan Educational Assistance Program</div>
                        </div>
                    </Link>

                    <div className="text-sm text-slate-600">{children}</div>

                    <p className="mt-6 border-t border-slate-100 pt-4 text-center text-[11px] text-slate-400">
                        © 2026 Municipality of Naujan · Data Privacy Act Compliant
                    </p>
                </div>
            </main>
        </div>
    );
}
