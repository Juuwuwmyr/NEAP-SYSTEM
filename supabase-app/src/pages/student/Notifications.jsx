import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import StudentLayout from '@/layouts/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import { fetchNotificationFeed, loadReadMarkers, persistReadMarkers } from '@/lib/notifications';
import { formatDate, formatDateTime } from '@/lib/format';
import { Icon, ICONS } from '@/components/icons';
import { RecordCard } from '@/components/RecordCard';
import PageSkeleton from '@/components/PageSkeleton';
import Pagination from '@/components/Pagination';
import { FormError } from '@/components/Form';
import PushNotificationsCard from '@/components/PushNotifications';

const PAGE_SIZE = 8;

const ANNOUNCEMENT_STYLES = {
    important: { badge: 'Important', cls: 'bg-red-100 text-red-700' },
    reminder: { badge: 'Reminder', cls: 'bg-blue-100 text-blue-700' },
    info: { badge: 'Info', cls: 'bg-slate-100 text-slate-500' },
};

export default function Notifications() {
    const { user, role } = useAuth();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [tab, setTab] = useState('notifications');
    const [announcements, setAnnouncements] = useState([]);
    const [notifications, setNotifications] = useState([]);
    const [read, setRead] = useState(loadReadMarkers);
    const [notifPage, setNotifPage] = useState(1);
    const [annPage, setAnnPage] = useState(1);

    useEffect(() => {
        let active = true;
        (async () => {
            if (!user) return;
            try {
                const feed = await fetchNotificationFeed(user.id, role);
                if (!active) return;
                setAnnouncements(feed.announcements);
                setNotifications(feed.items);
            } catch (loadError) {
                if (active) setError(loadError.message);
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => {
            active = false;
        };
    }, [user, role]);

    const unread = notifications.filter((item) => !read.has(item.id));

    const notifTotalPages = Math.max(1, Math.ceil(notifications.length / PAGE_SIZE));
    const notifCurrentPage = Math.min(notifPage, notifTotalPages);
    const pagedNotifications = notifications.slice(
        (notifCurrentPage - 1) * PAGE_SIZE,
        notifCurrentPage * PAGE_SIZE
    );
    const annTotalPages = Math.max(1, Math.ceil(announcements.length / PAGE_SIZE));
    const annCurrentPage = Math.min(annPage, annTotalPages);
    const pagedAnnouncements = announcements.slice(
        (annCurrentPage - 1) * PAGE_SIZE,
        annCurrentPage * PAGE_SIZE
    );

    const saveRead = (next) => {
        setRead(next);
        persistReadMarkers(next);
    };

    const markAllRead = () => {
        const next = new Set(read);
        notifications.forEach((item) => next.add(item.id));
        saveRead(next);
    };

    const markRead = (id) => {
        if (read.has(id)) return;
        const next = new Set(read);
        next.add(id);
        saveRead(next);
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
                                        {pagedNotifications.map((item, index) => {
                                            const globalIndex = (notifCurrentPage - 1) * PAGE_SIZE + index;
                                            const isUnread = !read.has(item.id);
                                            const body = (
                                                <RecordCard
                                                    code={`NTF-${String(globalIndex + 1).padStart(4, '0')}`}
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
                                    {notifications.length > PAGE_SIZE && (
                                        <div className="mt-3 border-t border-slate-100 px-1 pt-3">
                                            <Pagination
                                                page={notifCurrentPage}
                                                pageSize={PAGE_SIZE}
                                                total={notifications.length}
                                                onPageChange={setNotifPage}
                                                noun="notification"
                                                tone="soft"
                                            />
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    )}

                    {tab === 'announcements' && (
                        <div>
                            {announcements.length === 0 ? (
                                <p className="px-6 py-12 text-center text-sm text-slate-400">No announcements from the NEAP Office yet.</p>
                            ) : (
                                <>
                                    <div className="space-y-3 p-3">
                                        {pagedAnnouncements.map((announcement) => {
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
                                    {announcements.length > PAGE_SIZE && (
                                        <div className="border-t border-slate-100 px-4 py-3">
                                            <Pagination
                                                page={annCurrentPage}
                                                pageSize={PAGE_SIZE}
                                                total={announcements.length}
                                                onPageChange={setAnnPage}
                                                noun="announcement"
                                                tone="soft"
                                            />
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    )}
                </div>

                <PushNotificationsCard />

                <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0E254B] text-white">
                        <Icon path={ICONS.bell} className="h-4 w-4" />
                    </span>
                    <p className="text-[12px] leading-relaxed text-slate-500">
                        Notifications from the NEAP Office are synced to your account. Read markers are also stored on this
                        device so updates you have already opened stay marked as read.
                    </p>
                </div>
            </div>
        </StudentLayout>
    );
}
