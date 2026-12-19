import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { fetchProfileCapabilities } from '@/lib/data';

/**
 * Advisory capabilities for the signed-in staff member.
 *
 * Administrators implicitly hold every capability (matching the server's
 * `has_capability`); staff read their unrevoked rows in
 * `profile_capabilities`. These helpers only gate what the UI offers — the
 * server RPCs remain authoritative for every action.
 */
export function useStaffCapabilities() {
    const { user, role } = useAuth();
    const isAdmin = role === 'admin';
    const [loading, setLoading] = useState(!isAdmin);
    const [error, setError] = useState('');
    const [capabilities, setCapabilities] = useState([]);

    useEffect(() => {
        let active = true;
        if (isAdmin) {
            setCapabilities([]);
            setError('');
            setLoading(false);
            return () => {
                active = false;
            };
        }
        if (!user?.id) {
            setCapabilities([]);
            setLoading(false);
            return () => {
                active = false;
            };
        }
        setLoading(true);
        fetchProfileCapabilities(user.id)
            .then((rows) => {
                if (!active) return;
                setCapabilities(rows ?? []);
                setError('');
            })
            .catch((loadError) => {
                if (!active) return;
                setCapabilities([]);
                setError(loadError.message ?? 'Could not load your capabilities.');
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [user?.id, isAdmin]);

    return useMemo(() => {
        const held = new Set(capabilities);
        const can = (capability) => isAdmin || held.has(capability);
        const canAny = (...list) => isAdmin || list.some((capability) => held.has(capability));
        return { loading, error, isAdmin, capabilities, can, canAny };
    }, [loading, error, isAdmin, capabilities]);
}
