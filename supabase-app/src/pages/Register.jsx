import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthShell from '@/components/AuthShell';
import { Field, FormError, PrimaryButton, SuccessNote, TextInput } from '@/components/Form';
import { useAuth } from '@/context/AuthContext';
import { homePathFor } from '@/lib/roles';

export default function Register() {
    const { signUp } = useAuth();
    const navigate = useNavigate();
    const [form, setForm] = useState({ fullName: '', studentIdNo: '', email: '', password: '', confirmation: '' });
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);

    const update = (key) => (event) => setForm((previous) => ({ ...previous, [key]: event.target.value }));

    const submit = async (event) => {
        event.preventDefault();
        setError('');
        setNotice('');

        if (form.password.length < 8) {
            setError('Choose a password with at least 8 characters.');
            return;
        }
        if (form.password !== form.confirmation) {
            setError('The passwords do not match.');
            return;
        }

        setBusy(true);
        try {
            const result = await signUp({
                fullName: form.fullName,
                studentIdNo: form.studentIdNo,
                email: form.email,
                password: form.password,
            });

            if (result.needsConfirmation) {
                setNotice('Account created. Open the confirmation link we emailed you, then sign in. If the email has not arrived after an hour, do not register again — contact the NEAP Office to activate your account.');
                return;
            }
            navigate(homePathFor(result.profile?.role), { replace: true });
        } catch (signUpError) {
            setError(signUpError.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <AuthShell
            title="Create your applicant account"
            subtitle="Register with your full name, Student ID / LRN and email address."
            footer={<>Already registered? <Link to="/" state={{ authModal: 'signin' }} className="font-bold text-[#0E254B] hover:underline">Sign in</Link></>}
        >
            <form onSubmit={submit} className="space-y-4">
                <FormError>{error}</FormError>
                <SuccessNote>{notice}</SuccessNote>

                <Field label="Full name" htmlFor="reg-name" required>
                    <TextInput id="reg-name" required value={form.fullName} onChange={update('fullName')} placeholder="Juan Dela Cruz" autoComplete="name" />
                </Field>

                <Field label="Student ID / LRN" htmlFor="reg-lrn" required hint="Must be unique">
                    <TextInput id="reg-lrn" required value={form.studentIdNo} onChange={update('studentIdNo')} placeholder="e.g. 109876543210" inputMode="numeric" />
                </Field>

                <Field label="Email address" htmlFor="reg-email" required>
                    <TextInput id="reg-email" type="email" required value={form.email} onChange={update('email')} placeholder="you@example.com" autoComplete="email" />
                </Field>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="Password" htmlFor="reg-password" required hint="Min. 8 characters">
                        <TextInput id="reg-password" type="password" required value={form.password} onChange={update('password')} autoComplete="new-password" />
                    </Field>
                    <Field label="Confirm password" htmlFor="reg-confirm" required>
                        <TextInput id="reg-confirm" type="password" required value={form.confirmation} onChange={update('confirmation')} autoComplete="new-password" />
                    </Field>
                </div>

                <PrimaryButton type="submit" busy={busy} className="w-full py-3">
                    Create account
                </PrimaryButton>

                <p className="text-center text-[11px] leading-relaxed text-slate-400">
                    One account per student. Duplicate Student IDs / LRNs are rejected. Your email address may need confirmation before first sign-in.
                </p>
            </form>
        </AuthShell>
    );
}
