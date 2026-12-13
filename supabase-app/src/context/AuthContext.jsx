import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { logActivity, fetchProfile } from '@/lib/data';
import { forgetPushSubscription } from '@/lib/push';
import { registerSession, endCurrentSession, HEARTBEAT_MS } from '@/lib/sessions';

const AuthContext = createContext(null);

const RECOVERY_FLAG = 'neap:password-recovery';

function readRecoveryFlag() {
    if (typeof window === 'undefined') return false;
    try {
        // The email link carries `type=recovery` in the hash, which supabase-js
        // clears on load. Remember it for the tab so a reload mid-reset does
        // not fall back to "enter your current password".
        return (
            /(^|[#&?])type=recovery/.test(window.location.hash) ||
            window.sessionStorage.getItem(RECOVERY_FLAG) === '1'
        );
    } catch {
        return false;
    }
}

function writeRecoveryFlag(value) {
    try {
        if (value) window.sessionStorage.setItem(RECOVERY_FLAG, '1');
        else window.sessionStorage.removeItem(RECOVERY_FLAG);
    } catch {
        // Private mode / storage disabled — the hash check still works on first load.
    }
}

/**
 * Turn raw Supabase Auth errors into wording a student or staff member can act on.
 * Anything we do not recognise is passed through unchanged.
 */
function friendlyAuthError(error) {
    const message = String(error?.message ?? '').trim();
    if (!message) return 'Something went wrong. Please try again.';
    if (/invalid login credentials/i.test(message)) return 'Incorrect email or password. Check both and try again.';
    if (/email not confirmed/i.test(message)) return 'This email address is not confirmed yet. Open the confirmation link we emailed you, or ask the NEAP Office for help.';
    if (/user already registered|already been registered/i.test(message)) return 'An account with this email address already exists. Sign in instead.';
    if (/database error saving new user/i.test(message)) return 'That Student ID / LRN or email address is already registered. Sign in instead or contact the NEAP Office.';
    if (/rate limit|too many requests|for security purposes/i.test(message)) return 'Too many attempts. Please wait a minute and try again.';
    if (/email.*not authorized|smtp|error sending/i.test(message)) return 'We could not send the email right now. Please try again later or contact the NEAP Office.';
    return message;
}

// GoTrue error codes that mean "the confirmation email could not be sent",
// not "the student clicked too fast".
const EMAIL_LIMIT_CODES = new Set(['over_email_send_rate_limit', 'email_provider_disabled']);

/**
 * Sign-up fails for different reasons than sign-in. With email confirmation
 * enabled the project sends every confirmation through Supabase's built-in
 * SMTP, which only allows a couple of messages per hour. When that cap is hit
 * GoTrue returns a rate-limit error, and the generic "Too many attempts, wait a
 * minute" wording sends students into a retry loop that cannot succeed — each
 * attempt also re-checks the Student ID / LRN and may resend an email.
 */
function friendlySignUpError(error) {
    const message = String(error?.message ?? '').trim();
    const code = String(error?.code ?? '');

    const emailBlocked =
        EMAIL_LIMIT_CODES.has(code) ||
        // GoTrue also throttles repeated confirmation emails with
        // "For security purposes, you can only request this after N seconds".
        /email rate limit|error sending.*email|confirmation email|smtp|for security purposes/i.test(message);

    if (emailBlocked && !/already registered|duplicate/i.test(message)) {
        return 'We could not send the confirmation email because the portal has reached its hourly email limit. If you already registered, do not register again — contact the NEAP Office so they can activate your account. Otherwise, try again after an hour.';
    }

    if (code === 'over_request_rate_limit' || /rate limit|too many requests|for security purposes/i.test(message)) {
        return 'Too many sign-up attempts from this network. Please wait a few minutes before trying again.';
    }

    return friendlyAuthError(error);
}

export function AuthProvider({ children }) {
    const [session, setSession] = useState(null);
    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [profileError, setProfileError] = useState(null);
    const [accountDisabled, setAccountDisabled] = useState(false);
    // A recovery link carries `type=recovery` in the URL hash. Read it before
    // supabase-js consumes and clears the hash during initialization.
    const [passwordRecovery, setPasswordRecovery] = useState(readRecoveryFlag);
    const loggedSessionRef = useRef(null);
    // Set while an explicit sign-in is in progress. supabase-js fires
    // SIGNED_IN before signInWithPassword() resolves, so the heartbeat can
    // start before signIn() gets to reset this device's row. Without this
    // flag the first heartbeat would read a stale `is_revoked` row (left by
    // the previous sign-out) and kick the account straight back to the
    // landing page. The first heartbeat after an explicit sign-in resets the
    // row and skips the revoke check.
    const explicitSignInRef = useRef(false);
    // Out-of-order profile fetches were the cause of a previous account's role
    // briefly winning after a fast account switch. Only the newest request may
    // write profile state.
    const profileRequestRef = useRef(0);

    const loadProfile = useCallback(async (userId) => {
        const requestId = ++profileRequestRef.current;
        if (!userId) {
            setProfile(null);
            return null;
        }
        try {
            const row = await fetchProfile(userId);
            if (requestId !== profileRequestRef.current) return null;
            if (row && row.is_active === false) {
                // A deactivated account must not keep a restored session.
                setAccountDisabled(true);
                setProfile(null);
                await supabase.auth.signOut();
                return null;
            }
            setAccountDisabled(false);
            setProfile(row);
            setProfileError(null);
            return row;
        } catch (error) {
            if (requestId !== profileRequestRef.current) return null;
            setProfileError(error.message);
            return null;
        }
    }, []);

    useEffect(() => {
        if (!isSupabaseConfigured || !supabase) {
            setLoading(false);
            return;
        }

        let active = true;
        supabase.auth.getSession().then(async ({ data }) => {
            if (!active) return;
            setSession(data.session ?? null);
            if (data.session?.user) await loadProfile(data.session.user.id);
            setLoading(false);
        });

        const { data: subscription } = supabase.auth.onAuthStateChange(async (event, nextSession) => {
            if (event === 'PASSWORD_RECOVERY') {
                // The visitor arrived from a "reset your password" email. supabase-js has
                // already parsed the recovery token into a session; the ResetPassword page
                // uses this flag to let them choose a new password.
                writeRecoveryFlag(true);
                setPasswordRecovery(true);
            }

            setSession(nextSession ?? null);
            if (nextSession?.user) {
                await loadProfile(nextSession.user.id);
            } else {
                // Invalidate any profile request still in flight for the
                // account that just signed out.
                profileRequestRef.current += 1;
                setProfile(null);
                setProfileError(null);
            }
            setLoading(false);

            if (event === 'SIGNED_IN' && nextSession?.user && loggedSessionRef.current !== nextSession.user.id) {
                loggedSessionRef.current = nextSession.user.id;
                const row = await fetchProfile(nextSession.user.id).catch(() => null);
                if (row) {
                    logActivity({
                        action: 'auth.login',
                        category: 'auth',
                        description: `Signed in to the ${row.role === 'admin' ? 'Admin' : row.role === 'staff' ? 'Staff' : 'Student'} portal.`,
                        subjectType: 'user',
                        properties: { role: row.role, email: row.email },
                    }).catch(() => {});
                }
            }

            if (event === 'SIGNED_OUT') {
                loggedSessionRef.current = null;
                writeRecoveryFlag(false);
                setPasswordRecovery(false);
            }
        });

        return () => {
            active = false;
            subscription?.subscription?.unsubscribe();
        };
    }, [loadProfile]);

    // Re-read the profile when the tab regains focus. This picks up an admin's
    // role change, or a deactivation, without making the user reload the page.
    useEffect(() => {
        const userId = session?.user?.id;
        if (!userId) return undefined;

        const syncProfile = () => {
            if (document.visibilityState === 'visible') loadProfile(userId);
        };

        window.addEventListener('focus', syncProfile);
        document.addEventListener('visibilitychange', syncProfile);
        return () => {
            window.removeEventListener('focus', syncProfile);
            document.removeEventListener('visibilitychange', syncProfile);
        };
    }, [session?.user?.id, loadProfile]);

    /**
     * Refresh this device's active-session row and sign out automatically if
     * the account revoked it from another phone or PC. Failures (for example
     * before the user_sessions migration runs) never block the app.
     */
    useEffect(() => {
        const userId = session?.user?.id;
        if (!userId) return undefined;

        let cancelled = false;
        const beat = async () => {
            // A heartbeat that runs right after an explicit sign-in must clear
            // the previous sign-out's revoked state instead of enforcing it.
            const fresh = explicitSignInRef.current;
            explicitSignInRef.current = false;
            try {
                const row = await registerSession(userId, { reset: fresh });
                if (!cancelled && !fresh && row?.is_revoked) {
                    await supabase.auth.signOut();
                }
            } catch {
                // Session tracking is optional at runtime.
            }
        };

        beat();
        const timer = setInterval(() => {
            if (document.visibilityState === 'visible') beat();
        }, HEARTBEAT_MS);
        const onVisible = () => {
            if (document.visibilityState === 'visible') beat();
        };
        document.addEventListener('visibilitychange', onVisible);

        return () => {
            cancelled = true;
            clearInterval(timer);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [session?.user?.id]);

    const signIn = useCallback(async (email, password) => {
        if (!supabase) throw new Error('Supabase is not configured.');
        explicitSignInRef.current = true;
        const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) {
            explicitSignInRef.current = false;
            throw new Error(friendlyAuthError(error));
        }

        const row = await fetchProfile(data.user.id);
        if (row && row.is_active === false) {
            explicitSignInRef.current = false;
            setAccountDisabled(true);
            await supabase.auth.signOut();
            throw new Error('This account has been deactivated. Please contact the NEAP Office.');
        }

        setAccountDisabled(false);
        setSession(data.session ?? null);
        setProfile(row);
        // An explicit sign-in is the one event that clears a previous revoke,
        // so a device that was signed out from elsewhere can sign back in.
        registerSession(data.user.id, { reset: true }).catch(() => {});
        return row;
    }, []);

    const signUp = useCallback(async ({ fullName, studentIdNo, email, password }) => {
        if (!supabase) throw new Error('Supabase is not configured.');

        // Prefer the SECURITY DEFINER helper so we can reject duplicates without
        // exposing profile rows. On projects where the latest migration has not
        // been applied yet (PGRST202 / 42883), fall back to the unique index —
        // the auth trigger still blocks duplicate LRNs at insert time.
        const { data: available, error: checkError } = await supabase.rpc('student_id_available', {
            candidate: studentIdNo.trim(),
        });
        const helperMissing = checkError && (checkError.code === 'PGRST202' || checkError.code === '42883');
        if (checkError && !helperMissing) throw new Error(friendlyAuthError(checkError));
        if (available === false) {
            throw new Error('That Student ID / LRN is already registered. Sign in instead or contact the NEAP Office.');
        }

        explicitSignInRef.current = true;
        const { data, error } = await supabase.auth.signUp({
            email: email.trim(),
            password,
            options: {
                data: {
                    full_name: fullName.trim(),
                    student_id_no: studentIdNo.trim(),
                },
            },
        });
        if (error) {
            explicitSignInRef.current = false;
            if (/database error|duplicate key|unique/i.test(error.message)) {
                throw new Error('That Student ID / LRN is already registered. Sign in instead or contact the NEAP Office.');
            }
            throw new Error(friendlySignUpError(error));
        }

        if (!data.session) {
            explicitSignInRef.current = false;
            // With email confirmation on, GoTrue answers a duplicate sign-up
            // with a fake user whose `identities` array is empty: no error and
            // no email. Tell the student the address is already taken instead
            // of sending them to an inbox that will never receive anything.
            if (Array.isArray(data.user?.identities) && data.user.identities.length === 0) {
                throw new Error('An account with this email address already exists. Sign in instead. If you never received the confirmation email, contact the NEAP Office to activate your account.');
            }
            return { needsConfirmation: true };
        }

        const row = await fetchProfile(data.user.id);
        setSession(data.session);
        setProfile(row);
        registerSession(data.user.id, { reset: true }).catch(() => {});
        return { needsConfirmation: false, profile: row };
    }, []);

    const signOut = useCallback(async () => {
        if (!supabase) return;
        profileRequestRef.current += 1;
        explicitSignInRef.current = false;
        await forgetPushSubscription(session?.user?.id).catch(() => {});
        await endCurrentSession().catch(() => {});
        await logActivity({
            action: 'auth.logout',
            category: 'auth',
            description: 'Signed out of the portal.',
            subjectType: 'user',
        }).catch(() => {});
        await supabase.auth.signOut();
        setSession(null);
        setProfile(null);
    }, [session?.user?.id]);

    const refreshProfile = useCallback(async () => {
        const userId = session?.user?.id;
        if (!userId) return null;
        return loadProfile(userId);
    }, [session, loadProfile]);

    /** Email a password-reset link that lands on /reset-password. */
    const requestPasswordReset = useCallback(async (email) => {
        if (!supabase) throw new Error('Supabase is not configured.');
        const { error } = await supabase.auth.resetPasswordForEmail(String(email ?? '').trim(), {
            redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw new Error(friendlyAuthError(error));
    }, []);

    /** Set a new password for the signed-in (or recovery) session. */
    const updatePassword = useCallback(async (password) => {
        if (!supabase) throw new Error('Supabase is not configured.');
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw new Error(friendlyAuthError(error));
    }, []);

    // Profile state only counts for the account that is signed in right now.
    // Without this check a slow fetch from the previous account could hand its
    // role to the next account and route them into the wrong panel.
    const activeProfile = profile && session?.user?.id && profile.id === session.user.id ? profile : null;

    const value = {
        session,
        user: session?.user ?? null,
        profile: activeProfile,
        role: activeProfile?.role ?? null,
        fullName: activeProfile?.full_name ?? session?.user?.user_metadata?.full_name ?? '',
        loading,
        profileError,
        accountDisabled,
        passwordRecovery,
        signIn,
        signUp,
        signOut,
        refreshProfile,
        requestPasswordReset,
        updatePassword,
    };

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) throw new Error('useAuth must be used inside AuthProvider');
    return context;
}
