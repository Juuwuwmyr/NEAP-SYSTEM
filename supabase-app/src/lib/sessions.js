import { supabase } from './supabase';
import { randomId } from './data';

/**
 * Active device sessions.
 *
 * Supabase Auth does not expose a client-side list of refresh sessions, so
 * each device keeps a random id in localStorage and upserts one row in
 * public.user_sessions. A heartbeat refreshes last_seen_at and notices when
 * the account revoked this device from another phone or PC.
 */

const STORAGE_KEY = 'neap:device-session';
export const HEARTBEAT_MS = 60_000;

let cachedId = null;

export function currentSessionId() {
    if (cachedId) return cachedId;
    try {
        let id = localStorage.getItem(STORAGE_KEY);
        if (!id) {
            id = randomId();
            localStorage.setItem(STORAGE_KEY, id);
        }
        cachedId = id;
        return id;
    } catch {
        // Private mode / storage disabled — sessions cannot be tracked here.
        return null;
    }
}

function describeDevice() {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const platform = navigator.userAgentData?.platform || navigator.platform || '';
    const macLikeTouch = platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1;
    const iosLike = /iPad|iPhone|iPod/.test(ua) || macLikeTouch;

    let device = 'Device';
    if (/iPad/.test(ua) || (macLikeTouch && /Macintosh|Mac OS X/.test(ua))) device = 'iPad';
    else if (/iPhone|iPod/.test(ua)) device = 'iPhone';
    else if (/Android/.test(ua)) device = /Mobile/.test(ua) ? 'Android phone' : 'Android tablet';
    else if (/Windows/.test(ua)) device = 'Windows PC';
    else if (/Macintosh|Mac OS X/.test(ua)) device = 'Mac';
    else if (/Linux/.test(ua)) device = 'Linux PC';

    let browser = 'Browser';
    if (/EdgiOS|EdgA\/|Edg\//.test(ua)) browser = 'Edge';
    else if (/OPR\/|Opera/.test(ua)) browser = 'Opera';
    else if (/FxiOS|Firefox\//.test(ua)) browser = 'Firefox';
    else if (/CriOS|Chrome\//.test(ua)) browser = 'Chrome';
    else if (/Safari\//.test(ua)) browser = 'Safari';

    let timezone = '';
    try {
        timezone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
    } catch {
        timezone = '';
    }

    return {
        device_label: `${device} · ${browser}`,
        platform,
        language: navigator.language ?? '',
        user_agent: ua,
        timezone,
    };
}

function toError(error) {
    const message = error?.message ?? 'Session tracking is unavailable.';
    if (/does not exist|schema cache|relation .* not found/i.test(message)) {
        return new Error('Device sessions are not enabled yet. Ask the NEAP Office to run the user_sessions migration.');
    }
    return new Error('Device sessions are unavailable right now. Please try again.');
}

/**
 * Upsert this device's row. `reset: true` is used only after an explicit
 * sign-in, so re-entering credentials clears an earlier remote revoke.
 * Heartbeats never reset the flag — that is how a revoked device is noticed.
 */
export async function registerSession(userId, { reset = false } = {}) {
    if (!supabase || !userId) return null;
    const id = currentSessionId();
    if (!id) return null;

    const payload = {
        id,
        user_id: userId,
        ...describeDevice(),
        last_seen_at: new Date().toISOString(),
        ...(reset ? { is_revoked: false, revoked_at: null } : {}),
    };

    const { data, error } = await supabase
        .from('user_sessions')
        .upsert(payload, { onConflict: 'id' })
        .select('id, is_revoked')
        .maybeSingle();

    if (error) throw toError(error);
    return data ?? null;
}

/** Active (non-revoked) devices for the signed-in account, newest first. */
export async function fetchUserSessions() {
    if (!supabase) return [];
    const { data, error } = await supabase
        .from('user_sessions')
        .select('id, device_label, platform, language, user_agent, is_revoked, created_at, last_seen_at')
        .eq('is_revoked', false)
        .order('last_seen_at', { ascending: false })
        .limit(25);
    if (error) throw toError(error);
    return data ?? [];
}

export async function revokeSession(sessionId) {
    if (!supabase || !sessionId) return;
    const { error } = await supabase
        .from('user_sessions')
        .update({ is_revoked: true, revoked_at: new Date().toISOString() })
        .eq('id', sessionId);
    if (error) throw toError(error);
}

/** Revoke every other device and invalidate their refresh tokens now. */
export async function revokeOtherSessions() {
    if (!supabase) return;
    const currentId = currentSessionId();

    let query = supabase
        .from('user_sessions')
        .update({ is_revoked: true, revoked_at: new Date().toISOString() })
        .eq('is_revoked', false);
    if (currentId) query = query.neq('id', currentId);

    const { error } = await query;
    if (error) throw toError(error);

    try {
        await supabase.auth.signOut({ scope: 'others' });
    } catch {
        // Rows are already revoked; the device signs out on its next heartbeat.
    }
}

/**
 * Forget this device when the user signs out (or revokes it from this same
 * device). Deleting the row is deliberate: marking it revoked would leave a
 * stale `is_revoked = true` row behind, and the next sign-in's first heartbeat
 * could kick the freshly signed-in account straight back to the landing page.
 */
export async function endCurrentSession() {
    const id = currentSessionId();
    if (!supabase || !id) return;
    const { error } = await supabase.from('user_sessions').delete().eq('id', id);
    if (error) throw toError(error);
}
