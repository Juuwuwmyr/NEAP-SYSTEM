import { useState } from 'react';
import StudentLayout from '@/Layouts/StudentLayout';
import { RecordCard } from '@/Components/RecordCard';

const ANNOUNCEMENT_STYLES = {
    important: { badge: 'Important', cls: 'bg-red-100 text-red-700' },
    reminder: { badge: 'Reminder', cls: 'bg-blue-100 text-blue-700' },
    info: { badge: 'Info', cls: 'bg-slate-100 text-slate-500' },
};

const NOTIFICATIONS = [
    {
        id: 1,
        title: 'Application Deadline Approaching',
        body: 'Your NEAP scholarship application deadline is December 31, 2026. Make sure to submit all requirements before the deadline.',
        date: '2 days ago',
        read: false,
        icon: (
            <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5m-9-6h.008v.008H12v-.008ZM12 15h.008v.008H12V15Zm0 2.25h.008v.008H12v-.008ZM9.75 15h.008v.008H9.75V15Zm0 2.25h.008v.008H9.75v-.008ZM7.5 15h.008v.008H7.5V15Zm0 2.25h.008v.008H7.5v-.008Zm6.75-4.5h.008v.008h-.008v-.008Zm0 2.25h.008v.008h-.008V15Zm0 2.25h.008v.008h-.008v-.008Zm2.25-4.5h.008v.008H16.5v-.008Zm0 2.25h.008v.008H16.5V15Z" />
            </svg>
        ),
    },
    {
        id: 2,
        title: 'Account Successfully Created',
        body: 'Welcome to the E-NEAP Student Portal! Your account has been created. You may now begin your scholarship application.',
        date: '1 week ago',
        read: true,
        icon: (
            <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
            </svg>
        ),
    },
];

export default function Notifications({ auth, announcements = [] }) {
    const [activeTab, setActiveTab] = useState('notifications');
    const unreadCount = NOTIFICATIONS.filter(n => !n.read).length;

    const tabClass = (key) => `flex-1 inline-flex items-center justify-center gap-2 py-3.5 text-sm font-semibold transition-colors ${
        activeTab === key
            ? 'text-[#0E254B] border-b-2 border-[#0E254B] bg-[#0E254B]/[0.03]'
            : 'text-slate-500 hover:text-slate-700'
    }`;

    return (
        <StudentLayout
            title="Notifications & Announcements"
            subtitle="Updates from the NEAP Office about deadlines, requirements and schedules."
            auth={auth}
        >
            <div className="w-full space-y-5">

                {/* Tabs */}
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200/70 overflow-hidden">
                    <div className="flex border-b border-slate-100">
                        <button type="button" onClick={() => setActiveTab('notifications')} className={tabClass('notifications')}>
                            Notifications
                            {unreadCount > 0 && (
                                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#C92A2A] text-white text-[10px] font-bold">
                                    {unreadCount}
                                </span>
                            )}
                        </button>
                        <button type="button" onClick={() => setActiveTab('announcements')} className={tabClass('announcements')}>
                            Announcements
                        </button>
                    </div>

                    {activeTab === 'notifications' && (
                        <div>
                            {NOTIFICATIONS.length === 0 ? (
                                <div className="p-10 text-center text-slate-400 text-sm">No notifications yet.</div>
                            ) : (
                                <div className="space-y-3 p-3">
                                    {NOTIFICATIONS.map((n, index) => (
                                        <RecordCard
                                            key={n.id}
                                            code={`NTF-${String(n.id).padStart(4, '0')}`}
                                            codeIcon="mail"
                                            status={n.read ? 'Read' : 'New'}
                                            statusClass={n.read ? 'bg-slate-100 text-slate-500' : 'bg-blue-50 text-blue-700'}
                                            accent={!n.read}
                                            title={n.title}
                                            subtitle={n.body}
                                            meta={[{ icon: 'clock', text: n.date }]}
                                        />
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {activeTab === 'announcements' && (
                        <div>
                            {announcements.length === 0 ? (
                                <p className="px-6 py-12 text-center text-sm text-slate-400">No announcements from the NEAP Office yet.</p>
                            ) : (
                                <div className="space-y-3 p-3">
                                    {announcements.map((a) => {
                                        const style = ANNOUNCEMENT_STYLES[a.category] ?? ANNOUNCEMENT_STYLES.info;
                                        const date = a.published_at
                                            ? new Date(a.published_at).toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' })
                                            : '';
                                        return (
                                            <RecordCard
                                                key={a.id}
                                                code={`ANN-${String(a.id).padStart(4, '0')}`}
                                                codeIcon="tag"
                                                status={style.badge}
                                                statusClass={style.cls}
                                                title={a.title}
                                                subtitle={a.body}
                                                meta={date ? [{ icon: 'calendar', text: date }] : []}
                                            />
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}
                </div>

            </div>
        </StudentLayout>
    );
}
