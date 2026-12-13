import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';

/**
 * Web Push (background notifications) for the installed PWA.
 *
 * The browser subscription is stored in `push_subscriptions`; an Edge Function
 * (`supabase/functions/push`) signs and delivers the messages with VAPID keys.
 * iOS only delivers Web Push to an app added to the Home Screen (16.4+).
 */

const MIGRATION = 'supabase/migrations/20261213140000_push_notifications.sql';
const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '').trim();
const OWNER_KEY = 'neap:push-owner';

export const pushConfigured = Boolean(VAPID_PUBLIC_KEY);

function readOwner() {
    try {
        return localStorage.getItem(OWNER_KEY);
    } catch {
        return null;
    }
}

function writeOwner(userId) {
    try {
        if (userId) localStorage.setItem(OWNER_KEY, userId);
        else localStorage.removeItem(OWNER_KEY);
    } catch {
        // Private mode — the subscription will simply need re-enabling.
    }
}

export function pushSupported() {
    return (
        import.meta.env.PROD
        && typeof window !== 'undefined'
        && 'serviceWorker' in navigator
        && 'PushManager' in window
        && 'Notification' in window
    );
}

function urlBase64ToUint8Array(value) {
    const padding = '='.repeat((4 - (value.length % 4)) % 4);
    const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = window.atob(base64);
    const output = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
    return output;
}

function isMissingPushTable(error) {
    const message = error?.message ?? '';
    return error?.code === '42P01' || /push_subscriptions/i.test(message);
}

async function persistSubscription(subscription, { userId, role }) {
    if (!supabase || !userId) return;
    const json = subscription.toJSON();
    const { error: deleteError } = await supabase
        .from('push_subscriptions')
        .delete()
        .eq('user_id', userId)
        .eq('endpoint', json.endpoint);
    if (deleteError && isMissingPushTable(deleteError)) {
        throw new Error(`Push notifications need a database update first — run ${MIGRATION} in the Supabase SQL Editor.`);
    }
    const { error } = await supabase.from('push_subscriptions').insert({
        user_id: userId,
        endpoint: json.endpoint,
        p256dh: json.keys?.p256dh ?? '',
        auth: json.keys?.auth ?? '',
        role: role ?? null,
        user_agent: (navigator.userAgent ?? '').slice(0, 500),
        is_active: true,
        last_seen_at: new Date().toISOString(),
    });
    if (error) {
        if (isMissingPushTable(error)) {
            throw new Error(`Push notifications need a database update first — run ${MIGRATION} in the Supabase SQL Editor.`);
        }
        throw new Error(`Could not save this device for notifications: ${error.message}`);
    }
}

/** Replace this user's saved device row with the browser's live subscription. */
export async function syncPushSubscription({ userId, role }) {
    if (!pushSupported() || !pushConfigured || !userId) return false;
    if (Notification.permission !== 'granted') return false;
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = registration ? await registration.pushManager.getSubscription() : null;
    if (!subscription) return false;
    await persistSubscription(subscription, { userId, role });
    return true;
}

/** Ask for permission and subscribe this browser. Must run from a click. */
export async function subscribePush({ userId, role }) {
    if (!pushSupported()) throw new Error('This browser does not support push notifications.');
    if (!pushConfigured) throw new Error('Push notifications are not configured yet. Add VITE_VAPID_PUBLIC_KEY to the app environment.');
    if (!userId) throw new Error('Sign in before enabling notifications.');

    const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (permission !== 'granted') {
        throw new Error(
            permission === 'denied'
                ? 'Notifications are blocked. Allow them for this site in your browser settings, then try again.'
                : 'Notifications were not allowed. You can turn them on later.',
        );
    }

    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
        subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        });
    }
    await persistSubscription(subscription, { userId, role });
    writeOwner(userId);
    return subscription;
}

/** Stop this browser from receiving pushes and forget this device on the server. */
export async function unsubscribePush(userId) {
    if (!pushSupported()) return;
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = registration ? await registration.pushManager.getSubscription() : null;
    const endpoint = subscription?.endpoint;
    if (subscription) await subscription.unsubscribe();
    if (supabase && userId && endpoint) {
        await supabase
            .from('push_subscriptions')
            .delete()
            .eq('user_id', userId)
            .eq('endpoint', endpoint);
    }
    writeOwner(null);
}

/** Forget this device's row at sign-out without revoking the browser permission. */
export async function forgetPushSubscription(userId) {
    if (!supabase || !userId) return;
    try {
        const registration = await navigator.serviceWorker.getRegistration();
        const subscription = registration ? await registration.pushManager.getSubscription() : null;
        if (!subscription?.endpoint) return;
        await supabase
            .from('push_subscriptions')
            .delete()
            .eq('user_id', userId)
            .eq('endpoint', subscription.endpoint);
    } catch {
        /* Sign-out must not be blocked by push cleanup. */
    }
}

/** Fire-and-forget: ask the Edge Function to deliver a notification. */
export function sendPush(payload) {
    if (!supabase) return;
    Promise.resolve(supabase.functions.invoke('push', { body: payload })).catch(() => {
        /* Push is a bonus; a failed send must never break the action itself. */
    });
}

export function usePushNotifications(userId, role) {
    const [supported] = useState(pushSupported);
    const [permission, setPermission] = useState(() => (pushSupported() ? Notification.permission : 'default'));
    const [subscribed, setSubscribed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const refresh = useCallback(async () => {
        if (!supported) return;
        try {
            const registration = await navigator.serviceWorker.getRegistration();
            const subscription = registration ? await registration.pushManager.getSubscription() : null;
            const owned = Boolean(subscription) && readOwner() === userId;
            setSubscribed(owned);
            setPermission(Notification.permission);
        } catch {
            /* Leave the last known state. */
        }
    }, [supported, userId]);

    useEffect(() => {
        refresh();
    }, [refresh]);

    // Keep the server row fresh (endpoint rotation, role changes) whenever the
    // panel mounts. Only runs for the account that turned alerts on, so an
    // explicit "Turn off" or a different user on a shared phone never gets
    // silently subscribed.
    useEffect(() => {
        if (!supported || !pushConfigured || !userId || !subscribed) return;
        if (Notification.permission !== 'granted' || readOwner() !== userId) return;
        syncPushSubscription({ userId, role }).catch(() => {});
    }, [supported, userId, role, subscribed]);

    const enable = useCallback(async () => {
        setBusy(true);
        setError('');
        try {
            await subscribePush({ userId, role });
            setSubscribed(true);
            setPermission(Notification.permission);
        } catch (enableError) {
            setError(enableError.message);
            throw enableError;
        } finally {
            setBusy(false);
        }
    }, [userId, role]);

    const disable = useCallback(async () => {
        setBusy(true);
        setError('');
        try {
            await unsubscribePush(userId);
            setSubscribed(false);
        } catch (disableError) {
            setError(disableError.message);
        } finally {
            setBusy(false);
        }
    }, [userId]);

    return {
        supported,
        configured: pushConfigured,
        permission,
        subscribed,
        busy,
        error,
        enable,
        disable,
        refresh,
    };
}
