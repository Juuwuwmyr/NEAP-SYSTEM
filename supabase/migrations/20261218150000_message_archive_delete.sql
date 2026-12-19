-- =============================================================================
-- E-NEAP private messaging — archive or delete a conversation for one account
-- Run this in the Supabase SQL Editor after 20261216000000_message_deletions.sql.
-- Safe to run more than once.
--
-- Archiving moves a conversation to the signed-in account's Archived list.
-- Deleting clears the conversation from that account's inbox and chat history;
-- the conversation reappears automatically when the other person sends a new
-- message. The other participant's copy is never changed.
-- =============================================================================

alter table public.conversation_participants
    add column if not exists archived_at timestamptz,
    add column if not exists cleared_at timestamptz,
    add column if not exists cleared_through_message_id bigint not null default 0;

-- Move a conversation to the signed-in account's Archived list.
create or replace function public.archive_conversation_for_me(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_user_id uuid := auth.uid();
    v_user_name text;
    v_user_role text;
begin
    if v_user_id is null then
        raise exception 'You must be signed in.';
    end if;

    if not exists (
        select 1
        from public.conversation_participants cp
        where cp.conversation_id = p_conversation_id
          and cp.user_id = v_user_id
    ) then
        raise exception 'Conversation not found.';
    end if;

    update public.conversation_participants
       set archived_at = now()
     where conversation_id = p_conversation_id
       and user_id = v_user_id
       and archived_at is null;

    if not found then
        return;
    end if;

    select p.full_name, p.role::text
      into v_user_name, v_user_role
      from public.profiles p
     where p.id = v_user_id;

    insert into public.activity_logs (
        user_id,
        user_name,
        user_role,
        action,
        category,
        description,
        subject_type,
        properties
    ) values (
        v_user_id,
        v_user_name,
        v_user_role,
        'messaging.conversation_archived',
        'messaging',
        'Archived a private conversation from their own view.',
        'conversation',
        jsonb_build_object('conversation_id', p_conversation_id)
    );
end;
$$;

-- Put an archived conversation back into the signed-in account's main inbox.
create or replace function public.unarchive_conversation_for_me(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_user_id uuid := auth.uid();
    v_user_name text;
    v_user_role text;
begin
    if v_user_id is null then
        raise exception 'You must be signed in.';
    end if;

    if not exists (
        select 1
        from public.conversation_participants cp
        where cp.conversation_id = p_conversation_id
          and cp.user_id = v_user_id
    ) then
        raise exception 'Conversation not found.';
    end if;

    update public.conversation_participants
       set archived_at = null
     where conversation_id = p_conversation_id
       and user_id = v_user_id
       and archived_at is not null;

    if not found then
        return;
    end if;

    select p.full_name, p.role::text
      into v_user_name, v_user_role
      from public.profiles p
     where p.id = v_user_id;

    insert into public.activity_logs (
        user_id,
        user_name,
        user_role,
        action,
        category,
        description,
        subject_type,
        properties
    ) values (
        v_user_id,
        v_user_name,
        v_user_role,
        'messaging.conversation_unarchived',
        'messaging',
        'Restored an archived private conversation to their inbox.',
        'conversation',
        jsonb_build_object('conversation_id', p_conversation_id)
    );
end;
$$;

-- Hide a conversation and its current messages from the signed-in account only.
-- A later message from the other person makes the conversation reappear with
-- just the new messages. The other participant is never affected.
create or replace function public.delete_conversation_for_me(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_user_id uuid := auth.uid();
    v_latest_message_id bigint;
    v_user_name text;
    v_user_role text;
begin
    if v_user_id is null then
        raise exception 'You must be signed in.';
    end if;

    if not exists (
        select 1
        from public.conversation_participants cp
        where cp.conversation_id = p_conversation_id
          and cp.user_id = v_user_id
    ) then
        raise exception 'Conversation not found.';
    end if;

    select coalesce(max(m.id), 0)
      into v_latest_message_id
      from public.messages m
     where m.conversation_id = p_conversation_id;

    update public.conversation_participants
       set cleared_at = now(),
           cleared_through_message_id = greatest(cleared_through_message_id, v_latest_message_id),
           archived_at = null
     where conversation_id = p_conversation_id
       and user_id = v_user_id
       and (
           cleared_at is null
           or cleared_through_message_id < v_latest_message_id
           or archived_at is not null
       );

    if not found then
        return;
    end if;

    select p.full_name, p.role::text
      into v_user_name, v_user_role
      from public.profiles p
     where p.id = v_user_id;

    insert into public.activity_logs (
        user_id,
        user_name,
        user_role,
        action,
        category,
        description,
        subject_type,
        properties
    ) values (
        v_user_id,
        v_user_name,
        v_user_role,
        'messaging.conversation_deleted',
        'messaging',
        'Deleted a private conversation from their own view.',
        'conversation',
        jsonb_build_object(
            'conversation_id', p_conversation_id,
            'cleared_through_message_id', v_latest_message_id
        )
    );
end;
$$;

-- Chat history also skips messages the signed-in account deleted or cleared.
drop function if exists public.get_conversation_messages(uuid);

create or replace function public.get_conversation_messages(p_conversation_id uuid)
returns table (
    id bigint,
    conversation_id uuid,
    sender_id uuid,
    body text,
    created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
    select m.id, m.conversation_id, m.sender_id, m.body, m.created_at
    from public.messages m
    where m.conversation_id = p_conversation_id
      and public.is_conversation_participant(m.conversation_id)
      and m.id > coalesce((
          select cp.cleared_through_message_id
          from public.conversation_participants cp
          where cp.conversation_id = p_conversation_id
            and cp.user_id = auth.uid()
      ), 0)
      and not exists (
          select 1
          from public.message_deletions md
          where md.message_id = m.id
            and md.user_id = auth.uid()
      )
    order by m.id asc;
$$;

-- Inbox now reports archived_at and hides cleared conversations that have no
-- newer messages. Preview and unread counts follow the same cleared boundary.
drop function if exists public.get_messaging_inbox();

create or replace function public.get_messaging_inbox()
returns table (
    conversation_id uuid,
    other_user_id uuid,
    other_user_name text,
    other_user_role text,
    other_user_avatar_url text,
    last_message_id bigint,
    last_message_body text,
    last_message_sender_id uuid,
    last_message_at timestamptz,
    unread_count bigint,
    last_read_at timestamptz,
    last_read_message_id bigint,
    archived_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
    select
        c.id as conversation_id,
        other.user_id as other_user_id,
        other_profile.full_name as other_user_name,
        other_profile.role::text as other_user_role,
        other_profile.avatar_url as other_user_avatar_url,
        last_message.id as last_message_id,
        last_message.body as last_message_body,
        last_message.sender_id as last_message_sender_id,
        last_message.created_at as last_message_at,
        (
            select count(*)
            from public.messages unread
            where unread.conversation_id = c.id
              and unread.sender_id <> auth.uid()
              and unread.id > own.cleared_through_message_id
              and not exists (
                  select 1
                  from public.message_reads mr
                  where mr.conversation_id = unread.conversation_id
                    and mr.user_id = auth.uid()
                    and mr.message_id = unread.id
              )
              and not exists (
                  select 1
                  from public.message_deletions md
                  where md.message_id = unread.id
                    and md.user_id = auth.uid()
              )
        ) as unread_count,
        own.last_read_at,
        own.last_read_message_id,
        own.archived_at
    from public.conversation_participants own
    join public.conversations c on c.id = own.conversation_id
    join public.conversation_participants other
      on other.conversation_id = c.id
     and other.user_id <> auth.uid()
    join public.profiles other_profile on other_profile.id = other.user_id
    left join lateral (
        select m.id, m.body, m.sender_id, m.created_at
        from public.messages m
        where m.conversation_id = c.id
          and m.id > own.cleared_through_message_id
          and not exists (
              select 1
              from public.message_deletions md
              where md.message_id = m.id
                and md.user_id = auth.uid()
          )
        order by m.created_at desc, m.id desc
        limit 1
    ) last_message on true
    where own.user_id = auth.uid()
      and (own.cleared_at is null or last_message.id is not null)
    order by coalesce(last_message.created_at, c.created_at) desc;
$$;

revoke all on function public.archive_conversation_for_me(uuid) from public;
grant execute on function public.archive_conversation_for_me(uuid) to authenticated;

revoke all on function public.unarchive_conversation_for_me(uuid) from public;
grant execute on function public.unarchive_conversation_for_me(uuid) to authenticated;

revoke all on function public.delete_conversation_for_me(uuid) from public;
grant execute on function public.delete_conversation_for_me(uuid) to authenticated;

revoke all on function public.get_conversation_messages(uuid) from public;
grant execute on function public.get_conversation_messages(uuid) to authenticated;

revoke all on function public.get_messaging_inbox() from public;
grant execute on function public.get_messaging_inbox() to authenticated;
