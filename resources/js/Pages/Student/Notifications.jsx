import { useState } from 'react';
import StudentLayout from '@/Layouts/StudentLayout';

const ANNOUNCEMENTS = [
    {
        id: 1,
        title: 'AY 2026–2027 Application Period is now OPEN',
        body: 'All eligible students of Naujan, Oriental Mindoro may now apply for the NEAP Scholarship. Deadline: December 31, 2026.',
        date: 'December 1, 2026',
        badge: 'Important',
        badgeCls: 'bg-red-100 text-red-700',
    },
    {
        id: 2,
        title: 'Reminder: Submit Requirements in Person',
        body: 'All applicants are reminded that document submission is strictly face-to-face at the NEAP Office, Municipal Hall, Santiago, Naujan. Office hours: Mon–Fri, 8:00 AM – 5:00 PM.',
        date: 'November 20, 2026',
        badge: 'Reminder',
        badgeCls: 'bg-blue-100 text-blue-700',
    },
    {
        id: 3,
        title: 'NEAP Office Holiday Schedule',
        body: 'The NEAP Office will be closed on December 25–26, 2026 and January 1, 2027. Please plan your document submissions accordingly.',
        date: 'November 15, 2026',
        badge: 'Info',
        badgeCls: 'bg-slate-100 text-slate-500',
    },
];

const NOTIFICATIONS = [
    {
        id: 1,
        title: 'Application Deadline Approaching',
        body: 'Your NEAP scholarship application deadline is December 31, 2026. Make sure to submit all requirements before the deadline.',
        date: '2 days ago',
        read: false,
        icon: '📅',
    },
    {
        id: 2,
        title: 'Account Successfully Created',
        body: 'Welcome to the E-NEAP Student Portal! Your account has been created. You may now begin your scholarship application.',
        date: '1 week ago',
        read: true,
        icon: '✅',
    },
];

export default function Notifications({ auth }) {
    const [activeTab, setActiveTab] = useState('notifications');

    return (
        <StudentLayout title="Notifications & Announcements" auth={auth}>
            <div className="max-w-3xl space-y-5">

                {/* Tabs */}
                <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
                    <div className="flex border-b border-slate-100">
                        <button
                            onClick={() => setActiveTab('notifications')}
                            className={`flex-1 py-3.5 text-sm font-semibold transition-colors ${
                                activeTab === 'notifications'
                                    ? 'text-[#0E254B] border-b-2 border-[#0E254B] bg-[#0E254B]/5'
                                    : 'text-slate-500 hover:text-slate-700'
                            }`}
                        >
                            Notifications
                            <span className="ml-2 inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#C92A2A] text-white text-xs font-bold">
                                {NOTIFICATIONS.filter(n => !n.read).length}
                            </span>
                        </button>
                        <button
                            onClick={() => setActiveTab('announcements')}
                            className={`flex-1 py-3.5 text-sm font-semibold transition-colors ${
                                activeTab === 'announcements'
                                    ? 'text-[#0E254B] border-b-2 border-[#0E254B] bg-[#0E254B]/5'
                                    : 'text-slate-500 hover:text-slate-700'
                            }`}
                        >
                            Announcements
                        </button>
                    </div>

                    {activeTab === 'notifications' && (
                        <div>
                            {NOTIFICATIONS.length === 0 ? (
                                <div className="p-8 text-center text-slate-400 text-sm">No notifications yet.</div>
                            ) : (
                                NOTIFICATIONS.map((n) => (
                                    <div key={n.id} className={`flex items-start gap-4 px-6 py-4 border-b border-slate-50 last:border-0 ${!n.read ? 'bg-blue-50/40' : ''}`}>
                                        <span className="text-2xl shrink-0 mt-0.5">{n.icon}</span>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2 mb-0.5">
                                                <p className={`text-sm font-semibold ${!n.read ? 'text-[#0E254B]' : 'text-slate-700'}`}>{n.title}</p>
                                                {!n.read && <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />}
                                            </div>
                                            <p className="text-xs text-slate-500 leading-relaxed">{n.body}</p>
                                            <p className="text-xs text-slate-400 mt-1">{n.date}</p>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    )}

                    {activeTab === 'announcements' && (
                        <div>
                            {ANNOUNCEMENTS.map((a) => (
                                <div key={a.id} className="px-6 py-5 border-b border-slate-50 last:border-0">
                                    <div className="flex items-start gap-3 mb-2">
                                        <span className={`shrink-0 px-2.5 py-0.5 rounded-full text-xs font-bold ${a.badgeCls}`}>{a.badge}</span>
                                        <p className="font-semibold text-sm text-slate-800">{a.title}</p>
                                    </div>
                                    <p className="text-sm text-slate-600 leading-relaxed ml-0.5">{a.body}</p>
                                    <p className="text-xs text-slate-400 mt-2">{a.date}</p>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

            </div>
        </StudentLayout>
    );
}
