import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
    currentSessionId,
    fetchUserSessions,
    revokeOtherSessions,
    revokeSession,
} from '@/lib/sessions';
import { formatDateTime, formatRelativeTime } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { FormError, Spinner } from '@/components/Form';

function isPhone(label = '') {
    return /iphone|ipad|android|phone|tablet/i.test(label);
}

function DeviceCard({ row, isCurrent, busy, disabled, onRevoke }) {
    return (
        <li className="rounded-2xl border border-slate-200/70 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
                <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        isCurrent ? 'bg-[#0E254B] text-white' : 'bg-slate-100 text-slate-500'
                    }`}
                >
                    <Icon path={isPhone(row.device_label) ? ICONS.phone : ICONS.monitor} className="h-5 w-5" />
                </span>

                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-[13px] font-bold text-[#0E254B]">{row.device_label || 'Device'}</p>
                        {isCurrent && (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-emerald-700 ring-1 ring-emerald-200">
                                This device
                            </span>
                        )}
                    </div>
                    <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-400">
                        Active {formatRelativeTime(row.last_seen_at)} · Signed in {formatDateTime(row.created_at)}
                    </p>
                    {(row.timezone || row.language) && (
                        <p className="mt-0.5 truncate text-[10.5px] text-slate-400">
                            {[row.timezone, row.language].filter(Boolean).join(' · ')}
                        </p>
                    )}
                </div>

                {!isCurrent && (
                    <button
                        type="button"
                        onClick={() => onRevoke(row.id)}
                        disabled={busy || disabled}
                        className="shrink-0 rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        {busy ? <Spinner className="h-3.5 w-3.5" label="Signing out device" /> : 'Sign out'}
                    </button>
                )}
            </div>
        </li>
    );
}

/**
 * Devices signed in to this account. Each row is one browser profile: the
 * current device keeps a marker in localStorage and a heartbeat, so signing
 * it out here also signs the other device out on its next check-in.
 */
export function SessionsContent() {
    const { session, signOut } = useAuth();
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [note, setNote] = useState('');
    const [busyId, setBusyId] = useState(null);
    const [busyAll, setBusyAll] = useState(false);
    const [signingOut, setSigningOut] = useState(false);
    const currentId = currentSessionId();

    const load = useCallback(async () => {
        setError('');
        try {
            const data = await fetchUserSessions();
            setRows(data);
        } catch (loadError) {
            setError(loadError.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!session?.user?.id) return;
        load();
    }, [session?.user?.id, load]);

    const handleRevoke = async (id) => {
        setBusyId(id);
        setError('');
        setNote('');
        try {
            await revokeSession(id);
            setRows((current) => current.filter((row) => row.id !== id));
            setNote('That device has been signed out. It will close on its next check-in.');
        } catch (revokeError) {
            setError(revokeError.message);
        } finally {
            setBusyId(null);
        }
    };

    const handleRevokeOthers = async () => {
        setBusyAll(true);
        setError('');
        setNote('');
        try {
            await revokeOtherSessions();
            setRows((current) => current.filter((row) => row.id === currentId));
            setNote('All other devices have been signed out.');
        } catch (revokeError) {
            setError(revokeError.message);
        } finally {
            setBusyAll(false);
        }
    };

    const handleSignOutHere = async () => {
        if (signingOut) return;
        setSigningOut(true);
        try {
            await signOut();
        } finally {
            setSigningOut(false);
        }
    };

    const others = rows.filter((row) => row.id !== currentId).length;

    return (
        <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50 p-3.5">
                <Icon path={ICONS.shield} className="mt-0.5 h-4 w-4 shrink-0 text-blue-500" />
                <p className="text-xs leading-relaxed text-blue-700">
                    These are the phones and computers signed in to your account. If you see a device you do not
                    recognise, sign it out and change your password right away.
                </p>
            </div>

            <FormError>{error}</FormError>
            {note && (
                <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700">
                    {note}
                </p>
            )}

            {loading ? (
                <div className="flex items-center justify-center py-14 text-slate-400">
                    <Spinner className="h-6 w-6" label="Loading active sessions" />
                </div>
            ) : rows.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-5 py-10 text-center">
                    <Icon path={ICONS.monitor} className="mx-auto h-7 w-7 text-slate-300" />
                    <p className="mt-2 text-sm font-semibold text-slate-500">No active sessions recorded yet</p>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-slate-400">
                        This device is recorded the next time you sign in.
                    </p>
                </div>
            ) : (
                <ul className="space-y-2.5">
                    {rows.map((row) => (
                        <DeviceCard
                            key={row.id}
                            row={row}
                            isCurrent={row.id === currentId}
                            busy={busyId === row.id}
                            disabled={busyAll}
                            onRevoke={handleRevoke}
                        />
                    ))}
                </ul>
            )}

            <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                <button
                    type="button"
                    onClick={handleRevokeOthers}
                    disabled={busyAll || others === 0 || loading}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-[12.5px] font-bold text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                    {busyAll ? <Spinner className="h-4 w-4" label="Signing out devices" /> : <Icon path={ICONS.logout} className="h-4 w-4" />}
                    {busyAll ? 'Signing out…' : 'Sign out all other devices'}
                </button>

                <button
                    type="button"
                    onClick={handleSignOutHere}
                    disabled={signingOut}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#C92A2A] px-4 py-2.5 text-[12.5px] font-bold text-white transition-colors hover:bg-[#B02424] disabled:cursor-not-allowed disabled:opacity-60"
                >
                    {signingOut ? <Spinner className="h-4 w-4 text-white" label="Signing out" /> : <Icon path={ICONS.logout} className="h-4 w-4" />}
                    {signingOut ? 'Signing out…' : 'Sign out this device'}
                </button>
            </div>

            <p className="text-center text-[10.5px] leading-relaxed text-slate-400">
                A signed-out device closes on its next check-in, usually within a minute.
            </p>
        </div>
    );
}

export default SessionsContent;
