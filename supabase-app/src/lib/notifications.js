import {
    fetchAnnouncements,
    fetchDocumentRequests,
    fetchDocuments,
    fetchLatestApplication,
    fetchMyNotifications,
    fetchSettings,
    fetchVerifications,
    markNotificationRead,
} from '@/lib/data';
import { documentLabel } from '@/constants/scholarship';
import { formatDate } from '@/lib/format';

/**
 * Notification feed for the top-nav bell and the Notifications page.
 *
 * When the Phase 3 `notifications` table is available, the signed-in user's own
 * rows are the source of truth (unread = `read_at is null`); read state is
 * mirrored into the device markers so the bell and page never disagree. If the
 * table has not been migrated yet, students fall back to a feed derived from
 * their application, documents, requests, announcements and the deadline.
 * Message bodies are only rendered for their owner and are never logged.
 */
export const READ_KEY = 'neap:read-notifications';

export function loadReadMarkers() {
    try {
        return new Set(JSON.parse(localStorage.getItem(READ_KEY) ?? '[]'));
    } catch {
        return new Set();
    }
}

function writeReadMarkers(markers) {
    try {
        localStorage.setItem(READ_KEY, JSON.stringify([...markers]));
    } catch {
        // Private mode / storage full — read markers just will not persist.
    }
}

/**
 * Save read markers on the device and forward newly read server notification
 * ids to the `mark_notification_read` RPC (best effort — local state already
 * updated).
 */
export function persistReadMarkers(markers) {
    const previous = loadReadMarkers();
    writeReadMarkers(markers);
    const newlyRead = [];
    markers.forEach((id) => {
        if (previous.has(id)) return;
        const match = /^notification-(\d+)$/.exec(String(id));
        if (match) newlyRead.push(Number(match[1]));
    });
    newlyRead.forEach((notificationId) => {
        Promise.resolve(markNotificationRead(notificationId)).catch(() => {});
    });
}

const ANNOUNCEMENT_TONE = {
    important: 'danger',
    reminder: 'warning',
    info: 'info',
};

/** Map a server notification `type` to the bell/card icon + tone. */
function serverNotificationMeta(type) {
    const value = String(type ?? '');
    if (/(approved|promoted|verified|registered|released|completed|paid|granted|recorded)/.test(value)) {
        return { icon: value.startsWith('document.') ? 'shield' : 'check', tone: 'success' };
    }
    if (/(rejected|disapproved|archived|closed|failed|revoked|deleted)/.test(value)) {
        return { icon: 'alert', tone: 'danger' };
    }
    if (/(correction|reopened|requested|returned)/.test(value)) {
        return { icon: value.startsWith('application.') ? 'alert' : 'mail', tone: 'warning' };
    }
    if (/(service|participation)/.test(value)) {
        return { icon: 'calendar', tone: 'info' };
    }
    if (/(document|grant)/.test(value)) {
        return { icon: value.startsWith('document.') ? 'shield' : 'document', tone: 'info' };
    }
    return { icon: 'document', tone: 'info' };
}

function isMissingNotificationsError(error) {
    const code = String(error?.code ?? '');
    const message = error?.message ?? '';
    return (
        ['42P01', 'PGRST205', 'PGRST204'].includes(code) ||
        (/notifications/i.test(message) && /(does not exist|schema cache|relation)/i.test(message))
    );
}

function mergeServerReadMarkers(items) {
    const markers = loadReadMarkers();
    let changed = false;
    items.forEach((item) => {
        if (item.readAt && !markers.has(item.id)) {
            markers.add(item.id);
            changed = true;
        }
    });
    if (changed) writeReadMarkers(markers);
}

/** Server notifications table rows mapped to feed items, or null if not migrated. */
async function serverItems(userId) {
    let rows;
    try {
        rows = await fetchMyNotifications(userId);
    } catch (error) {
        if (isMissingNotificationsError(error)) return null;
        throw error;
    }
    const items = (rows ?? []).map((row) => {
        const meta = serverNotificationMeta(row.type);
        return {
            id: `notification-${row.id}`,
            notificationId: row.id,
            title: row.title,
            body: row.body ?? '',
            date: row.created_at,
            icon: meta.icon,
            tone: meta.tone,
            link: row.link ?? null,
            type: row.type,
            readAt: row.read_at ?? null,
            isServer: true,
        };
    });
    mergeServerReadMarkers(items);
    return items;
}

let feedCache = null;
const FEED_TTL = 45_000;

function byDateDesc(a, b) {
    return new Date(b.date ?? 0) - new Date(a.date ?? 0);
}

function announcementItems(announcements) {
    return (announcements ?? []).map((announcement) => ({
        id: `announcement-${announcement.id}`,
        title: announcement.title,
        body: announcement.body,
        date: announcement.published_at ?? announcement.created_at,
        icon: 'megaphone',
        tone: ANNOUNCEMENT_TONE[announcement.category] ?? 'info',
        isAnnouncement: true,
    }));
}

/** Derived updates for one student, matching the Notifications page. */
async function studentItems(userId) {
    const [news, application, config] = await Promise.all([
        fetchAnnouncements(),
        fetchLatestApplication(userId),
        fetchSettings(),
    ]);

    const items = [];
    const documents = [];
    const verifications = [];
    const requests = [];
    const isRenewal = application?.application_type === 'renewal';

    if (application) {
        if (application.status === 'approved') {
            items.push({
                id: `app-approved-${application.id}`,
                title: 'Your application has been approved',
                body: 'Congratulations! Your NEAP scholarship application has been approved. Check Scholarship Benefits for your current benefit information.',
                date: application.reviewed_at ?? application.updated_at,
                icon: 'check',
                tone: 'success',
            });
        } else if (application.status === 'waitlisted') {
            items.push({
                id: `app-waitlisted-${application.id}`,
                title: 'Your application is on the waitlist',
                body: application.waitlist_rank
                    ? `You are currently at waitlist rank #${application.waitlist_rank}. NEAP will notify you if a scholarship slot opens.`
                    : 'You are on the waitlist. NEAP will notify you if a scholarship slot opens.',
                date: application.reviewed_at ?? application.updated_at,
                icon: 'document',
                tone: 'info',
            });
        } else if (application.status === 'rejected') {
            items.push({
                id: `app-rejected-${application.id}`,
                title: 'Your application was not approved',
                body: application.remarks || application.evaluation_remarks || 'Please contact the NEAP Office for more information.',
                date: application.reviewed_at ?? application.updated_at,
                icon: 'alert',
                tone: 'danger',
            });
        } else if (application.submitted_at) {
            items.push({
                id: `app-submitted-${application.id}`,
                title: 'Application received by the NEAP Office',
                body: `Reference ${application.reference_no ?? ''} — your application is now in the review queue.`.trim(),
                date: application.submitted_at,
                icon: 'document',
                tone: 'info',
            });
        }

        const [docs, docRequests] = await Promise.all([
            fetchDocuments(application.id),
            fetchDocumentRequests(application.id),
        ]);
        documents.push(...docs);
        requests.push(...docRequests);
        verifications.push(...(await fetchVerifications(docs.map((doc) => doc.id))));
    }

    requests
        .filter((request) => request.status === 'requested')
        .forEach((request) => {
            items.push({
                id: `request-${request.id}`,
                title: `Document requested: ${documentLabel(request.document_type, isRenewal)}`,
                body: request.message || 'Please capture and submit this requirement.',
                date: request.created_at,
                icon: 'mail',
                tone: 'warning',
                link: '/student/requirements',
            });
        });

    const documentNames = Object.fromEntries(documents.map((doc) => [doc.id, doc.document_type]));
    verifications
        .filter((row) => ['for_correction', 'rejected', 'investigation'].includes(row.verification_status))
        .forEach((row) => {
            items.push({
                id: `verification-${row.id}`,
                title: `${documentLabel(documentNames[row.document_id], isRenewal)} needs attention`,
                body: row.verification_remarks || 'NEAP Staff flagged this document. Capture a new version.',
                date: row.verification_date,
                icon: 'shield',
                tone: 'warning',
                link: '/student/requirements',
            });
        });

    if (config.application_deadline) {
        items.push({
            id: `deadline-${config.application_deadline}`,
            title: 'Application deadline',
            body: `Applications and complete requirements are due on ${formatDate(config.application_deadline)}.`,
            date: config.application_deadline,
            icon: 'calendar',
            tone: 'info',
        });
    }

    return { announcements: news, items };
}

/**
 * Fetch everything the bell needs.
 * @returns {Promise<{announcements: Array, items: Array, all: Array}>}
 */
export async function fetchNotificationFeed(userId, role, { force = false } = {}) {
    // Panels remount on every navigation; a short shared cache keeps the bell
    // from re-querying the whole feed on each page change.
    const key = `${userId ?? 'guest'}:${role ?? ''}`;
    if (!force && feedCache && feedCache.key === key && Date.now() - feedCache.at < FEED_TTL) {
        return feedCache.value;
    }

    const value = await computeFeed(userId, role);
    feedCache = { key, at: Date.now(), value };
    return value;
}

async function computeFeed(userId, role) {
    if (!userId) {
        const announcements = await fetchAnnouncements();
        const all = announcementItems(announcements).sort(byDateDesc);
        return { announcements, items: [], all };
    }

    if (role === 'student') {
        const server = await serverItems(userId);
        if (server) {
            const announcements = await fetchAnnouncements();
            const all = [...server, ...announcementItems(announcements)].sort(byDateDesc);
            return { announcements, items: [...server].sort(byDateDesc), all };
        }
        const { announcements, items } = await studentItems(userId);
        const all = [...items, ...announcementItems(announcements)].sort(byDateDesc);
        return { announcements, items: items.sort(byDateDesc), all };
    }

    const [server, announcements] = await Promise.all([serverItems(userId), fetchAnnouncements()]);
    const items = server ?? [];
    const all = [...items, ...announcementItems(announcements)].sort(byDateDesc);
    return { announcements, items: [...items].sort(byDateDesc), all };
}
