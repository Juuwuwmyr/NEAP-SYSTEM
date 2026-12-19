import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

/**
 * E-NEAP push sender.
 *
 * Two payload shapes are accepted. Both resolve recipients server-side, never
 * from the request body.
 *
 *   { kind: 'announcement' | 'application' | 'document' | 'document_request', id }
 *       Legacy kinds, kept unchanged while older SPA builds still call them.
 *       The caller must be active staff/admin and the message is built from the
 *       database record.
 *
 *   { kind: 'notification', notification_id }   (or just { notification_id })
 *       Central-notification fan-out (Phase 3 §7.4). The notification row is
 *       loaded with service_role and the recipient is notifications.user_id.
 *       The caller must be the notification's own recipient or active
 *       staff/admin; nobody else can push someone else's notification.
 *       Afterwards the delivery outcome is recorded (service_role):
 *         notifications.push_status / push_attempted_at / delivered_at and the
 *         'push' row in notification_deliveries. Recording is best-effort —
 *         a missing table or pending service_role grant is logged and never
 *         stops the push itself.
 *
 * Channels (D9): in-app + web push only. Push is sent only when
 * settings['notifications.channels'] (default 'in_app,push') includes 'push';
 * when the setting cannot be read the default applies. Email is deferred and
 * is never sent from here.
 *
 * Required Edge Function secrets:
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...)
 */

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const ROLE_HOME: Record<string, string> = {
    student: '/student/notifications',
    staff: '/staff',
    admin: '/admin',
};

const CHANNELS_KEY = 'notifications.channels';
const DEFAULT_CHANNELS = ['in_app', 'push'];
// Web push payloads are limited to ~4 KB after encryption; keep jsonb `data`
// small (it is only ids per §7.1) and drop it if it would make the payload unsafe.
const MAX_PUSH_DATA_CHARS = 1500;

function json(body: any, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
}

function humanize(value: any) {
    if (!value) return 'requirement';
    return String(value).replace(/_/g, ' ');
}

function excerpt(value: any, max = 160) {
    const text = String(value ?? '').replace(/\s+/g, ' ').trim();
    if (!text) return '';
    return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/**
 * D9 channel gate. True when settings['notifications.channels'] includes
 * 'push'. That setting row is seeded is_public = false, so try the service-role
 * client first and the caller's RLS-scoped client second; when neither can read
 * it (grants or migration not in place yet) the documented default
 * 'in_app,push' applies and push stays enabled.
 */
async function pushChannelEnabled(admin: any, caller: any) {
    const readers = [
        () => admin.from('settings').select('value').eq('key', CHANNELS_KEY).maybeSingle(),
        () => caller.from('settings').select('value').eq('key', CHANNELS_KEY).maybeSingle(),
    ];
    for (const read of readers) {
        try {
            const { data, error } = await read();
            if (error || !data) continue;
            const channels = String(data.value ?? '')
                .split(',')
                .map((item) => item.trim().toLowerCase())
                .filter(Boolean);
            if (channels.length === 0) continue;
            return channels.includes('push');
        } catch (readError) {
            console.warn('push channel setting read skipped', readError);
        }
    }
    return DEFAULT_CHANNELS.includes('push');
}

async function buildMessage(admin: any, role: string, payload: any) {
    const id = Number(payload?.id);
    if (!payload?.kind || !Number.isFinite(id) || id <= 0) return null;

    if (payload.kind === 'announcement') {
        if (role !== 'admin' && role !== 'staff') return { forbidden: true };
        const { data: announcement } = await admin
            .from('announcements')
            .select('id, title, body, is_published')
            .eq('id', id)
            .maybeSingle();
        if (!announcement || !announcement.is_published) return null;
        return {
            title: 'New NEAP announcement',
            body: `${announcement.title}${announcement.body ? ` — ${excerpt(announcement.body)}` : ''}`,
            tag: `announcement-${announcement.id}`,
            broadcast: true,
        };
    }

    if (role !== 'staff' && role !== 'admin') return { forbidden: true };

    if (payload.kind === 'application') {
        const { data: application } = await admin
            .from('applications')
            .select('id, user_id, reference_no, status, remarks, evaluation_remarks')
            .eq('id', id)
            .maybeSingle();
        if (!application) return null;
        const reference = application.reference_no ?? `#${application.id}`;
        const note = excerpt(application.remarks || application.evaluation_remarks);

        let message = null;
        if (application.status === 'approved') {
            message = {
                title: 'Application approved',
                body: `Congratulations! Your NEAP application ${reference} has been approved.`,
            };
        } else if (application.status === 'rejected') {
            message = {
                title: 'Application update',
                body: note || `Your NEAP application ${reference} was not approved. Contact the NEAP Office for details.`,
            };
        } else if (application.status === 'incomplete') {
            message = {
                title: 'More information needed',
                body: note || `Your NEAP application ${reference} needs additional information. Open the app to review the remarks.`,
            };
        }
        if (!message) return null;
        return {
            ...message,
            tag: `application-${application.id}-${application.status}`,
            url: '/student/notifications',
            userIds: [application.user_id],
        };
    }

    if (payload.kind === 'document') {
        const { data: document } = await admin
            .from('application_documents')
            .select('id, application_id, document_type, document_status, remarks')
            .eq('id', id)
            .maybeSingle();
        if (!document) return null;
        const { data: application } = await admin
            .from('applications')
            .select('user_id')
            .eq('id', document.application_id)
            .maybeSingle();
        if (!application?.user_id) return null;

        const label = humanize(document.document_type);
        const note = excerpt(document.remarks);
        let message = null;
        if (document.document_status === 'verified') {
            message = { title: 'Requirement verified', body: `Your ${label} has been verified by the NEAP Office.` };
        } else if (document.document_status === 'for_correction') {
            message = { title: 'Requirement needs correction', body: note || `Please capture and submit your ${label} again.` };
        } else if (document.document_status === 'rejected') {
            message = { title: 'Requirement rejected', body: note || `Your ${label} was rejected. Open the app to review the remarks.` };
        }
        if (!message) return null;
        return {
            ...message,
            tag: `document-${document.id}-${document.document_status}`,
            url: '/student/requirements',
            userIds: [application.user_id],
        };
    }

    if (payload.kind === 'document_request') {
        const { data: request } = await admin
            .from('document_requests')
            .select('id, application_id, document_type, message')
            .eq('id', id)
            .maybeSingle();
        if (!request) return null;
        const { data: application } = await admin
            .from('applications')
            .select('user_id, reference_no')
            .eq('id', request.application_id)
            .maybeSingle();
        if (!application?.user_id) return null;
        const label = humanize(request.document_type);
        return {
            title: 'Document requested',
            body: `${label}${request.message ? ` — ${excerpt(request.message)}` : ' — please capture and submit it.'}`,
            tag: `document-request-${request.id}`,
            url: '/student/requirements',
            userIds: [application.user_id],
        };
    }

    return null;
}

/**
 * Message for a row in public.notifications. Title/body/link come from the row
 * itself (already written server-side by the notify() RPCs); nothing beyond
 * that row is added to the push payload.
 */
function notificationMessage(notification: any) {
    const link = typeof notification.link === 'string' ? notification.link.trim() : '';
    let pushData = notification.data ?? null;
    if (pushData != null) {
        try {
            if (JSON.stringify(pushData).length > MAX_PUSH_DATA_CHARS) pushData = null;
        } catch {
            pushData = null;
        }
    }
    return {
        title: excerpt(notification.title, 120) || 'E-NEAP update',
        body: excerpt(notification.body, 240),
        tag: `notification-${notification.id}`,
        url: link || null,
        broadcast: false,
        userIds: [notification.user_id],
        notificationId: notification.id,
        type: typeof notification.type === 'string' ? notification.type : null,
        pushData,
    };
}

type PushOutcome = {
    status: 'sent' | 'skipped' | 'failed';
    sent: number;
    failed: number;
    error?: string | null;
};

/**
 * Record the push outcome on the notification row and its 'push' delivery row.
 * Both writes are best-effort: a missing table (42P01 / PGRST205), a pending
 * service_role grant (42501) or any other error is logged and ignored so the
 * push itself still counts as delivered.
 */
async function recordPushOutcome(admin: any, notificationId: number, outcome: PushOutcome) {
    const attemptedAt = new Date().toISOString();
    const deliveredAt = outcome.sent > 0 ? new Date().toISOString() : null;
    const errorText = outcome.error ? excerpt(outcome.error, 300) : null;

    const notificationUpdate: Record<string, unknown> = {
        push_status: outcome.status,
        push_attempted_at: attemptedAt,
    };
    if (deliveredAt) notificationUpdate.delivered_at = deliveredAt;

    try {
        const { error: updateError } = await admin
            .from('notifications')
            .update(notificationUpdate)
            .eq('id', notificationId);
        if (updateError) {
            console.warn('push notification delivery update skipped', updateError.code ?? '', updateError.message ?? '');
        }
    } catch (updateError) {
        console.warn('push notification delivery update skipped', updateError);
    }

    try {
        const { error: deliveryError } = await admin
            .from('notification_deliveries')
            .upsert(
                {
                    notification_id: notificationId,
                    channel: 'push',
                    status: outcome.status,
                    attempted_at: attemptedAt,
                    delivered_at: deliveredAt,
                    error: errorText,
                },
                { onConflict: 'notification_id,channel' },
            );
        if (deliveryError) {
            console.warn('push delivery row upsert skipped', deliveryError.code ?? '', deliveryError.message ?? '');
        }
    } catch (deliveryError) {
        console.warn('push delivery row upsert skipped', deliveryError);
    }
}

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

    try {
        const supabaseUrl = Deno.env.get('SUPABASE_URL');
        const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
        const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
        const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY');
        const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY');
        const vapidSubject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:neap@naujan.gov.ph';

        if (!supabaseUrl || !serviceKey || !anonKey) {
            return json({ error: 'Supabase environment is not available.' }, 500);
        }
        if (!vapidPublic || !vapidPrivate) {
            return json({ error: 'VAPID keys are not configured for this function.' }, 500);
        }

        const authHeader = req.headers.get('Authorization') ?? '';
        if (!authHeader) return json({ error: 'Unauthorized.' }, 401);

        const caller = createClient(supabaseUrl, anonKey, {
            global: { headers: { Authorization: authHeader } },
            auth: { persistSession: false, autoRefreshToken: false },
        });
        const {
            data: { user },
            error: authError,
        } = await caller.auth.getUser();
        if (authError || !user) return json({ error: 'Unauthorized.' }, 401);

        const admin = createClient(supabaseUrl, serviceKey, {
            auth: { persistSession: false, autoRefreshToken: false },
        });

        const { data: profile } = await admin
            .from('profiles')
            .select('role, is_archived, is_active')
            .eq('id', user.id)
            .maybeSingle();
        if (!profile || profile.is_archived || profile.is_active === false) {
            return json({ error: 'This account cannot send notifications.' }, 403);
        }

        const payload = await req.json().catch(() => null);

        // ---- resolve the message -------------------------------------------
        // `notification` mode (Phase 3 §7.4): { kind: 'notification', notification_id }
        // or bare { notification_id }. The legacy { kind, id } kinds stay below.
        const requestedNotificationId = Number(payload?.notification_id);
        const notificationMode = payload?.kind === 'notification'
            || (payload?.kind == null && Number.isFinite(requestedNotificationId) && requestedNotificationId > 0);

        let message: any = null;
        let notificationRow: any = null;

        if (notificationMode) {
            if (!Number.isFinite(requestedNotificationId) || requestedNotificationId <= 0) {
                return json({ skipped: 'No notification for this record.' });
            }
            const { data: notification, error: notificationError } = await admin
                .from('notifications')
                .select('id, user_id, type, title, body, link, entity_type, entity_id, data, channel, push_status')
                .eq('id', requestedNotificationId)
                .maybeSingle();
            if (notificationError) {
                // Table/grants not applied yet or transient read failure: push is
                // a bonus, so skip quietly instead of failing the caller.
                console.warn('push notification lookup skipped', notificationError.code ?? '', notificationError.message ?? '');
                return json({ skipped: 'Notification is not available yet.' });
            }
            if (!notification) return json({ skipped: 'No notification for this record.' });

            // Only the recipient (notifications.user_id) or an active staff/admin
            // caller may fan this notification out; never trust a body user id.
            const callerIsStaff = profile.role === 'staff' || profile.role === 'admin';
            if (!callerIsStaff && notification.user_id !== user.id) {
                return json({ error: 'You are not allowed to send this notification.' }, 403);
            }
            if (notification.push_status === 'sent') {
                return json({ sent: 0, skipped: 'Notification was already pushed.' });
            }

            notificationRow = notification;
            message = notificationMessage(notification);
        } else {
            message = await buildMessage(admin, profile.role, payload);
            if (!message) return json({ skipped: 'No notification for this record.' });
            if (message.forbidden) return json({ error: 'You are not allowed to send this notification.' }, 403);
        }

        const recordOutcome = async (outcome: PushOutcome) => {
            if (!notificationRow) return;
            await recordPushOutcome(admin, notificationRow.id, outcome);
        };

        // D9 channel gate: push only when notifications.channels includes 'push'.
        const pushEnabled = await pushChannelEnabled(admin, caller);
        if (!pushEnabled) {
            await recordOutcome({ status: 'skipped', sent: 0, failed: 0, error: 'Push channel is disabled.' });
            return json({ sent: 0, skipped: 'Push channel is disabled.' });
        }

        let subscriptionsQuery = admin
            .from('push_subscriptions')
            .select('id, user_id, endpoint, p256dh, auth, role')
            .eq('is_active', true);
        if (!message.broadcast) {
            const recipients = message.userIds ?? [];
            if (recipients.length === 0) {
                await recordOutcome({ status: 'skipped', sent: 0, failed: 0, error: 'No recipients.' });
                return json({ skipped: 'No recipients.' });
            }
            subscriptionsQuery = subscriptionsQuery.in('user_id', recipients);
        }

        const { data: subscriptions, error: subscriptionError } = await subscriptionsQuery;
        if (subscriptionError) {
            await recordOutcome({
                status: 'failed',
                sent: 0,
                failed: 0,
                error: `Could not load subscriptions: ${subscriptionError.message}`,
            });
            return json({ error: `Could not load subscriptions: ${subscriptionError.message}` }, 500);
        }

        // One endpoint can be saved more than once (shared phone). Send once.
        const byEndpoint = new Map();
        for (const subscription of subscriptions ?? []) {
            byEndpoint.set(subscription.endpoint, subscription);
        }
        if (byEndpoint.size === 0) {
            await recordOutcome({ status: 'skipped', sent: 0, failed: 0, error: 'No devices registered.' });
            return json({ sent: 0, skipped: 'No devices registered.' });
        }

        webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

        const targets = [...byEndpoint.values()];
        let sent = 0;
        let failed = 0;
        let expired = 0;
        let firstError: string | null = null;

        for (let index = 0; index < targets.length; index += 50) {
            const batch = targets.slice(index, index + 50);
            await Promise.all(
                batch.map(async (subscription: any) => {
                    const url = message.broadcast
                        ? (ROLE_HOME[subscription.role] ?? '/')
                        : (message.url || ROLE_HOME[subscription.role] || '/');
                    const pushPayload: Record<string, unknown> = {
                        title: message.title,
                        body: message.body,
                        tag: message.tag,
                        url,
                    };
                    if (message.notificationId != null) {
                        pushPayload.notification_id = message.notificationId;
                        if (message.type) pushPayload.type = message.type;
                        if (message.pushData != null) pushPayload.data = message.pushData;
                    }
                    const body = JSON.stringify(pushPayload);
                    try {
                        await webpush.sendNotification(
                            {
                                endpoint: subscription.endpoint,
                                keys: { p256dh: subscription.p256dh, auth: subscription.auth },
                            },
                            body,
                            { TTL: 60 * 60 * 24, urgency: 'high' },
                        );
                        sent += 1;
                    } catch (sendError: any) {
                        failed += 1;
                        const statusCode = sendError?.statusCode;
                        if (!firstError) {
                            const detail = typeof sendError?.body === 'string' && sendError.body
                                ? sendError.body
                                : (sendError?.message ?? 'Push send failed.');
                            firstError = `${statusCode ? `HTTP ${statusCode}: ` : ''}${detail}`;
                        }
                        if (statusCode === 404 || statusCode === 410) {
                            expired += 1;
                            await admin
                                .from('push_subscriptions')
                                .update({ is_active: false })
                                .eq('id', subscription.id);
                        }
                    }
                }),
            );
        }

        await recordOutcome({
            status: sent > 0 ? 'sent' : 'failed',
            sent,
            failed,
            error: sent > 0 ? null : (firstError ?? 'No push was delivered.'),
        });

        return json({ sent, failed, expired });
    } catch (error: any) {
        console.error('push function failed', error);
        return json({ error: error?.message ?? 'Unexpected error.' }, 500);
    }
});
