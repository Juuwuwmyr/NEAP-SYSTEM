import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

/**
 * E-NEAP push sender.
 *
 * Called by the SPA after a meaningful change (new announcement, application
 * decision, document decision, document request). The caller must be the
 * staff/admin who made the change; the target students are resolved from the
 * database record, never trusted from the request body.
 *
 * Required Edge Function secrets:
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...)
 */

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const ROLE_HOME = {
    student: '/student/notifications',
    staff: '/staff',
    admin: '/admin',
};

function json(body, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
}

function humanize(value) {
    if (!value) return 'requirement';
    return String(value).replace(/_/g, ' ');
}

function excerpt(value, max = 160) {
    const text = String(value ?? '').replace(/\s+/g, ' ').trim();
    if (!text) return '';
    return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

async function buildMessage(admin, role, payload) {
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
        const message = await buildMessage(admin, profile.role, payload);
        if (!message) return json({ skipped: 'No notification for this record.' });
        if (message.forbidden) return json({ error: 'You are not allowed to send this notification.' }, 403);

        let subscriptionsQuery = admin
            .from('push_subscriptions')
            .select('id, user_id, endpoint, p256dh, auth, role')
            .eq('is_active', true);
        if (!message.broadcast) {
            const recipients = message.userIds ?? [];
            if (recipients.length === 0) return json({ skipped: 'No recipients.' });
            subscriptionsQuery = subscriptionsQuery.in('user_id', recipients);
        }

        const { data: subscriptions, error: subscriptionError } = await subscriptionsQuery;
        if (subscriptionError) {
            return json({ error: `Could not load subscriptions: ${subscriptionError.message}` }, 500);
        }

        // One endpoint can be saved more than once (shared phone). Send once.
        const byEndpoint = new Map();
        for (const subscription of subscriptions ?? []) {
            byEndpoint.set(subscription.endpoint, subscription);
        }
        if (byEndpoint.size === 0) return json({ sent: 0, skipped: 'No devices registered.' });

        webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

        const targets = [...byEndpoint.values()];
        let sent = 0;
        let failed = 0;
        let expired = 0;

        for (let index = 0; index < targets.length; index += 50) {
            const batch = targets.slice(index, index + 50);
            await Promise.all(
                batch.map(async (subscription) => {
                    const url = message.broadcast
                        ? (ROLE_HOME[subscription.role] ?? '/')
                        : (message.url ?? '/');
                    const body = JSON.stringify({
                        title: message.title,
                        body: message.body,
                        tag: message.tag,
                        url,
                    });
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
                    } catch (sendError) {
                        failed += 1;
                        const statusCode = sendError?.statusCode;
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

        return json({ sent, failed, expired });
    } catch (error) {
        console.error('push function failed', error);
        return json({ error: error?.message ?? 'Unexpected error.' }, 500);
    }
});
