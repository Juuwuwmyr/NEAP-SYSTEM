import { useState } from 'react';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/data';
import { Icon, ICONS } from '@/components/icons';
import Avatar from '@/components/Avatar';
import { Field, FormError, PrimaryButton, Spinner, SuccessNote, TextInput } from '@/components/Form';

export function SettingsContent({ stacked = false }) {
    const { user, profile, fullName, signOut } = useAuth();
    const [form, setForm] = useState({ current: '', password: '', confirm: '' });
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [saving, setSaving] = useState(false);
    const [signingOut, setSigningOut] = useState(false);

    const onChange = (event) => {
        setForm((prev) => ({ ...prev, [event.target.name]: event.target.value }));
        setError('');
        setSuccess('');
    };

    const handleSignOut = async () => {
        if (signingOut) return;
        setSigningOut(true);
        try {
            await signOut();
        } finally {
            setSigningOut(false);
        }
    };

    const submit = async (event) => {
        event.preventDefault();
        setError('');
        setSuccess('');

        if (!form.current) {
            setError('Enter your current password to confirm the change.');
            return;
        }
        if (form.password.length < 8) {
            setError('Your new password must be at least 8 characters.');
            return;
        }
        if (form.password !== form.confirm) {
            setError('The new password and its confirmation do not match.');
            return;
        }

        setSaving(true);
        try {
            // Verify the current password by re-authenticating first.
            const { error: verifyError } = await supabase.auth.signInWithPassword({
                email: user.email,
                password: form.current,
            });
            if (verifyError) throw new Error('Your current password is incorrect.');

            const { error: updateError } = await supabase.auth.updateUser({ password: form.password });
            if (updateError) throw new Error(updateError.message);

            await logActivity({
                action: 'account.password.update',
                category: 'auth',
                description: 'Password changed from account settings.',
                subjectType: 'profile',
            });

            setSuccess('Your password has been updated.');
            setForm({ current: '', password: '', confirm: '' });
        } catch (submitError) {
            setError(submitError.message);
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className={`grid w-full grid-cols-1 items-start gap-4 sm:gap-5 ${stacked ? '' : 'lg:grid-cols-2'}`}>
                <div className="rounded-2xl border border-slate-200/70 bg-white p-6 shadow-sm">
                    <h3 className="mb-5 font-bold text-[#0E254B]">Account information</h3>

                    <div className="mb-5 flex items-center gap-4 border-b border-slate-100 pb-5">
                        <Avatar
                            url={profile?.avatar_url}
                            name={fullName || profile?.full_name}
                            className="h-12 w-12 shrink-0 rounded-2xl text-sm"
                            fallbackClassName="bg-gradient-to-br from-[#0E254B] to-[#2C6BA8] font-extrabold text-white"
                        />
                        <div className="min-w-0">
                            <p className="truncate font-bold text-[#0E254B]">{fullName || profile?.full_name || '—'}</p>
                            <p className="truncate text-xs text-slate-400">{profile?.email ?? user?.email}</p>
                        </div>
                    </div>

                    <div className="space-y-4">
                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-slate-400">Full name</p>
                            <p className="mt-1 text-sm font-medium text-slate-700">{fullName || profile?.full_name || '—'}</p>
                        </div>
                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-slate-400">Email address</p>
                            <p className="mt-1 break-all text-sm font-medium text-slate-700">{profile?.email ?? user?.email ?? '—'}</p>
                        </div>
                        {profile?.student_id_no && (
                            <div>
                                <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-slate-400">Student ID / LRN</p>
                                <p className="mt-1 font-mono text-sm font-medium text-slate-700">{profile.student_id_no}</p>
                            </div>
                        )}
                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-slate-400">Account role</p>
                            <p className="mt-1 text-sm font-medium capitalize text-slate-700">{profile?.role ?? 'student'}</p>
                        </div>
                    </div>

                    <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5">
                        <Icon path={ICONS.info} className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                        <p className="text-xs leading-relaxed text-amber-700">
                            To update your name, LRN or email address, contact the NEAP Office at Municipal Hall, Santiago, Naujan.
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={handleSignOut}
                        disabled={signingOut}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        {signingOut ? (
                            <Spinner className="h-4 w-4" label="Signing out" />
                        ) : (
                            <Icon path={ICONS.logout} className="h-4 w-4" />
                        )}
                        {signingOut ? 'Signing out…' : 'Sign out'}
                    </button>
                </div>

                <div className="rounded-2xl border border-slate-200/70 bg-white p-6 shadow-sm">
                    <div className="mb-5 flex items-start gap-3 border-b border-slate-100 pb-4">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0E254B]/[0.06] text-[#0E254B]">
                            <Icon path={ICONS.lock} className="h-[18px] w-[18px]" />
                        </span>
                        <div className="min-w-0">
                            <h3 className="font-bold text-[#0E254B]">Password &amp; security</h3>
                            <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
                                Change the password you use to sign in to your account.
                            </p>
                        </div>
                    </div>
                    <FormError>{error}</FormError>
                    {success && <div className="mb-4"><SuccessNote>{success}</SuccessNote></div>}

                    <form onSubmit={submit} className="space-y-4">
                        <Field label="Current password" required>
                            <TextInput type="password" name="current" value={form.current} onChange={onChange} autoComplete="current-password" />
                        </Field>
                        <Field label="New password" required hint="At least 8 characters">
                            <TextInput type="password" name="password" value={form.password} onChange={onChange} autoComplete="new-password" />
                        </Field>
                        <Field label="Confirm new password" required>
                            <TextInput type="password" name="confirm" value={form.confirm} onChange={onChange} autoComplete="new-password" />
                        </Field>
                        <div className="pt-1">
                            <PrimaryButton type="submit" busy={saving}>
                                Update password
                            </PrimaryButton>
                        </div>
                    </form>
                </div>
        </div>
    );
}

export default function Settings() {
    return (
        <StudentLayout title="Account Settings" subtitle="Your account details and password.">
            <SettingsContent />
        </StudentLayout>
    );
}
