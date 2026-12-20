import { supabase } from './supabase';

function client() {
    if (!supabase) throw new Error('Messaging is not connected to Supabase.');
    return supabase;
}

function messageError(error, fallback) {
    if (!error) return fallback;
    if (['42P01', '42883', 'PGRST202'].includes(error.code)) {
        return 'Messaging is not available yet. Ask the NEAP administrator to run the messaging migration.';
    }
    // Authored plain-language server messages (SQLSTATE P0001) are safe to show;
    // system diagnostics stay hidden behind the caller's fallback text.
    if (error.code === 'P0001' && typeof error.message === 'string' && error.message.trim()) {
        return error.message.trim();
    }
    return fallback;
}

export async function fetchMessagingInbox() {
    const { data, error } = await client().rpc('get_messaging_inbox');
    if (error) throw new Error(messageError(error, 'Could not load your conversations.'));
    return data ?? [];
}

export async function searchMessagingUsers(search = '') {
    const { data, error } = await client().rpc('search_messaging_users', { p_search: search });
    if (error) throw new Error(messageError(error, 'Could not load portal users.'));
    return data ?? [];
}

export async function startDirectConversation(otherUserId) {
    const { data, error } = await client().rpc('get_or_create_direct_conversation', {
        p_other_user_id: otherUserId,
    });
    if (error) throw new Error(messageError(error, 'Could not start this conversation.'));
    return data;
}

export async function fetchConversationMessages(conversationId) {
    const supabaseClient = client();
    const { data, error } = await supabaseClient.rpc('get_conversation_messages', {
        p_conversation_id: conversationId,
    });

    // Older installations (before the delete-for-me migration) fall back to a
    // direct read so the chat keeps working until the SQL is applied.
    if (error && ['42883', 'PGRST202'].includes(error.code)) {
        const fallback = await supabaseClient
            .from('messages')
            .select('id, conversation_id, sender_id, body, created_at')
            .eq('conversation_id', conversationId)
            .order('id', { ascending: true });
        if (fallback.error) throw new Error(messageError(fallback.error, 'Could not load this conversation.'));
        return fallback.data ?? [];
    }

    if (error) throw new Error(messageError(error, 'Could not load this conversation.'));
    return data ?? [];
}

/** Hide one message from the signed-in user's view; the other side keeps its copy. */
export async function deleteMessageForMe(messageId) {
    const { error } = await client().rpc('delete_message_for_me', { p_message_id: messageId });
    if (error) {
        if (['42P01', '42883', 'PGRST202'].includes(error.code)) {
            throw new Error('Deleting messages is not available yet. Ask the NEAP administrator to run the latest messaging migration.');
        }
        throw new Error(messageError(error, 'Could not delete this message.'));
    }
}

async function conversationPreference(rpc, conversationId, fallback) {
    const { error } = await client().rpc(rpc, { p_conversation_id: conversationId });
    if (error) {
        if (['42P01', '42883', 'PGRST202'].includes(error.code)) {
            throw new Error('Archiving and deleting conversations is not available yet. Ask the NEAP administrator to run the latest messaging migration.');
        }
        throw new Error(messageError(error, fallback));
    }
}

/** Move a conversation to the signed-in user's Archived list. */
export async function archiveConversationForMe(conversationId) {
    await conversationPreference('archive_conversation_for_me', conversationId, 'Could not archive this conversation.');
}

/** Put an archived conversation back into the signed-in user's inbox. */
export async function unarchiveConversationForMe(conversationId) {
    await conversationPreference('unarchive_conversation_for_me', conversationId, 'Could not unarchive this conversation.');
}

/** Clear a conversation from the signed-in user's view; the other side keeps its copy. */
export async function deleteConversationForMe(conversationId) {
    await conversationPreference('delete_conversation_for_me', conversationId, 'Could not delete this conversation.');
}

export async function sendConversationMessage(conversationId, body) {
    const cleanBody = String(body ?? '').trim();
    if (!cleanBody) throw new Error('Type a message first.');
    if (cleanBody.length > 4000) throw new Error('Messages can contain up to 4,000 characters.');

    const supabaseClient = client();
    const { data: authData, error: authError } = await supabaseClient.auth.getUser();
    if (authError || !authData.user) throw new Error('Your session expired. Please sign in again.');

    const { data, error } = await supabaseClient
        .from('messages')
        .insert({
            conversation_id: conversationId,
            sender_id: authData.user.id,
            body: cleanBody,
        })
        .select('id, conversation_id, sender_id, body, created_at')
        .single();

    if (error) throw new Error(messageError(error, 'Could not send your message.'));
    return data;
}

export async function markConversationRead(conversationId, throughMessageId = null) {
    const supabaseClient = client();
    let { error } = await supabaseClient.rpc('mark_conversation_read', {
        p_conversation_id: conversationId,
        p_through_message_id: throughMessageId,
    });

    // Keep the UI usable while an older installation is waiting for the
    // updated migration to be run.
    if (error && ['42883', 'PGRST202'].includes(error.code)) {
        ({ error } = await supabaseClient.rpc('mark_conversation_read', {
            p_conversation_id: conversationId,
        }));
    }

    if (error) throw new Error(messageError(error, 'Could not update read status.'));
}

/**
 * Realtime applies the messages SELECT policy, so this channel only emits rows
 * for conversations belonging to the signed-in account.
 */
export function subscribeToIncomingMessages(onMessage) {
    const supabaseClient = client();
    return supabaseClient
        .channel('neap-private-messages')
        .on(
            'postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'messages' },
            (payload) => onMessage?.(payload.new)
        )
        .subscribe();
}
