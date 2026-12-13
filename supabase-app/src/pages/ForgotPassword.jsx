import { useState } from 'react';
import { Link } from 'react-router-dom';
import AuthShell from '@/components/AuthShell';
import { Field, FormError, PrimaryButton, SuccessNote, TextInput } from '@/components/Form';
import { useAuth } from '@/context/AuthContext';

export default function ForgotPassword() {
    const { requestPasswordReset } = useAuth();
    const [email, setEmail] = useState('');
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);

    const submit = async (event) => {
        event.preventDefault();
        setError('');
        setNotice('');
        if (!email.trim()) {
            setError('Enter the email address you registered with.');
            return;
        }

        setBusy(true);
        try {
            await requestPasswordReset(email);
            // Deliberately generic: this page must not reveal whether an email is registered.
            setNotice('If an account is registered with that address, a password reset link is on its way. Check your inbox and spam folder.');
            setEmail('');
        } catch (resetError) {
            setError(resetError.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <AuthShell
            title="Reset your password"
            subtitle="Enter your registered email address and we will send you a link to choose a new password."
            footer={<>Remembered it? <Link to="/" state={{ authModal: 'signin' }} className="font-bold text-[#0E254B] hover:underline">Back to sign in</Link></>}
        >
            <form onSubmit={submit} className="space-y-4">
                <FormError>{error}</FormError>
                <SuccessNote>{notice}</SuccessNote>

                <Field label="Email address" htmlFor="forgot-email" required>
                    <TextInput
                        id="forgot-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="you@example.com"
                    />
                </Field>

                <PrimaryButton type="submit" busy={busy} className="w-full py-3">
                    Email me a reset link
                </PrimaryButton>

                <p className="text-center text-[11px] leading-relaxed text-slate-400">
                    No email access? Visit the NEAP Office at the Municipal Hall, Santiago, Naujan, or ask any staff member to
                    reset your account.
                </p>
            </form>
        </AuthShell>
    );
}
