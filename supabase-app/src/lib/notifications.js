import {
    fetchAnnouncements,
    fetchDocumentRequests,
    fetchDocuments,
    fetchLatestApplication,
    fetchSettings,
    fetchVerifications,
} from '@/lib/data';
import { documentLabel } from '@/constants/scholarship';
import { formatDate } from '@/lib/format';

/**
 * Students have no notifications table — their feed is derived from the
 * application, documents, requests, announcements and the deadline. The
 * student Notifications page and the top-nav bell both read from here so the
 * two never disagree. Read markers live on the device.
 */
export const READ_KEY = 'neap:read-notifications';

export function loadReadMarkers() {
    try {
        return new Set(JSON.parse(localStorage.getItem(READ_KEY) ?? '[]'));
    } catch {
        return new Set();
    }
}

export function persistReadMarkers(markers) {
    try {
        localStorage.setItem(READ_KEY, JSON.stringify([...markers]));
    } catch {
        // Private mode / storage full — read markers just will not persist.
    }
}

const ANNOUNCEMENT_TONE = {
    important: 'danger',
    reminder: 'warning',
    info: 'info',
};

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
                body: 'Congratulations! Your NEAP scholarship application has been approved. Check Scholarship Benefits for release details.',
                date: application.reviewed_at ?? application.updated_at,
                icon: 'check',
                tone: 'success',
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
    if (!userId || role !== 'student') {
        const announcements = await fetchAnnouncements();
        const all = announcementItems(announcements).sort(byDateDesc);
        return { announcements, items: [], all };
    }

    const { announcements, items } = await studentItems(userId);
    const all = [...items, ...announcementItems(announcements)].sort(byDateDesc);
    return { announcements, items: items.sort(byDateDesc), all };
}
