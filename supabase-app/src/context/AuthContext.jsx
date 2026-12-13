import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { logActivity, fetchProfile } from '@/lib/data';
import { forgetPushSubscription } from '@/lib/push';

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

    const loadProfile = useCallback(async (userId) => {
        if (!userId) {
            setProfile(null);
            return null;
        }
        try {
            const row = await fetchProfile(userId);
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
                setProfile(null);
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

    const signIn = useCallback(async (email, password) => {
        if (!supabase) throw new Error('Supabase is not configured.');
        const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw new Error(friendlyAuthError(error));

        const row = await fetchProfile(data.user.id);
        if (row && row.is_active === false) {
            setAccountDisabled(true);
            await supabase.auth.signOut();
            throw new Error('This account has been deactivated. Please contact the NEAP Office.');
        }

        setAccountDisabled(false);
        setSession(data.session ?? null);
        setProfile(row);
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
            if (/database error|duplicate key|unique/i.test(error.message)) {
                throw new Error('That Student ID / LRN is already registered. Sign in instead or contact the NEAP Office.');
            }
            throw new Error(friendlyAuthError(error));
        }

        if (!data.session) {
            return { needsConfirmation: true };
        }

        const row = await fetchProfile(data.user.id);
        setSession(data.session);
        setProfile(row);
        return { needsConfirmation: false, profile: row };
    }, []);

    const signOut = useCallback(async () => {
        if (!supabase) return;
        await forgetPushSubscription(session?.user?.id).catch(() => {});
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

    const value = {
        session,
        user: session?.user ?? null,
        profile,
        role: profile?.role ?? null,
        fullName: profile?.full_name ?? session?.user?.user_metadata?.full_name ?? '',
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
