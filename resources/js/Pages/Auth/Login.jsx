import Checkbox from '@/Components/Checkbox';
import InputError from '@/Components/InputError';
import { Head, Link, useForm } from '@inertiajs/react';

export default function Login({ status, canResetPassword }) {
    const { data, setData, post, processing, errors, reset } = useForm({
        email: '',
        password: '',
        remember: false,
    });

    const submit = (e) => {
        e.preventDefault();
        post(route('login'), { onFinish: () => reset('password') });
    };

    return (
        <div className="min-h-screen bg-[#F4F6F9] flex" style={{ fontFamily: "'Inter', sans-serif" }}>
            <Head title="Sign In — E-NEAP" />

            {/* Left panel */}
            <div className="hidden lg:flex lg:w-1/2 bg-[#0E254B] flex-col justify-between p-12 relative overflow-hidden">
                {/* Background pattern */}
                <div className="absolute inset-0 opacity-10">
                    <svg width="100%" height="100%" viewBox="0 0 600 700" preserveAspectRatio="xMidYMid slice">
                        <polygon points="0,0 300,0 0,300" fill="#C92A2A" opacity="0.6"/>
                        <polygon points="600,700 300,700 600,400" fill="#C92A2A" opacity="0.4"/>
                        <polygon points="200,0 600,0 600,400 200,400" fill="white" opacity="0.03"/>
                    </svg>
                </div>
                {/* Logo */}
                <div className="relative z-10 flex items-center gap-3">
                    <img src="/images/logo.png" alt="E-NEAP" className="w-10 h-10 object-contain" />
                    <div>
                        <div className="font-extrabold text-white text-lg leading-tight">E-NEAP</div>
                        <div className="text-white/60 text-xs">Naujan Educational Assistance Program</div>
                    </div>
                </div>
                {/* Content */}
                <div className="relative z-10 space-y-6">
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#C92A2A]/20 border border-[#C92A2A]/30">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#C92A2A]"/>
                        <span className="text-white/80 text-xs font-semibold">AY 2026–2027 • Open Now</span>
                    </div>
                    <h2 className="text-white font-extrabold text-3xl leading-tight">
                        Your Education.<br/>Our Commitment.
                    </h2>
                    <p className="text-white/60 text-sm leading-relaxed max-w-sm">
                        Access your E-NEAP portal to submit requirements, track your application status, and receive real-time updates on your educational assistance.
                    </p>
                    {/* Stats */}
                    <div className="grid grid-cols-3 gap-4 pt-4">
                        {[
                            { v: '4,850+', l: 'Scholars' },
                            { v: '70', l: 'Barangays' },
                            { v: '48-Hr', l: 'Verification' },
                        ].map(s => (
                            <div key={s.l} className="bg-white/10 rounded-xl p-3 text-center">
                                <div className="text-white font-extrabold text-lg">{s.v}</div>
                                <div className="text-white/50 text-xs mt-0.5">{s.l}</div>
                            </div>
                        ))}
                    </div>
                </div>
                <div className="relative z-10 text-white/30 text-xs">
                    © 2026 Municipality of Naujan · Data Privacy Act Compliant
                </div>
            </div>

            {/* Right panel — form */}
            <div className="w-full lg:w-1/2 flex items-center justify-center p-6 sm:p-12">
                <div className="w-full max-w-md">
                    {/* Mobile logo */}
                    <div className="lg:hidden flex items-center gap-3 mb-8">
                        <img src="/images/logo.png" alt="E-NEAP" className="w-9 h-9 object-contain" />
                        <div>
                            <div className="font-extrabold text-[#0E254B] text-base leading-tight">E-NEAP</div>
                            <div className="text-slate-500 text-xs">Naujan Educational Assistance Program</div>
                        </div>
                    </div>

                    <div className="mb-8">
                        <h1 className="font-extrabold text-2xl text-[#0E254B]">Welcome back</h1>
                        <p className="text-slate-500 text-sm mt-1">Sign in to your E-NEAP applicant account</p>
                    </div>

                    {status && (
                        <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm font-medium">
                            {status}
                        </div>
                    )}

                    {/* Google button */}
                    <a
                        href="/auth/google"
                        className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl border-2 border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 transition-all text-sm font-semibold text-slate-700 mb-5 shadow-sm"
                    >
                        <svg className="w-5 h-5" viewBox="0 0 24 24">
                            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                        </svg>
                        Continue with Google
                    </a>

                    {/* Divider */}
                    <div className="flex items-center gap-3 mb-5">
                        <div className="flex-1 h-px bg-slate-200" />
                        <span className="text-xs text-slate-400 font-medium">or sign in with email</span>
                        <div className="flex-1 h-px bg-slate-200" />
                    </div>

                    <form onSubmit={submit} className="space-y-4">
                        <div>
                            <label className="block text-xs font-bold text-[#0E254B] mb-1.5">Email Address</label>
                            <input
                                type="email"
                                value={data.email}
                                onChange={e => setData('email', e.target.value)}
                                placeholder="applicant@email.com"
                                autoFocus
                                className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:border-[#0E254B] focus:ring-2 focus:ring-[#0E254B]/10 transition-all bg-white"
                            />
                            <InputError message={errors.email} className="mt-1.5" />
                        </div>

                        <div>
                            <div className="flex items-center justify-between mb-1.5">
                                <label className="block text-xs font-bold text-[#0E254B]">Password</label>
                                {canResetPassword && (
                                    <Link href={route('password.request')} className="text-xs text-[#C92A2A] font-medium hover:underline">
                                        Forgot password?
                                    </Link>
                                )}
                            </div>
                            <input
                                type="password"
                                value={data.password}
                                onChange={e => setData('password', e.target.value)}
                                placeholder="••••••••"
                                className="w-full px-4 py-3 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:border-[#0E254B] focus:ring-2 focus:ring-[#0E254B]/10 transition-all bg-white"
                            />
                            <InputError message={errors.password} className="mt-1.5" />
                        </div>

                        <div className="flex items-center gap-2">
                            <Checkbox
                                name="remember"
                                checked={data.remember}
                                onChange={e => setData('remember', e.target.checked)}
                                className="rounded"
                            />
                            <span className="text-sm text-slate-600">Remember me for 30 days</span>
                        </div>

                        <button
                            type="submit"
                            disabled={processing}
                            className="w-full py-3.5 rounded-xl bg-[#C92A2A] hover:bg-[#AD2121] text-white font-bold text-sm transition-all shadow-md disabled:opacity-60 cursor-pointer"
                        >
                            {processing ? 'Signing in…' : 'Sign In to Portal'}
                        </button>
                    </form>

                    <p className="text-center text-sm text-slate-500 mt-6">
                        Don't have an account?{' '}
                        <Link href={route('register')} className="text-[#C92A2A] font-semibold hover:underline">
                            Apply Now
                        </Link>
                    </p>

                    <p className="text-center text-xs text-slate-400 mt-4">
                        NEAP Staff?{' '}
                        <Link href={route('login')} className="text-[#0E254B] font-semibold hover:underline">
                            Staff Console →
                        </Link>
                    </p>
                </div>
            </div>
        </div>
    );
}
