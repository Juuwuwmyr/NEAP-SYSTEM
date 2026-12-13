import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { logActivity, fetchProfile } from '@/lib/data';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [session, setSession] = useState(null);
    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [profileError, setProfileError] = useState(null);
    const [accountDisabled, setAccountDisabled] = useState(false);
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
            }
        });

        return () => {
            active = false;
            subscription?.subscription?.unsubscribe();
        };
    }, [loadProfile]);

    const signIn = useCallback(async (email, password) => {
        if (!supabase) throw new Error('Supabase is not configured.');
        const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw new Error(error.message);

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
        if (checkError && !helperMissing) throw new Error(checkError.message);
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
            throw new Error(error.message);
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
        await logActivity({
            action: 'auth.logout',
            category: 'auth',
            description: 'Signed out of the portal.',
            subjectType: 'user',
        }).catch(() => {});
        await supabase.auth.signOut();
        setSession(null);
        setProfile(null);
    }, []);

    const refreshProfile = useCallback(async () => {
        const userId = session?.user?.id;
        if (!userId) return null;
        return loadProfile(userId);
    }, [session, loadProfile]);

    const value = {
        session,
        user: session?.user ?? null,
        profile,
        role: profile?.role ?? null,
        fullName: profile?.full_name ?? session?.user?.user_metadata?.full_name ?? '',
        loading,
        profileError,
        accountDisabled,
        signIn,
        signUp,
        signOut,
        refreshProfile,
    };

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) throw new Error('useAuth must be used inside AuthProvider');
    return context;
}
