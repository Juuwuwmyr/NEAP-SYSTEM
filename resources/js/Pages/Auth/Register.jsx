import AuthShell from '@/Components/AuthShell';
import {
    authFieldClass as fieldClass,
    authLabelClass as labelClass,
    EyeIcon,
    StrengthMeter,
} from '@/Components/AuthFormBits';
import InputError from '@/Components/InputError';
import { Head, Link, useForm } from '@inertiajs/react';
import { useState } from 'react';

export default function Register() {
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const { data, setData, post, processing, errors, reset } = useForm({
        name: '',
        student_id_no: '',
        email: '',
        password: '',
        password_confirmation: '',
    });

    const submit = (e) => {
        e.preventDefault();
        post(route('register'), {
            onFinish: () => reset('password', 'password_confirmation'),
        });
    };

    return (
        <>
            <Head title="Create Account — E-NEAP" />
            <AuthShell
                eyebrow="AY 2026–2027 · Deadline: Dec 31, 2026"
                headline={
                    <>
                        Start your
                        <br />
                        application <span className="text-[#F4B400]">today.</span>
                    </>
                }
                description="Create your E-NEAP account to complete the application online, then submit your requirements in person at the NEAP Office."
                points={[
                    'Accomplished Application Form',
                    'Certificate of Enrollment',
                    'Certificate of Residency',
                    'Latest Transcript of Records / Grades',
                ]}
                badge="Student registration"
                title="Create your account"
                subtitle="Use your real details — your Student ID / LRN is matched against NEAP records."
            >
                <form onSubmit={submit} className="space-y-4">
                    <div>
                        <label htmlFor="name" className={labelClass}>Full name</label>
                        <input
                            id="name"
                            type="text"
                            value={data.name}
                            onChange={(e) => setData('name', e.target.value)}
                            placeholder="Juan Dela Cruz"
                            autoComplete="name"
                            autoFocus
                            className={fieldClass}
                        />
                        <InputError message={errors.name} className="mt-1.5" />
                    </div>

                    <div>
                        <label htmlFor="student_id_no" className={labelClass}>Student ID / LRN</label>
                        <div className="relative">
                            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                                <svg className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 9h3.75M15 12h3.75M15 15h3.75M4.5 19.5h15a2.25 2.25 0 0 0 2.25-2.25V6.75A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25v10.5A2.25 2.25 0 0 0 4.5 19.5Zm6-10.125a1.875 1.875 0 1 1-3.75 0 1.875 1.875 0 0 1 3.75 0Zm1.294 6.336a6.721 6.721 0 0 1-3.17.789 6.721 6.721 0 0 1-3.168-.789 3.376 3.376 0 0 1 6.338 0Z" />
                                </svg>
                            </span>
                            <input
                                id="student_id_no"
                                type="text"
                                value={data.student_id_no}
                                onChange={(e) => setData('student_id_no', e.target.value.toUpperCase())}
                                placeholder="136401230001"
                                maxLength={20}
                                spellCheck={false}
                                autoComplete="off"
                                className={`${fieldClass} pl-11 font-mono tracking-wide`}
                            />
                        </div>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
                            Your 12-digit DepEd LRN or school-issued student number.
                        </p>
                        <InputError message={errors.student_id_no} className="mt-1.5" />
                    </div>

                    <div>
                        <label htmlFor="email" className={labelClass}>Email address</label>
                        <div className="relative">
                            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                                <svg className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75" />
                                </svg>
                            </span>
                            <input
                                id="email"
                                type="email"
                                value={data.email}
                                onChange={(e) => setData('email', e.target.value)}
                                placeholder="applicant@email.com"
                                autoComplete="email"
                                className={`${fieldClass} pl-11`}
                            />
                        </div>
                        <InputError message={errors.email} className="mt-1.5" />
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                            <label htmlFor="password" className={labelClass}>Password</label>
                            <div className="relative">
                                <input
                                    id="password"
                                    type={showPassword ? 'text' : 'password'}
                                    value={data.password}
                                    onChange={(e) => setData('password', e.target.value)}
                                    placeholder="Min. 8 characters"
                                    autoComplete="new-password"
                                    className={`${fieldClass} pr-11`}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword((v) => !v)}
                                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                                >
                                    <EyeIcon open={showPassword} />
                                </button>
                            </div>
                            <InputError message={errors.password} className="mt-1.5" />
                        </div>
                        <div>
                            <label htmlFor="password_confirmation" className={labelClass}>Confirm password</label>
                            <div className="relative">
                                <input
                                    id="password_confirmation"
                                    type={showConfirm ? 'text' : 'password'}
                                    value={data.password_confirmation}
                                    onChange={(e) => setData('password_confirmation', e.target.value)}
                                    placeholder="Repeat password"
                                    autoComplete="new-password"
                                    className={`${fieldClass} pr-11`}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowConfirm((v) => !v)}
                                    aria-label={showConfirm ? 'Hide password' : 'Show password'}
                                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                                >
                                    <EyeIcon open={showConfirm} />
                                </button>
                            </div>
                            <InputError message={errors.password_confirmation} className="mt-1.5" />
                        </div>
                    </div>

                    <StrengthMeter password={data.password} />

                    <p className="text-[11px] leading-relaxed text-slate-400">
                        By registering, you agree to the E-NEAP Terms of Service and consent to the collection of your data under the Data Privacy Act (RA 10173).
                    </p>

                    <button
                        type="submit"
                        disabled={processing}
                        className="group flex w-full items-center justify-center gap-2 rounded-xl bg-[#C92A2A] px-4 py-3.5 text-sm font-bold text-white shadow-[0_12px_28px_-12px_rgba(201,42,42,0.75)] transition hover:bg-[#AD2121] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        {processing ? 'Creating account…' : 'Create account & apply'}
                        {!processing && (
                            <svg className="h-4 w-4 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
                            </svg>
                        )}
                    </button>
                </form>

                <p className="mt-6 text-center text-sm text-slate-500">
                    Already have an account?{' '}
                    <Link href={route('login')} className="font-bold text-[#C92A2A] hover:underline">
                        Sign in
                    </Link>
                </p>
            </AuthShell>
        </>
    );
}
