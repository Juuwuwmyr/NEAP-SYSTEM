-- =============================================================================
-- E-NEAP private messaging — delete a message for one participant
-- Run this in the Supabase SQL Editor after 20261215120000_messaging.sql.
-- Safe to run more than once.
--
-- Deleting is per account: the message disappears from that user's chat and
-- inbox preview, while the other participant's copy stays intact. The
-- conversation and its participants are untouched, so new messages keep
-- arriving as usual.
-- =============================================================================

create table if not exists public.message_deletions (
    message_id bigint not null references public.messages (id) on delete cascade,
    user_id    uuid not null references public.profiles (id) on delete cascade,
    deleted_at timestamptz not null default now(),
    primary key (message_id, user_id)
);

create index if not exists message_deletions_user_idx
    on public.message_deletions (user_id, message_id);

-- The table is only touched through the SECURITY DEFINER functions below.
alter table public.message_deletions enable row level security;
revoke all on public.message_deletions from anon, authenticated;

-- Hide one message from the signed-in participant's view and log the action
-- (metadata only — never the message body).
create or replace function public.delete_message_for_me(p_message_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_user_id uuid := auth.uid();
    v_conversation_id uuid;
    v_user_name text;
    v_user_role text;
begin
    if v_user_id is null then
        raise exception 'You must be signed in.';
    end if;

    select m.conversation_id
      into v_conversation_id
      from public.messages m
     where m.id = p_message_id
       and public.is_conversation_participant(m.conversation_id);

    if v_conversation_id is null then
        raise exception 'Message not found.';
    end if;

    insert into public.message_deletions (message_id, user_id)
    values (p_message_id, v_user_id)
    on conflict (message_id, user_id) do nothing;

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
        subject_id,
        properties
    ) values (
        v_user_id,
        v_user_name,
        v_user_role,
        'messaging.message_deleted',
        'messaging',
        'Deleted a private message from their own view.',
        'message',
        p_message_id,
        jsonb_build_object(
            'conversation_id', v_conversation_id,
            'message_id', p_message_id
        )
    );
end;
$$;

-- Messages for one conversation, already filtered to hide what the signed-in
-- participant deleted for themselves.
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
      and not exists (
          select 1
          from public.message_deletions md
          where md.message_id = m.id
            and md.user_id = auth.uid()
      )
    order by m.id asc;
$$;

-- Inbox preview and unread counts also skip messages deleted for this user.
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
    last_read_message_id bigint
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
        own.last_read_message_id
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
    order by coalesce(last_message.created_at, c.created_at) desc;
$$;

revoke all on function public.delete_message_for_me(bigint) from public;
grant execute on function public.delete_message_for_me(bigint) to authenticated;

revoke all on function public.get_conversation_messages(uuid) from public;
grant execute on function public.get_conversation_messages(uuid) to authenticated;

revoke all on function public.get_messaging_inbox() from public;
grant execute on function public.get_messaging_inbox() to authenticated;
