import { useState } from 'react';
import { router } from '@inertiajs/react';
import StudentLayout from '@/Layouts/StudentLayout';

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

    return (
        <StudentLayout title="Account Settings" auth={auth}>
            <div className="max-w-2xl space-y-5">

                {/* Account Info */}
                <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
                    <h3 className="font-bold text-[#0E254B] mb-4">Account Information</h3>
                    <div className="space-y-3">
                        <div>
                            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Full Name</label>
                            <p className="text-sm text-slate-700 mt-1 font-medium">{user?.name ?? '—'}</p>
                        </div>
                        <div>
                            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Email Address</label>
                            <p className="text-sm text-slate-700 mt-1 font-medium">{user?.email ?? '—'}</p>
                        </div>
                    </div>
                    <div className="mt-4 p-3 rounded-xl bg-amber-50 border border-amber-200">
                        <p className="text-xs text-amber-700">
                            To update your name or email address, please contact the NEAP Office directly at Municipal Hall, Santiago, Naujan.
                        </p>
                    </div>
                </div>

                {/* Change Password */}
                <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100">
                    <h3 className="font-bold text-[#0E254B] mb-4">Change Password</h3>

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
                                <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">{f.label}</label>
                                <input
                                    type="password"
                                    name={f.name}
                                    value={form[f.name]}
                                    onChange={handleChange}
                                    className={`w-full border rounded-lg px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0E254B]/30 ${
                                        errors[f.name] ? 'border-red-400' : 'border-slate-200'
                                    }`}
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
                                className="px-6 py-2.5 rounded-xl bg-[#0E254B] text-white text-sm font-semibold hover:bg-[#1a3a6b] disabled:opacity-60 transition-colors"
                            >
                                {saving ? 'Updating…' : 'Update Password'}
                            </button>
                        </div>
                    </form>
                </div>

            </div>
        </StudentLayout>
    );
}
