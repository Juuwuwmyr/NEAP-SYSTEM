import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '@/context/AuthContext';
import Avatar from '@/components/Avatar';
import { Icon, ICONS } from '@/components/icons';
import { Spinner } from '@/components/Form';
import { formatRelativeTime, humanize } from '@/lib/format';
import {
    archiveConversationForMe,
    deleteConversationForMe,
    deleteMessageForMe,
    fetchConversationMessages,
    fetchMessagingInbox,
    markConversationRead,
    searchMessagingUsers,
    sendConversationMessage,
    startDirectConversation,
    subscribeToIncomingMessages,
    unarchiveConversationForMe,
} from '@/lib/messaging';

const ROLE_TONE = {
    student: 'bg-blue-50 text-blue-700',
    staff: 'bg-emerald-50 text-emerald-700',
    admin: 'bg-red-50 text-red-700',
};

function messageTime(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
}

function dayLabel(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return 'Today';
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

function sameDay(a, b) {
    return new Date(a).toDateString() === new Date(b).toDateString();
}

function mergeMessages(current, incoming) {
    const byId = new Map(current.map((message) => [message.id, message]));
    for (const message of incoming) byId.set(message.id, message);
    return [...byId.values()].sort((a, b) => Number(a.id) - Number(b.id));
}

function RoleBadge({ role }) {
    return (
        <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${ROLE_TONE[role] ?? 'bg-slate-100 text-slate-500'}`}>
            {humanize(role || 'user')}
        </span>
    );
}

/**
 * Global Messenger-style private chat. It is mounted once in the shared panel
 * shell, so students, staff and admins all get the same persistent inbox.
 */
export default function Messaging() {
    const { user } = useAuth();
    const [open, setOpen] = useState(false);
    const [slot, setSlot] = useState(null);
    const [view, setView] = useState('inbox'); // inbox | new | chat
    const [inbox, setInbox] = useState([]);
    const [loadingInbox, setLoadingInbox] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [activeId, setActiveId] = useState(null);
    const [messages, setMessages] = useState([]);
    const [loadingMessages, setLoadingMessages] = useState(false);
    const [draft, setDraft] = useState('');
    const [sending, setSending] = useState(false);
    const [actionError, setActionError] = useState('');
    const [search, setSearch] = useState('');
    const [results, setResults] = useState([]);
    const [searching, setSearching] = useState(false);
    const [startingId, setStartingId] = useState(null);
    const [actionMessage, setActionMessage] = useState(null);
    const [deletingMessage, setDeletingMessage] = useState(false);
    const [actionConversation, setActionConversation] = useState(null);
    const [conversationBusy, setConversationBusy] = useState(false);
    const [confirmConversationDelete, setConfirmConversationDelete] = useState(false);
    const [inboxTab, setInboxTab] = useState('active'); // active | archived
    const activeIdRef = useRef(null);
    const messagesEndRef = useRef(null);
    const messagesScrollRef = useRef(null);
    const searchRequestRef = useRef(0);
    const inboxRequestRef = useRef(0);
    const messageRequestRef = useRef(0);
    const longPressTimerRef = useRef(null);
    const pressOriginRef = useRef(null);
    const didLongPressRef = useRef(false);

    const unreadTotal = inbox.reduce((total, item) => total + Number(item.unread_count ?? 0), 0);
    const activeConversations = inbox.filter((item) => !item.archived_at);
    const archivedConversations = inbox.filter((item) => Boolean(item.archived_at));
    const activeConversation = inbox.find((item) => item.conversation_id === activeId) ?? null;

    useEffect(() => {
        setSlot(document.getElementById('panel-messages-slot'));
    }, []);

    const refreshInbox = useCallback(async (silent = false) => {
        if (!user) return;
        const requestId = ++inboxRequestRef.current;
        if (!silent) setLoadingInbox(true);
        try {
            const next = await fetchMessagingInbox();
            if (requestId !== inboxRequestRef.current) return;
            setInbox(next);
            setLoadError('');
        } catch (error) {
            if (requestId !== inboxRequestRef.current || silent) return;
            setLoadError(error.message || 'Could not load your conversations.');
        } finally {
            if (!silent) setLoadingInbox(false);
        }
    }, [user]);

    useEffect(() => {
        if (!user) return;
        refreshInbox();
        const timer = window.setInterval(() => refreshInbox(true), 30_000);
        return () => window.clearInterval(timer);
    }, [refreshInbox, user]);

    useEffect(() => {
        if (!user) return;
        let channel;
        try {
            channel = subscribeToIncomingMessages((message) => {
                refreshInbox(true);
                if (activeIdRef.current !== message.conversation_id) return;

                setMessages((current) => mergeMessages(current, [message]));

                if (message.sender_id !== user.id) {
                    markConversationRead(message.conversation_id, message.id)
                        .then(() => refreshInbox(true))
                        .catch(() => {});
                }
            });
        } catch {
            // Polling below keeps messaging usable if Realtime is unavailable.
        }
        return () => channel?.unsubscribe?.();
    }, [refreshInbox, user]);

    useEffect(() => {
        if (!open || view !== 'chat' || !activeId) return;
        const timer = window.setInterval(async () => {
            try {
                const next = await fetchConversationMessages(activeId);
                if (activeIdRef.current !== activeId) return;
                setMessages((current) => mergeMessages(current, next));
                const latestVisibleId = next.at(-1)?.id;
                if (latestVisibleId != null) await markConversationRead(activeId, latestVisibleId);
                await refreshInbox(true);
            } catch {
                // The realtime subscription and manual retry remain available.
            }
        }, 20_000);
        return () => window.clearInterval(timer);
    }, [activeId, open, refreshInbox, view]);

    useEffect(() => {
        if (!open || view !== 'new') return;
        const requestId = ++searchRequestRef.current;
        setSearching(true);
        const timer = window.setTimeout(async () => {
            try {
                const next = await searchMessagingUsers(search);
                if (requestId !== searchRequestRef.current) return;
                setResults(next);
                setActionError('');
            } catch (error) {
                if (requestId !== searchRequestRef.current) return;
                setResults([]);
                setActionError(error.message || 'Could not load portal users.');
            } finally {
                if (requestId === searchRequestRef.current) setSearching(false);
            }
        }, 250);
        return () => window.clearTimeout(timer);
    }, [open, search, view]);

    useEffect(() => {
        const container = messagesScrollRef.current;
        if (container) container.scrollTop = container.scrollHeight;
    }, [loadingMessages, messages, view]);

    useEffect(() => {
        if (!open) return;
        const closeOnEscape = (event) => {
            if (event.key !== 'Escape') return;
            if (actionMessage || actionConversation) {
                if (!deletingMessage && !conversationBusy) {
                    setActionMessage(null);
                    setActionConversation(null);
                    setConfirmConversationDelete(false);
                }
                return;
            }
            setOpen(false);
        };
        window.addEventListener('keydown', closeOnEscape);
        return () => window.removeEventListener('keydown', closeOnEscape);
    }, [open, actionMessage, actionConversation, deletingMessage, conversationBusy]);

    useEffect(() => () => {
        if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    }, []);

    const cancelLongPress = () => {
        if (longPressTimerRef.current) {
            window.clearTimeout(longPressTimerRef.current);
            longPressTimerRef.current = null;
        }
        pressOriginRef.current = null;
    };

    // Hold-press (or right-click on desktop) opens an action sheet for the
    // pressed item: a message bubble or an inbox conversation row.
    const beginPress = (event, onTrigger) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        cancelLongPress();
        pressOriginRef.current = { x: event.clientX, y: event.clientY };
        longPressTimerRef.current = window.setTimeout(() => {
            longPressTimerRef.current = null;
            pressOriginRef.current = null;
            didLongPressRef.current = true;
            onTrigger();
        }, 550);
    };

    const beginLongPress = (event, message) => {
        beginPress(event, () => setActionMessage(message));
    };

    const openConversationMenu = (item) => {
        setConfirmConversationDelete(false);
        setActionConversation(item);
    };

    const beginConversationPress = (event, item) => {
        didLongPressRef.current = false;
        beginPress(event, () => openConversationMenu(item));
    };

    const moveLongPress = (event) => {
        if (!pressOriginRef.current) return;
        const dx = event.clientX - pressOriginRef.current.x;
        const dy = event.clientY - pressOriginRef.current.y;
        if (Math.hypot(dx, dy) > 10) cancelLongPress();
    };

    const deleteSelectedMessage = async () => {
        if (!actionMessage || deletingMessage) return;
        const target = actionMessage;
        setDeletingMessage(true);
        setActionError('');
        try {
            await deleteMessageForMe(target.id);
            setMessages((current) => current.filter((message) => message.id !== target.id));
            setActionMessage(null);
            await refreshInbox(true);
        } catch (error) {
            setActionError(error.message || 'Could not delete this message.');
            setActionMessage(null);
        } finally {
            setDeletingMessage(false);
        }
    };

    const closeConversationMenu = () => {
        if (conversationBusy) return;
        setActionConversation(null);
        setConfirmConversationDelete(false);
    };

    const toggleConversationArchive = async () => {
        if (!actionConversation || conversationBusy) return;
        const target = actionConversation;
        const archiving = !target.archived_at;
        setConversationBusy(true);
        setActionError('');
        try {
            if (archiving) {
                await archiveConversationForMe(target.conversation_id);
            } else {
                await unarchiveConversationForMe(target.conversation_id);
            }
            setActionConversation(null);
            setConfirmConversationDelete(false);
            await refreshInbox(true);
        } catch (error) {
            setActionError(error.message || `Could not ${archiving ? 'archive' : 'unarchive'} this conversation.`);
            setActionConversation(null);
            setConfirmConversationDelete(false);
        } finally {
            setConversationBusy(false);
        }
    };

    const deleteSelectedConversation = async () => {
        if (!actionConversation || conversationBusy) return;
        const target = actionConversation;
        setConversationBusy(true);
        setActionError('');
        try {
            await deleteConversationForMe(target.conversation_id);
            setActionConversation(null);
            setConfirmConversationDelete(false);
            if (activeIdRef.current === target.conversation_id) backToInbox();
            await refreshInbox(true);
        } catch (error) {
            setActionError(error.message || 'Could not delete this conversation.');
            setActionConversation(null);
            setConfirmConversationDelete(false);
        } finally {
            setConversationBusy(false);
        }
    };

    const openConversation = async (conversationId) => {
        const requestId = ++messageRequestRef.current;
        activeIdRef.current = conversationId;
        cancelLongPress();
        setActionMessage(null);
        setActionConversation(null);
        setConfirmConversationDelete(false);
        setActiveId(conversationId);
        setView('chat');
        setActionError('');
        setDraft('');
        setLoadingMessages(true);
        setMessages([]);
        try {
            const next = await fetchConversationMessages(conversationId);
            if (activeIdRef.current !== conversationId || requestId !== messageRequestRef.current) return;
            setMessages((current) => mergeMessages(current, next));
            const latestVisibleId = next.at(-1)?.id;
            if (latestVisibleId != null) await markConversationRead(conversationId, latestVisibleId);
            await refreshInbox(true);
        } catch (error) {
            if (activeIdRef.current === conversationId && requestId === messageRequestRef.current) {
                setActionError(error.message || 'Could not load this conversation.');
            }
        } finally {
            if (activeIdRef.current === conversationId && requestId === messageRequestRef.current) {
                setLoadingMessages(false);
            }
        }
    };

    const startConversation = async (person) => {
        if (startingId) return;
        setStartingId(person.id);
        setActionError('');
        try {
            const conversationId = await startDirectConversation(person.id);
            await refreshInbox(true);
            await openConversation(conversationId);
        } catch (error) {
            setActionError(error.message || 'Could not start this conversation.');
        } finally {
            setStartingId(null);
        }
    };

    const sendMessage = async (event) => {
        event?.preventDefault?.();
        const conversationId = activeId;
        const body = draft.trim();
        if (!body || !conversationId || sending) return;
        setSending(true);
        setActionError('');
        try {
            const message = await sendConversationMessage(conversationId, body);
            if (activeIdRef.current === conversationId) {
                setMessages((current) => mergeMessages(current, [message]));
                setDraft((current) => (current.trim() === body ? '' : current));
            }
            await refreshInbox(true);
        } catch (error) {
            if (activeIdRef.current === conversationId) {
                setActionError(error.message || 'Could not send your message.');
            }
        } finally {
            setSending(false);
        }
    };

    const backToInbox = () => {
        messageRequestRef.current += 1;
        activeIdRef.current = null;
        cancelLongPress();
        setActionMessage(null);
        setActionConversation(null);
        setConfirmConversationDelete(false);
        setActiveId(null);
        setMessages([]);
        setDraft('');
        setActionError('');
        setView('inbox');
    };

    const openNewMessage = () => {
        messageRequestRef.current += 1;
        activeIdRef.current = null;
        cancelLongPress();
        setActionMessage(null);
        setActionConversation(null);
        setConfirmConversationDelete(false);
        setActiveId(null);
        setMessages([]);
        setDraft('');
        setActionError('');
        setView('new');
    };

    const renderConversationRow = (item) => {
        const unread = Number(item.unread_count ?? 0);
        const ownLastMessage = item.last_message_sender_id === user?.id;
        return (
            <li key={item.conversation_id}>
                <button
                    type="button"
                    onClick={() => {
                        if (didLongPressRef.current) {
                            didLongPressRef.current = false;
                            return;
                        }
                        openConversation(item.conversation_id);
                    }}
                    onPointerDown={(event) => beginConversationPress(event, item)}
                    onPointerMove={moveLongPress}
                    onPointerUp={cancelLongPress}
                    onPointerCancel={cancelLongPress}
                    onPointerLeave={cancelLongPress}
                    onContextMenu={(event) => {
                        event.preventDefault();
                        cancelLongPress();
                        openConversationMenu(item);
                    }}
                    className={`flex w-full touch-manipulation select-none items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 [-webkit-touch-callout:none] ${unread > 0 ? 'bg-blue-50/40' : ''}`}
                >
                    <Avatar
                        url={item.other_user_avatar_url}
                        name={item.other_user_name}
                        className="h-11 w-11 shrink-0 rounded-full text-xs"
                        fallbackClassName="bg-gradient-to-br from-[#0E254B] to-[#2C6BA8] font-bold text-white"
                    />
                    <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                            <p className={`truncate text-[13px] leading-tight ${unread > 0 ? 'font-extrabold text-[#0E254B]' : 'font-bold text-slate-700'}`}>
                                {item.other_user_name}
                            </p>
                            <RoleBadge role={item.other_user_role} />
                        </div>
                        <div className="mt-1 flex items-center gap-2">
                            <p className={`min-w-0 flex-1 truncate text-[11.5px] ${unread > 0 ? 'font-semibold text-slate-700' : 'text-slate-400'}`}>
                                {item.last_message_body
                                    ? `${ownLastMessage ? 'You: ' : ''}${item.last_message_body}`
                                    : 'No messages yet — say hello'}
                            </p>
                            {item.last_message_at && (
                                <span className="shrink-0 text-[9.5px] font-semibold text-slate-400">
                                    {formatRelativeTime(item.last_message_at)}
                                </span>
                            )}
                        </div>
                    </div>
                    {unread > 0 && (
                        <span className="flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[#C92A2A] px-1 text-[10px] font-bold text-white">
                            {unread > 99 ? '99+' : unread}
                        </span>
                    )}
                </button>
            </li>
        );
    };

    const launcher = (
        <button
            type="button"
            onClick={() => {
                setInboxTab('active');
                setOpen(true);
            }}
            aria-label={unreadTotal > 0 ? `Messages, ${unreadTotal} unread` : 'Open messages'}
            className="relative rounded-full p-2 text-white/80 transition-colors hover:bg-white/10 hover:text-white print:hidden"
        >
            <Icon path={ICONS.chat} className="h-5 w-5" strokeWidth={1.8} />
            {unreadTotal > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#E03131] px-1 text-[9px] font-bold leading-none text-white ring-2 ring-[#0E254B]">
                    {unreadTotal > 9 ? '9+' : unreadTotal}
                </span>
            )}
        </button>
    );

    if (open) {
        return (
            <section
                className="fixed bottom-[calc(env(safe-area-inset-bottom)+88px)] right-3 z-[55] flex h-[min(610px,calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-160px))] w-[calc(100vw-1.5rem)] max-w-[390px] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_24px_70px_-20px_rgba(9,26,54,0.5)] print:hidden md:bottom-6 md:right-6 md:h-[min(640px,calc(100dvh-env(safe-area-inset-top)-3rem))]"
                aria-label="Private messages"
            >
                <header className="flex shrink-0 items-center gap-2.5 bg-[#0E254B] px-3.5 py-3 text-white">
                    {(view === 'chat' || (view === 'inbox' && inboxTab === 'archived')) && (
                        <button
                            type="button"
                            onClick={view === 'chat' ? backToInbox : () => setInboxTab('active')}
                            className="-ml-1 rounded-full p-1.5 text-white/75 transition-colors hover:bg-white/10 hover:text-white"
                            aria-label={view === 'chat' ? 'Back to conversations' : 'Back to inbox'}
                        >
                            <Icon path={ICONS.arrowLeft} className="h-5 w-5" />
                        </button>
                    )}

                    {view === 'chat' && activeConversation ? (
                        <Avatar
                            url={activeConversation.other_user_avatar_url}
                            name={activeConversation.other_user_name}
                            className="h-9 w-9 shrink-0 rounded-full text-[11px]"
                            fallbackClassName="bg-white/15 font-bold text-white"
                        />
                    ) : (
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
                            <Icon path={view === 'inbox' && inboxTab === 'archived' ? ICONS.archive : ICONS.chat} className="h-5 w-5" />
                        </span>
                    )}

                    <div className="min-w-0 flex-1">
                        <h2 className="truncate text-[14px] font-extrabold leading-tight">
                            {view === 'chat'
                                ? activeConversation?.other_user_name || 'Conversation'
                                : view === 'new'
                                    ? 'New message'
                                    : inboxTab === 'archived'
                                        ? 'Archived'
                                        : 'Messages'}
                        </h2>
                        <p className="mt-0.5 truncate text-[10.5px] leading-tight text-white/60">
                            {view === 'chat'
                                ? activeConversation ? `${humanize(activeConversation.other_user_role)} · Private chat` : 'Private chat'
                                : view === 'new'
                                    ? 'Choose any active portal account'
                                    : inboxTab === 'archived'
                                        ? 'Archived chats stay out of your inbox'
                                        : unreadTotal > 0
                                            ? `${unreadTotal} unread ${unreadTotal === 1 ? 'message' : 'messages'}`
                                            : 'Private chats with students and NEAP staff'}
                        </p>
                    </div>

                    {view === 'inbox' && (
                        <button
                            type="button"
                            onClick={openNewMessage}
                            className="rounded-full p-2 text-white/75 transition-colors hover:bg-white/10 hover:text-white"
                            aria-label="New message"
                        >
                            <Icon path={ICONS.plus} className="h-5 w-5" />
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={() => setOpen(false)}
                        className="rounded-full p-2 text-white/75 transition-colors hover:bg-white/10 hover:text-white"
                        aria-label="Close messages"
                    >
                        <Icon path={ICONS.x} className="h-5 w-5" />
                    </button>
                </header>

                {actionError && (
                    <div className="flex shrink-0 items-start gap-2 border-b border-red-100 bg-red-50 px-4 py-2.5 text-[11.5px] leading-relaxed text-red-700">
                        <Icon path={ICONS.alert} className="mt-0.5 h-4 w-4 shrink-0" />
                        <span className="flex-1">{actionError}</span>
                        <button type="button" onClick={() => setActionError('')} aria-label="Dismiss error">
                            <Icon path={ICONS.x} className="h-3.5 w-3.5" />
                        </button>
                    </div>
                )}

                {view === 'inbox' && (
                    <>
                        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-white">
                            {loadError && inbox.length === 0 ? (
                                <div className="flex h-full flex-col items-center justify-center px-7 text-center">
                                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-500">
                                        <Icon path={ICONS.info} className="h-6 w-6" />
                                    </span>
                                    <p className="mt-3 text-sm font-bold text-[#0E254B]">Messages are unavailable</p>
                                    <p className="mt-1 text-[12px] leading-relaxed text-slate-500">{loadError}</p>
                                    <button
                                        type="button"
                                        onClick={() => refreshInbox()}
                                        className="mt-4 rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                                    >
                                        Try again
                                    </button>
                                </div>
                            ) : loadingInbox && inbox.length === 0 ? (
                                <div className="flex items-center justify-center py-16">
                                    <Spinner label="Loading conversations" className="h-6 w-6 text-[#0E254B]" />
                                </div>
                            ) : inboxTab === 'archived' ? (
                                archivedConversations.length === 0 ? (
                                    <div className="flex h-full flex-col items-center justify-center px-8 text-center">
                                        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0E254B]/[0.06] text-[#0E254B]">
                                            <Icon path={ICONS.archive} className="h-7 w-7" />
                                        </span>
                                        <p className="mt-4 text-sm font-extrabold text-[#0E254B]">No archived conversations</p>
                                        <p className="mt-1 max-w-[250px] text-[12px] leading-relaxed text-slate-500">
                                            Hold a conversation in your inbox to archive or delete it.
                                        </p>
                                    </div>
                                ) : (
                                    <ul className="divide-y divide-slate-100">
                                        {archivedConversations.map(renderConversationRow)}
                                    </ul>
                                )
                            ) : inbox.length === 0 ? (
                                <div className="flex h-full flex-col items-center justify-center px-8 text-center">
                                    <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0E254B]/[0.06] text-[#0E254B]">
                                        <Icon path={ICONS.chat} className="h-7 w-7" />
                                    </span>
                                    <p className="mt-4 text-sm font-extrabold text-[#0E254B]">No conversations yet</p>
                                    <p className="mt-1 max-w-[250px] text-[12px] leading-relaxed text-slate-500">
                                        Start a private chat with a student, staff member or administrator.
                                    </p>
                                    <button
                                        type="button"
                                        onClick={openNewMessage}
                                        className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0E254B] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#143D73]"
                                    >
                                        <Icon path={ICONS.plus} className="h-4 w-4" />
                                        New message
                                    </button>
                                </div>
                            ) : (
                                <>
                                    {archivedConversations.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setInboxTab('archived')}
                                            className="flex w-full items-center gap-3 border-b border-slate-100 bg-slate-50/60 px-4 py-3 text-left transition-colors hover:bg-slate-100"
                                        >
                                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0E254B]/[0.08] text-[#0E254B]">
                                                <Icon path={ICONS.archive} className="h-4 w-4" />
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block text-[12.5px] font-bold text-slate-700">Archived</span>
                                                <span className="block text-[10.5px] text-slate-400">
                                                    {archivedConversations.length} archived {archivedConversations.length === 1 ? 'conversation' : 'conversations'}
                                                </span>
                                            </span>
                                            <Icon path={ICONS.chevronRight} className="h-4 w-4 shrink-0 text-slate-400" />
                                        </button>
                                    )}
                                    {activeConversations.length === 0 ? (
                                        <div className="px-8 py-12 text-center">
                                            <p className="text-[13px] font-bold text-[#0E254B]">No conversations in your inbox</p>
                                            <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
                                                Your other chats are archived. Tap Archived above to see them.
                                            </p>
                                        </div>
                                    ) : (
                                        <ul className="divide-y divide-slate-100">
                                            {activeConversations.map(renderConversationRow)}
                                        </ul>
                                    )}
                                </>
                            )}
                        </div>

                        {actionConversation && (
                            <div
                                className="absolute inset-0 z-20 flex items-end bg-[#071A33]/35"
                                onClick={closeConversationMenu}
                            >
                                <div
                                    className="w-full rounded-t-3xl bg-white p-3 shadow-2xl"
                                    onClick={(event) => event.stopPropagation()}
                                >
                                    <div className="flex items-center gap-3 px-1 pb-2.5">
                                        <Avatar
                                            url={actionConversation.other_user_avatar_url}
                                            name={actionConversation.other_user_name}
                                            className="h-10 w-10 shrink-0 rounded-full text-[11px]"
                                            fallbackClassName="bg-gradient-to-br from-[#0E254B] to-[#2C6BA8] font-bold text-white"
                                        />
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-[13px] font-extrabold text-[#0E254B]">{actionConversation.other_user_name}</p>
                                            <div className="mt-1"><RoleBadge role={actionConversation.other_user_role} /></div>
                                        </div>
                                    </div>

                                    {confirmConversationDelete ? (
                                        <>
                                            <p className="px-1 pb-2 text-[11.5px] leading-relaxed text-slate-500">
                                                Delete this conversation from your inbox? Its messages will be hidden from your view. It will reappear if {actionConversation.other_user_name} sends you a new message.
                                            </p>
                                            <button
                                                type="button"
                                                onClick={deleteSelectedConversation}
                                                disabled={conversationBusy}
                                                className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-50 px-3 py-2.5 text-[13px] font-bold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-60"
                                            >
                                                {conversationBusy ? (
                                                    <Spinner label="Deleting conversation" className="h-4 w-4" />
                                                ) : (
                                                    <Icon path={ICONS.trash} className="h-4 w-4" />
                                                )}
                                                {conversationBusy ? 'Deleting…' : 'Delete conversation'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setConfirmConversationDelete(false)}
                                                disabled={conversationBusy}
                                                className="mt-1.5 w-full rounded-xl px-3 py-2.5 text-[13px] font-semibold text-slate-500 transition-colors hover:bg-slate-50 disabled:opacity-60"
                                            >
                                                Cancel
                                            </button>
                                        </>
                                    ) : (
                                        <>
                                            <button
                                                type="button"
                                                onClick={toggleConversationArchive}
                                                disabled={conversationBusy}
                                                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
                                            >
                                                <Icon
                                                    path={actionConversation.archived_at ? ICONS.restore : ICONS.archive}
                                                    className="h-4 w-4 shrink-0 text-[#0E254B]"
                                                />
                                                {conversationBusy
                                                    ? 'Saving…'
                                                    : actionConversation.archived_at
                                                        ? 'Unarchive conversation'
                                                        : 'Archive conversation'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setConfirmConversationDelete(true)}
                                                disabled={conversationBusy}
                                                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] font-bold text-red-700 transition-colors hover:bg-red-50 disabled:opacity-60"
                                            >
                                                <Icon path={ICONS.trash} className="h-4 w-4 shrink-0" />
                                                Delete conversation
                                            </button>
                                            <p className="mt-1.5 px-1 text-center text-[10px] leading-relaxed text-slate-400">
                                                Changes apply to your view only. {actionConversation.archived_at
                                                    ? 'Unarchiving returns this chat to your inbox.'
                                                    : 'Archived chats move to Archived. Deleted chats reappear if a new message arrives.'}
                                            </p>
                                            <button
                                                type="button"
                                                onClick={closeConversationMenu}
                                                disabled={conversationBusy}
                                                className="mt-1.5 w-full rounded-xl px-3 py-2.5 text-[13px] font-semibold text-slate-500 transition-colors hover:bg-slate-50 disabled:opacity-60"
                                            >
                                                Cancel
                                            </button>
                                        </>
                                    )}
                                </div>
                            </div>
                        )}
                    </>
                )}

                {view === 'new' && (
                    <div className="flex min-h-0 flex-1 flex-col">
                        <div className="shrink-0 border-b border-slate-100 p-3.5">
                            <div className="relative">
                                <Icon path={ICONS.search} className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                <input
                                    type="search"
                                    value={search}
                                    onChange={(event) => setSearch(event.target.value)}
                                    placeholder="Search by name"
                                    autoFocus
                                    className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-9 pr-3 text-[12.5px] text-slate-700 outline-none transition-colors focus:border-[#0E254B] focus:bg-white focus:ring-2 focus:ring-[#0E254B]/10"
                                />
                            </div>
                            <p className="mt-2 text-[10.5px] leading-relaxed text-slate-400">
                                Only active accounts appear. Messages are private between you and the recipient.
                            </p>
                        </div>
                        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
                            {searching && results.length === 0 ? (
                                <div className="flex items-center justify-center py-12">
                                    <Spinner label="Searching users" className="h-5 w-5 text-[#0E254B]" />
                                </div>
                            ) : results.length === 0 ? (
                                <div className="px-5 py-12 text-center text-[12px] text-slate-400">No active accounts found.</div>
                            ) : (
                                <ul className="space-y-1">
                                    {results.map((person) => (
                                        <li key={person.id}>
                                            <button
                                                type="button"
                                                onClick={() => startConversation(person)}
                                                disabled={Boolean(startingId)}
                                                className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-slate-50 disabled:opacity-60"
                                            >
                                                <Avatar
                                                    url={person.avatar_url}
                                                    name={person.full_name}
                                                    className="h-10 w-10 shrink-0 rounded-full text-[11px]"
                                                    fallbackClassName="bg-gradient-to-br from-[#0E254B] to-[#2C6BA8] font-bold text-white"
                                                />
                                                <div className="min-w-0 flex-1">
                                                    <p className="truncate text-[12.5px] font-bold text-slate-700">{person.full_name}</p>
                                                    <div className="mt-1"><RoleBadge role={person.role} /></div>
                                                </div>
                                                {startingId === person.id ? (
                                                    <Spinner label="Starting conversation" className="h-4 w-4 text-[#0E254B]" />
                                                ) : (
                                                    <Icon path={ICONS.chat} className="h-4 w-4 text-slate-300" />
                                                )}
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </div>
                )}

                {view === 'chat' && (
                    <>
                        <div ref={messagesScrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#F4F6F9] px-3.5 py-4">
                            {loadingMessages ? (
                                <div className="flex h-full items-center justify-center">
                                    <Spinner label="Loading messages" className="h-6 w-6 text-[#0E254B]" />
                                </div>
                            ) : messages.length === 0 ? (
                                <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                                    <Avatar
                                        url={activeConversation?.other_user_avatar_url}
                                        name={activeConversation?.other_user_name}
                                        className="h-14 w-14 rounded-full text-sm"
                                        fallbackClassName="bg-gradient-to-br from-[#0E254B] to-[#2C6BA8] font-bold text-white"
                                    />
                                    <p className="mt-3 text-[13px] font-extrabold text-[#0E254B]">
                                        {activeConversation?.other_user_name || 'Start the conversation'}
                                    </p>
                                    <p className="mt-1 text-[11.5px] leading-relaxed text-slate-400">
                                        Send a private message. Only the two of you can see this chat.
                                    </p>
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    {messages.map((message, index) => {
                                        const own = message.sender_id === user?.id;
                                        const showDay = index === 0 || !sameDay(messages[index - 1].created_at, message.created_at);
                                        return (
                                            <Fragment key={message.id}>
                                                {showDay && (
                                                    <div className="flex justify-center py-2">
                                                        <span className="rounded-full bg-white/90 px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-slate-400 shadow-sm">
                                                            {dayLabel(message.created_at)}
                                                        </span>
                                                    </div>
                                                )}
                                                <div className={`flex ${own ? 'justify-end' : 'justify-start'}`}>
                                                    <div
                                                        onPointerDown={(event) => beginLongPress(event, message)}
                                                        onPointerMove={moveLongPress}
                                                        onPointerUp={cancelLongPress}
                                                        onPointerCancel={cancelLongPress}
                                                        onPointerLeave={cancelLongPress}
                                                        onContextMenu={(event) => {
                                                            event.preventDefault();
                                                            cancelLongPress();
                                                            setActionMessage(message);
                                                        }}
                                                        className={`max-w-[82%] select-none rounded-2xl px-3.5 py-2.5 shadow-sm touch-manipulation [-webkit-touch-callout:none] md:select-text ${own ? 'rounded-br-md bg-[#0E254B] text-white' : 'rounded-bl-md border border-slate-200 bg-white text-slate-700'}`}
                                                    >
                                                        <p className="whitespace-pre-wrap break-words text-[12.5px] leading-relaxed">{message.body}</p>
                                                        <p className={`mt-1 text-right text-[9px] font-medium ${own ? 'text-white/55' : 'text-slate-400'}`}>
                                                            {messageTime(message.created_at)}
                                                        </p>
                                                    </div>
                                                </div>
                                            </Fragment>
                                        );
                                    })}
                                    <div ref={messagesEndRef} />
                                </div>
                            )}
                        </div>
                        <form onSubmit={sendMessage} className="shrink-0 border-t border-slate-200 bg-white p-3">
                            <div className="flex items-end gap-2">
                                <textarea
                                    value={draft}
                                    onChange={(event) => setDraft(event.target.value)}
                                    onKeyDown={(event) => {
                                        if (event.key === 'Enter' && !event.shiftKey) {
                                            event.preventDefault();
                                            sendMessage();
                                        }
                                    }}
                                    rows={1}
                                    maxLength={4000}
                                    placeholder="Type a message…"
                                    className="max-h-28 min-h-[42px] flex-1 resize-none rounded-2xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-slate-700 outline-none transition-colors focus:border-[#0E254B] focus:bg-white focus:ring-2 focus:ring-[#0E254B]/10"
                                />
                                <button
                                    type="submit"
                                    disabled={!draft.trim() || sending}
                                    className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-2xl bg-[#0E254B] text-white transition-colors hover:bg-[#143D73] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                                    aria-label="Send message"
                                >
                                    {sending ? <Spinner label="Sending message" className="h-4 w-4" /> : <Icon path={ICONS.send} className="h-4 w-4" />}
                                </button>
                            </div>
                            {draft.length > 3600 && (
                                <p className="mt-1 text-right text-[9.5px] text-slate-400">{draft.length}/4,000</p>
                            )}
                        </form>

                        {actionMessage && (
                            <div
                                className="absolute inset-0 z-20 flex items-end bg-[#071A33]/35"
                                onClick={() => !deletingMessage && setActionMessage(null)}
                            >
                                <div
                                    className="w-full rounded-t-3xl bg-white p-3 shadow-2xl"
                                    onClick={(event) => event.stopPropagation()}
                                >
                                    <p className="line-clamp-2 px-1 pb-2 text-[11px] leading-relaxed text-slate-500">
                                        “{actionMessage.body}”
                                    </p>
                                    <button
                                        type="button"
                                        onClick={deleteSelectedMessage}
                                        disabled={deletingMessage}
                                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-50 px-3 py-2.5 text-[13px] font-bold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-60"
                                    >
                                        <Icon path={ICONS.trash} className="h-4 w-4" />
                                        {deletingMessage ? 'Deleting…' : 'Delete message'}
                                    </button>
                                    <p className="mt-1.5 px-1 text-center text-[10px] leading-relaxed text-slate-400">
                                        Hidden from your chat only. New messages still arrive.
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => setActionMessage(null)}
                                        disabled={deletingMessage}
                                        className="mt-1.5 w-full rounded-xl px-3 py-2.5 text-[13px] font-semibold text-slate-500 transition-colors hover:bg-slate-50"
                                    >
                                        Cancel
                                    </button>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </section>
        );
    }

    return slot ? createPortal(launcher, slot) : null;
}
