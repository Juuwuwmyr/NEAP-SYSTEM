import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthShell from '@/components/AuthShell';
import { Field, FormError, PrimaryButton, TextInput } from '@/components/Form';
import { useAuth } from '@/context/AuthContext';

export default function Login() {
    const { signIn } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const submit = async (event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        try {
            const profile = await signIn(email, password);
            const requested = location.state?.from;
            const home = profile?.role === 'admin' ? '/admin' : profile?.role === 'staff' ? '/staff' : '/dashboard';
            navigate(requested && requested !== '/login' ? requested : home, { replace: true });
        } catch (signInError) {
            setError(signInError.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <AuthShell
            title="Sign in to your account"
            subtitle="Use the email address and password you registered with."
            footer={<>New applicant? <Link to="/register" className="font-bold text-[#0E254B] hover:underline">Create an account</Link></>}
        >
            <form onSubmit={submit} className="space-y-4">
                <FormError>{error}</FormError>

                <Field label="Email address" htmlFor="login-email" required>
                    <TextInput
                        id="login-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="you@example.com"
                    />
                </Field>

                <Field label="Password" htmlFor="login-password" required>
                    <TextInput
                        id="login-password"
                        type="password"
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        placeholder="••••••••"
                    />
                </Field>

                <PrimaryButton type="submit" busy={busy} className="w-full py-3">
                    Sign in
                </PrimaryButton>

                <p className="text-center text-[11px] leading-relaxed text-slate-400">
                    Staff and admin accounts are created by the NEAP Office. If you cannot sign in, contact the office at the Municipal Hall.
                </p>
            </form>
        </AuthShell>
    );
}
