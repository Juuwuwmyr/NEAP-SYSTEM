import AuthShell from '@/Components/AuthShell';
import {
    authFieldClass as fieldClass,
    authLabelClass as labelClass,
    EyeIcon,
    LockIcon,
    MailIcon,
} from '@/Components/AuthFormBits';
import Checkbox from '@/Components/Checkbox';
import InputError from '@/Components/InputError';
import { Head, Link, useForm } from '@inertiajs/react';
import { useState } from 'react';

export default function Login({ status, canResetPassword }) {
    const [showPassword, setShowPassword] = useState(false);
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
        <>
            <Head title="Sign In — E-NEAP" />
            <AuthShell
                eyebrow="AY 2026–2027 · Applications open"
                headline={
                    <>
                        Your education.
                        <br />
                        <span className="text-[#F4B400]">Our commitment.</span>
                    </>
                }
                description="Sign in to track your application, review the requirements recorded at the NEAP Office, and stay updated on your educational assistance."
                stats={[
                    { value: '₱2,500', label: 'College / sem' },
                    { value: '₱2,000', label: 'SHS / sem' },
                    { value: '8', label: 'Requirements' },
                ]}
                badge="Secure sign-in"
                title="Welcome back"
                subtitle="Enter your account details to continue to your portal."
            >
                {status && (
                    <div className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm font-medium text-emerald-700">
                        <svg className="mt-0.5 h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m9 12.75 2.25 2.25 3.75-3.75m-3-7.036A11.96 11.96 0 0 1 3.598 6 12 12 0 0 0 3 9.75c0 5.592 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.57-.598-3.75h-.152c-3.196 0-6.1-1.25-8.25-3.286Z" />
                        </svg>
                        {status}
                    </div>
                )}

                <form onSubmit={submit} className="space-y-4">
                    <div>
                        <label htmlFor="email" className={labelClass}>Email address</label>
                        <div className="relative">
                            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                                <MailIcon />
                            </span>
                            <input
                                id="email"
                                type="email"
                                value={data.email}
                                onChange={(e) => setData('email', e.target.value)}
                                placeholder="applicant@email.com"
                                autoComplete="email"
                                autoFocus
                                className={`${fieldClass} pl-11`}
                            />
                        </div>
                        <InputError message={errors.email} className="mt-1.5" />
                    </div>

                    <div>
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                            <label htmlFor="password" className={`${labelClass} mb-0`}>Password</label>
                            {canResetPassword && (
                                <Link
                                    href={route('password.request')}
                                    className="text-xs font-semibold text-[#C92A2A] hover:underline"
                                >
                                    Forgot password?
                                </Link>
                            )}
                        </div>
                        <div className="relative">
                            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                                <LockIcon />
                            </span>
                            <input
                                id="password"
                                type={showPassword ? 'text' : 'password'}
                                value={data.password}
                                onChange={(e) => setData('password', e.target.value)}
                                placeholder="Enter your password"
                                autoComplete="current-password"
                                className={`${fieldClass} pl-11 pr-12`}
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword((v) => !v)}
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                            >
                                <EyeIcon open={showPassword} />
                            </button>
                        </div>
                        <InputError message={errors.password} className="mt-1.5" />
                    </div>

                    <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-600">
                        <Checkbox
                            name="remember"
                            checked={data.remember}
                            onChange={(e) => setData('remember', e.target.checked)}
                            className="rounded"
                        />
                        Keep me signed in for 30 days
                    </label>

                    <button
                        type="submit"
                        disabled={processing}
                        className="group flex w-full items-center justify-center gap-2 rounded-xl bg-[#C92A2A] px-4 py-3.5 text-sm font-bold text-white shadow-[0_12px_28px_-12px_rgba(201,42,42,0.75)] transition hover:bg-[#AD2121] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        {processing ? 'Signing in…' : 'Sign in to portal'}
                        {!processing && (
                            <svg className="h-4 w-4 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                            </svg>
                        )}
                    </button>
                </form>

                <p className="mt-6 text-center text-sm text-slate-500">
                    New applicant?{' '}
                    <Link href={route('register')} className="font-bold text-[#C92A2A] hover:underline">
                        Create an account
                    </Link>
                </p>
            </AuthShell>
        </>
    );
}
