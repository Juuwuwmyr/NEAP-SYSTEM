import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthShell from '@/components/AuthShell';
import { Field, FormError, PrimaryButton, TextInput } from '@/components/Form';
import { BrandLogo } from '@/components/icons';
import { useAuth } from '@/context/AuthContext';
import { logActivity } from '@/lib/data';
import { supabase } from '@/lib/supabase';

export default function ResetPassword() {
    const { session, loading, accountDisabled, passwordRecovery, updatePassword, signOut } = useAuth();
    const navigate = useNavigate();
    const [form, setForm] = useState({ current: '', password: '', confirm: '' });
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const update = (key) => (event) => setForm((previous) => ({ ...previous, [key]: event.target.value }));

    const submit = async (event) => {
        event.preventDefault();
        setError('');

        if (!passwordRecovery && !form.current) {
            setError('Enter your current password to confirm the change.');
            return;
        }
        if (form.password.length < 8) {
            setError('Choose a password with at least 8 characters.');
            return;
        }
        if (form.password !== form.confirm) {
            setError('The two passwords do not match.');
            return;
        }

        setBusy(true);
        try {
            if (!passwordRecovery) {
                // Signed-in visitor (or staff/admin who has no Settings page):
                // verify the current password before replacing it.
                const { error: verifyError } = await supabase.auth.signInWithPassword({
                    email: session.user.email,
                    password: form.current,
                });
                if (verifyError) throw new Error('Your current password is incorrect.');
            }

            await updatePassword(form.password);
            await logActivity({
                action: passwordRecovery ? 'auth.password.reset' : 'account.password.update',
                category: 'auth',
                description: passwordRecovery
                    ? 'Password reset completed from an email link.'
                    : 'Password changed from the account security page.',
                subjectType: 'user',
            }).catch(() => {});
            await signOut();
            navigate('/', {
                replace: true,
                state: {
                    authModal: 'signin',
                    notice: 'Your password has been updated. Sign in with your new password.',
                },
            });
        } catch (resetError) {
            setError(resetError.message);
        } finally {
            setBusy(false);
        }
    };

    if (loading) {
        return (
            <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#F4F6F9]">
                <BrandLogo className="h-12 w-12 animate-pulse" />
                <p className="text-sm font-semibold text-slate-500">Checking your reset link…</p>
            </div>
        );
    }

    if (accountDisabled) {
        return (
            <AuthShell title="Account deactivated" subtitle="This account can no longer be used.">
                <p className="text-sm leading-relaxed text-slate-500">
                    This account has been deactivated by the NEAP administrator. Please contact the NEAP Office at the Municipal
                    Hall, Santiago, Naujan.
                </p>
            </AuthShell>
        );
    }

    if (!session) {
        return (
            <AuthShell
                title="Reset link expired"
                subtitle="This password reset link is no longer valid."
                footer={<>Need a new one? <Link to="/forgot-password" className="font-bold text-[#0E254B] hover:underline">Request another link</Link></>}
            >
                <div className="space-y-4">
                    <p className="text-sm leading-relaxed text-slate-500">
                        Reset links can only be used once and expire after a short time. Request a fresh link, or visit the NEAP
                        Office if you no longer have access to your email address.
                    </p>
                    <Link
                        to="/forgot-password"
                        className="inline-flex w-full items-center justify-center rounded-xl bg-[#0E254B] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-[#143D73]"
                    >
                        Request a new reset link
                    </Link>
                </div>
            </AuthShell>
        );
    }

    return (
        <AuthShell
            title={passwordRecovery ? 'Choose a new password' : 'Change your password'}
            subtitle={
                passwordRecovery
                    ? 'Your reset link was accepted. Pick a new password for your account.'
                    : `Signed in as ${session.user.email ?? 'your account'}. Enter your current password to set a new one.`
            }
            footer={<>Changed your mind? <Link to="/" state={{ authModal: 'signin' }} className="font-bold text-[#0E254B] hover:underline">Back to sign in</Link></>}
        >
            <form onSubmit={submit} className="space-y-4">
                <FormError>{error}</FormError>

                {!passwordRecovery && (
                    <Field label="Current password" htmlFor="reset-current" required>
                        <TextInput
                            id="reset-current"
                            type="password"
                            autoComplete="current-password"
                            required
                            value={form.current}
                            onChange={update('current')}
                            placeholder="Your current password"
                        />
                    </Field>
                )}

                <Field label="New password" htmlFor="reset-password" required hint="At least 8 characters">
                    <TextInput
                        id="reset-password"
                        type="password"
                        autoComplete="new-password"
                        required
                        value={form.password}
                        onChange={update('password')}
                        placeholder="Enter a new password"
                    />
                </Field>

                <Field label="Confirm new password" htmlFor="reset-confirm" required>
                    <TextInput
                        id="reset-confirm"
                        type="password"
                        autoComplete="new-password"
                        required
                        value={form.confirm}
                        onChange={update('confirm')}
                        placeholder="Repeat the new password"
                    />
                </Field>

                <PrimaryButton type="submit" busy={busy} className="w-full py-3">
                    Save new password
                </PrimaryButton>

                <p className="text-center text-[11px] leading-relaxed text-slate-400">
                    You will be signed out and asked to sign in again with the new password.
                </p>
            </form>
        </AuthShell>
    );
}
