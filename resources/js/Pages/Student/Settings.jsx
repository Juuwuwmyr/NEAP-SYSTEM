import { useState } from 'react';
import { router } from '@inertiajs/react';
import StudentLayout from '@/Layouts/StudentLayout';

const inputClass = (hasError) => `w-full border rounded-xl px-3.5 py-2.5 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 transition ${
    hasError
        ? 'border-red-400 focus:border-red-400 focus:ring-red-200/60'
        : 'border-slate-300 focus:border-[#0E254B] focus:ring-[#0E254B]/15'
}`;

export default function Settings({ auth }) {
    const user = auth?.user;
    const [form, setForm]     = useState({ current_password: '', password: '', password_confirmation: '' });
    const [errors, setErrors] = useState({});
    const [success, setSuccess] = useState(false);
    const [saving, setSaving]   = useState(false);

    const handleChange = (e) => {
        setForm({ ...form, [e.target.name]: e.target.value });
        setErrors({ ...errors, [e.target.name]: null });
        setSuccess(false);
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        setSaving(true);
        setErrors({});
        router.put(route('password.update'), form, {
            onSuccess: () => {
                setSuccess(true);
                setForm({ current_password: '', password: '', password_confirmation: '' });
            },
            onError: (err) => {
                setErrors(err);
            },
            onFinish: () => setSaving(false),
        });
    };

    const initials = (user?.name ?? 'S').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();

    return (
        <StudentLayout
            title="Account Settings"
            subtitle="Your account details and password."
            auth={auth}
        >
            <div className="w-full space-y-5">

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 items-start">

                    {/* Account Info */}
                    <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/70">
                        <h3 className="font-bold text-[#0E254B] mb-5">Account Information</h3>

                        <div className="flex items-center gap-4 pb-5 mb-5 border-b border-slate-100">
                            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#0E254B] to-[#2C6BA8] flex items-center justify-center shrink-0">
                                <span className="text-white text-sm font-extrabold">{initials}</span>
                            </div>
                            <div className="min-w-0">
                                <p className="font-bold text-[#0E254B] truncate">{user?.name ?? '—'}</p>
                                <p className="text-xs text-slate-400 truncate">{user?.email ?? '—'}</p>
                            </div>
                        </div>

                        <div className="space-y-4">
                            <div>
                                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-[0.1em]">Full Name</label>
                                <p className="text-sm text-slate-700 mt-1 font-medium">{user?.name ?? '—'}</p>
                            </div>
                            <div>
                                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-[0.1em]">Email Address</label>
                                <p className="text-sm text-slate-700 mt-1 font-medium break-all">{user?.email ?? '—'}</p>
                            </div>
                        </div>

                        <div className="mt-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5">
                            <svg className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" />
                            </svg>
                            <p className="text-xs text-amber-700 leading-relaxed">
                                To update your name or email address, please contact the NEAP Office directly at Municipal Hall, Santiago, Naujan.
                            </p>
                        </div>
                    </div>

                    {/* Change Password */}
                    <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/70">
                        <h3 className="font-bold text-[#0E254B] mb-5">Change Password</h3>

                        {success && (
                            <div className="mb-4 p-3 rounded-xl bg-green-50 border border-green-200">
                                <p className="text-sm text-green-700 font-medium">Password updated successfully!</p>
                            </div>
                        )}

                        <form onSubmit={handleSubmit} className="space-y-4">
                            {[
                                { name: 'current_password', label: 'Current Password' },
                                { name: 'password', label: 'New Password' },
                                { name: 'password_confirmation', label: 'Confirm New Password' },
                            ].map((f) => (
                                <div key={f.name}>
                                    <label className="text-[11px] font-bold text-slate-500 uppercase tracking-[0.08em] block mb-1.5">{f.label}</label>
                                    <input
                                        type="password"
                                        name={f.name}
                                        value={form[f.name]}
                                        onChange={handleChange}
                                        className={inputClass(errors[f.name])}
                                    />
                                    {errors[f.name] && (
                                        <p className="text-xs text-red-500 mt-1">{errors[f.name]}</p>
                                    )}
                                </div>
                            ))}

                            <div className="pt-1">
                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="px-6 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-bold hover:bg-[#143D73] disabled:opacity-60 transition-colors"
                                >
                                    {saving ? 'Updating…' : 'Update Password'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>

            </div>
        </StudentLayout>
    );
}
