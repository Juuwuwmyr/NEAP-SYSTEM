import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import {
    fetchAnnouncements,
    fetchDocumentRequests,
    fetchDocuments,
    fetchLatestApplication,
    fetchSettings,
    fetchVerifications,
} from '@/lib/data';
import { documentLabel } from '@/constants/scholarship';
import { formatDate, formatDateTime } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { RecordCard } from '@/components/RecordCard';
import PageSkeleton from '@/components/PageSkeleton';
import { FormError } from '@/components/Form';

const ANNOUNCEMENT_STYLES = {
    important: { badge: 'Important', cls: 'bg-red-100 text-red-700' },
    reminder: { badge: 'Reminder', cls: 'bg-blue-100 text-blue-700' },
    info: { badge: 'Info', cls: 'bg-slate-100 text-slate-500' },
};

const READ_KEY = 'neap:read-notifications';

function loadRead() {
    try {
        return new Set(JSON.parse(localStorage.getItem(READ_KEY) ?? '[]'));
    } catch {
        return new Set();
    }
}

export default function Notifications() {
    const { user } = useAuth();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [tab, setTab] = useState('notifications');
    const [announcements, setAnnouncements] = useState([]);
    const [application, setApplication] = useState(null);
    const [documents, setDocuments] = useState([]);
    const [verifications, setVerifications] = useState([]);
    const [requests, setRequests] = useState([]);
    const [settings, setSettings] = useState({});
    const [read, setRead] = useState(loadRead);

    useEffect(() => {
        let active = true;
        (async () => {
            if (!user) return;
            try {
                const [news, app, config] = await Promise.all([
                    fetchAnnouncements(),
                    fetchLatestApplication(user.id),
                    fetchSettings(),
                ]);
                if (!active) return;
                setAnnouncements(news);
                setApplication(app);
                setSettings(config);
                if (app) {
                    const docs = await fetchDocuments(app.id);
                    const [history, docRequests] = await Promise.all([
                        fetchVerifications(docs.map((doc) => doc.id)),
                        fetchDocumentRequests(app.id),
                    ]);
                    if (!active) return;
                    setDocuments(docs);
                    setVerifications(history);
                    setRequests(docRequests);
                }
            } catch (loadError) {
                if (active) setError(loadError.message);
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, [user]);

    const isRenewal = application?.application_type === 'renewal';

    const notifications = useMemo(() => {
        const items = [];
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

        if (settings.application_deadline) {
            items.push({
                id: `deadline-${settings.application_deadline}`,
                title: 'Application deadline',
                body: `Applications and complete requirements are due on ${formatDate(settings.application_deadline)}.`,
                date: settings.application_deadline,
                icon: 'calendar',
                tone: 'info',
            });
        }

        return items.sort((a, b) => new Date(b.date) - new Date(a.date));
    }, [application, requests, verifications, documents, settings, isRenewal]);

    const unread = notifications.filter((item) => !read.has(item.id));

    const markAllRead = () => {
        const next = new Set(read);
        notifications.forEach((item) => next.add(item.id));
        setRead(next);
        localStorage.setItem(READ_KEY, JSON.stringify([...next]));
    };

    const markRead = (id) => {
        if (read.has(id)) return;
        const next = new Set(read);
        next.add(id);
        setRead(next);
        localStorage.setItem(READ_KEY, JSON.stringify([...next]));
    };

    const tabClass = (key) =>
        `flex flex-1 items-center justify-center gap-2 py-3.5 text-sm font-semibold transition-colors ${
            tab === key
                ? 'border-b-2 border-[#0E254B] bg-[#0E254B]/[0.03] text-[#0E254B]'
                : 'text-slate-500 hover:text-slate-700'
        }`;

    if (loading) {
        return (
            <StudentLayout title="Notifications" subtitle="Updates from the NEAP Office.">
                <PageSkeleton rows={3} />
            </StudentLayout>
        );
    }

    return (
        <StudentLayout
            title="Notifications & Announcements"
            subtitle="Updates from the NEAP Office about deadlines, requirements and schedules."
        >
            <div className="w-full space-y-5">
                <FormError>{error}</FormError>

                <div className="overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-sm">
                    <div className="flex border-b border-slate-100">
                        <button type="button" onClick={() => setTab('notifications')} className={tabClass('notifications')}>
                            Notifications
                            {unread.length > 0 && (
                                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#C92A2A] text-[10px] font-bold text-white">
                                    {unread.length}
                                </span>
                            )}
                        </button>
                        <button type="button" onClick={() => setTab('announcements')} className={tabClass('announcements')}>
                            Announcements
                            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">{announcements.length}</span>
                        </button>
                    </div>

                    {tab === 'notifications' && (
                        <div className="p-3">
                            {notifications.length === 0 ? (
                                <p className="px-6 py-12 text-center text-sm text-slate-400">No notifications yet.</p>
                            ) : (
                                <>
                                    {unread.length > 0 && (
                                        <div className="mb-2 flex justify-end px-1">
                                            <button type="button" onClick={markAllRead} className="text-[11.5px] font-bold text-[#2C6BA8] hover:underline">
                                                Mark all as read
                                            </button>
                                        </div>
                                    )}
                                    <div className="space-y-3">
                                        {notifications.map((item, index) => {
                                            const isUnread = !read.has(item.id);
                                            const body = (
                                                <RecordCard
                                                    code={`NTF-${String(index + 1).padStart(4, '0')}`}
                                                    codeIcon={item.icon}
                                                    status={isUnread ? 'New' : 'Read'}
                                                    statusClass={isUnread ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-500'}
                                                    accent={isUnread && item.tone === 'warning'}
                                                    title={item.title}
                                                    subtitle={item.body}
                                                    meta={[{ icon: 'clock', text: formatDateTime(item.date) }]}
                                                />
                                            );
                                            return (
                                                <div key={item.id} onClick={() => markRead(item.id)} role="presentation">
                                                    {item.link ? <Link to={item.link} className="block">{body}</Link> : body}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    {tab === 'announcements' && (
                        <div>
                            {announcements.length === 0 ? (
                                <p className="px-6 py-12 text-center text-sm text-slate-400">No announcements from the NEAP Office yet.</p>
                            ) : (
                                <div className="space-y-3 p-3">
                                    {announcements.map((announcement) => {
                                        const style = ANNOUNCEMENT_STYLES[announcement.category] ?? ANNOUNCEMENT_STYLES.info;
                                        return (
                                            <RecordCard
                                                key={announcement.id}
                                                code={`ANN-${String(announcement.id).padStart(4, '0')}`}
                                                codeIcon="tag"
                                                status={style.badge}
                                                statusClass={style.cls}
                                                title={announcement.title}
                                                subtitle={announcement.body}
                                                meta={announcement.published_at ? [{ icon: 'calendar', text: formatDate(announcement.published_at) }] : []}
                                            />
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0E254B] text-white">
                        <Icon path={ICONS.bell} className="h-4 w-4" />
                    </span>
                    <p className="text-[12px] leading-relaxed text-slate-500">
                        Notifications are generated from your application, requirements and NEAP announcements. Read markers are
                        stored on this device.
                    </p>
                </div>
            </div>
        </StudentLayout>
    );
}
