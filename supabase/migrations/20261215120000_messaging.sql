-- =============================================================================
-- E-NEAP private messaging
-- Run this in the Supabase SQL Editor after the previous migrations.
-- Safe to run more than once.
--
-- One-to-one conversations are created through a SECURITY DEFINER function so
-- clients cannot add arbitrary participants or create duplicate conversations.
-- Message bodies are visible only to the two participants; administrators get
-- audit metadata, not private message contents.
-- =============================================================================

create table if not exists public.conversations (
    id          uuid primary key default gen_random_uuid(),
    direct_key  text not null unique,
    created_by  uuid not null references public.profiles (id) on delete cascade,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now()
);

create table if not exists public.conversation_participants (
    conversation_id      uuid not null references public.conversations (id) on delete cascade,
    user_id              uuid not null references public.profiles (id) on delete cascade,
    last_read_at         timestamptz not null default now(),
    last_read_message_id bigint not null default 0,
    joined_at            timestamptz not null default now(),
    primary key (conversation_id, user_id)
);

create table if not exists public.messages (
    id              bigint generated always as identity primary key,
    conversation_id uuid not null references public.conversations (id) on delete cascade,
    sender_id       uuid not null references public.profiles (id) on delete cascade,
    body            text not null check (char_length(btrim(body)) between 1 and 4000),
    created_at      timestamptz not null default now()
);

-- Per-message receipts avoid clock and out-of-order commit races: a message
-- only becomes read after the client has actually received it in a history load.
create table if not exists public.message_reads (
    conversation_id uuid not null references public.conversations (id) on delete cascade,
    user_id         uuid not null references public.profiles (id) on delete cascade,
    message_id      bigint not null references public.messages (id) on delete cascade,
    read_at         timestamptz not null default now(),
    primary key (conversation_id, user_id, message_id)
);

create index if not exists message_reads_message_idx
    on public.message_reads (message_id);

create index if not exists conversations_created_by_idx
    on public.conversations (created_by);

create index if not exists conversation_participants_user_idx
    on public.conversation_participants (user_id, conversation_id);

create index if not exists messages_conversation_created_idx
    on public.messages (conversation_id, created_at desc, id desc);

create index if not exists messages_sender_created_idx
    on public.messages (sender_id, created_at desc);

-- Upgrade path for the first messaging release. Run the one-time backfill
-- only when the old timestamp-only schema is actually being upgraded.
do $$
begin
    if not exists (
        select 1
        from information_schema.columns
        where table_schema = 'public'
          and table_name = 'conversation_participants'
          and column_name = 'last_read_message_id'
    ) then
        alter table public.conversation_participants
            add column last_read_message_id bigint not null default 0;

        update public.conversation_participants cp
           set last_read_message_id = coalesce((
               select max(m.id)
               from public.messages m
               where m.conversation_id = cp.conversation_id
                 and m.created_at <= cp.last_read_at
           ), 0);

        insert into public.message_reads (conversation_id, user_id, message_id)
        select cp.conversation_id, cp.user_id, m.id
          from public.conversation_participants cp
          join public.messages m
            on m.conversation_id = cp.conversation_id
           and m.id <= cp.last_read_message_id
           and m.sender_id <> cp.user_id
        on conflict (conversation_id, user_id, message_id) do nothing;
    end if;
end;
$$;

-- Membership checks are SECURITY DEFINER so the RLS policies on participants
-- do not recurse while evaluating message access.
create or replace function public.is_conversation_participant(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.conversation_participants cp
        where cp.conversation_id = p_conversation_id
          and cp.user_id = auth.uid()
    );
$$;

-- Returns only the safe directory fields needed by the New message screen.
-- Name-only search avoids allowing users to infer private email or LRN values.
create or replace function public.search_messaging_users(p_search text default '')
returns table (
    id uuid,
    full_name text,
    role text,
    avatar_url text
)
language sql
stable
security definer
set search_path = public
as $$
    select p.id, p.full_name, p.role::text, p.avatar_url
    from public.profiles p
    where p.is_active
      and p.id <> auth.uid()
      and (
          nullif(btrim(p_search), '') is null
          or p.full_name ilike '%' || btrim(p_search) || '%'
      )
    order by
        case p.role when 'staff' then 0 when 'admin' then 1 else 2 end,
        p.full_name
    limit 40;
$$;

-- Creates (or finds) the single direct conversation for a pair of accounts.
create or replace function public.get_or_create_direct_conversation(p_other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_user_id uuid := auth.uid();
    v_user_name text;
    v_user_role text;
    v_key text;
    v_conversation_id uuid;
begin
    if v_user_id is null then
        raise exception 'You must be signed in to start a conversation.';
    end if;

    if p_other_user_id is null or p_other_user_id = v_user_id then
        raise exception 'Choose another active user to message.';
    end if;

    select p.full_name, p.role::text
      into v_user_name, v_user_role
      from public.profiles p
     where p.id = v_user_id
       and p.is_active;

    if not found or not exists (
        select 1 from public.profiles
        where id = p_other_user_id and is_active
    ) then
        raise exception 'Both accounts must be active to message.';
    end if;

    v_key := least(v_user_id::text, p_other_user_id::text)
          || ':' || greatest(v_user_id::text, p_other_user_id::text);

    select c.id into v_conversation_id
    from public.conversations c
    where c.direct_key = v_key;

    if v_conversation_id is not null then
        return v_conversation_id;
    end if;

    insert into public.conversations (direct_key, created_by)
    values (v_key, v_user_id)
    returning id into v_conversation_id;

    insert into public.conversation_participants (conversation_id, user_id)
    values
        (v_conversation_id, v_user_id),
        (v_conversation_id, p_other_user_id);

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
        'messaging.conversation_started',
        'messaging',
        'Started a private conversation.',
        'conversation',
        jsonb_build_object(
            'conversation_id', v_conversation_id,
            'participant_ids', jsonb_build_array(v_user_id, p_other_user_id)
        )
    );

    return v_conversation_id;
exception
    when unique_violation then
        -- Another request created the same pair first. Reuse that conversation.
        select c.id into v_conversation_id
        from public.conversations c
        where c.direct_key = v_key;
        return v_conversation_id;
end;
$$;

drop function if exists public.mark_conversation_read(uuid);

create or replace function public.mark_conversation_read(
    p_conversation_id uuid,
    p_through_message_id bigint default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_user_id uuid := auth.uid();
    v_message_at timestamptz;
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

    -- An empty conversation has nothing to acknowledge. When a message ID is
    -- supplied, only history actually loaded by the client is marked read.
    if p_through_message_id is null then
        return;
    end if;

    select m.created_at
      into v_message_at
      from public.messages m
     where m.id = p_through_message_id
       and m.conversation_id = p_conversation_id;

    if not found then
        raise exception 'Message not found in this conversation.';
    end if;

    insert into public.message_reads (conversation_id, user_id, message_id)
    select m.conversation_id, v_user_id, m.id
      from public.messages m
     where m.conversation_id = p_conversation_id
       and m.id <= p_through_message_id
       and m.sender_id <> v_user_id
    on conflict (conversation_id, user_id, message_id) do nothing;

    update public.conversation_participants cp
       set last_read_message_id = greatest(cp.last_read_message_id, p_through_message_id),
           last_read_at = greatest(cp.last_read_at, v_message_at)
     where cp.conversation_id = p_conversation_id
       and cp.user_id = v_user_id
       and cp.last_read_message_id < p_through_message_id;
end;
$$;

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
        order by m.created_at desc, m.id desc
        limit 1
    ) last_message on true
    where own.user_id = auth.uid()
    order by coalesce(last_message.created_at, c.created_at) desc;
$$;

-- Participants may move only their own read cursor. Conversation, account and
-- join time are immutable from the client.
create or replace function public.protect_conversation_participant_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if auth.uid() is not null and (
        new.conversation_id is distinct from old.conversation_id
        or new.user_id is distinct from old.user_id
        or new.joined_at is distinct from old.joined_at
    ) then
        raise exception 'Conversation membership cannot be changed.';
    end if;

    return new;
end;
$$;

drop trigger if exists protect_conversation_participant_fields
    on public.conversation_participants;
create trigger protect_conversation_participant_fields
    before update on public.conversation_participants
    for each row execute function public.protect_conversation_participant_fields();

-- Keep the conversation timestamp fresh and record metadata for the admin
-- audit trail. Message bodies are deliberately excluded from activity logs.
create or replace function public.record_message_sent()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_other_user_id uuid;
    v_sender_name text;
    v_sender_role text;
begin
    update public.conversations
       set updated_at = now()
     where id = new.conversation_id;

    select cp.user_id into v_other_user_id
    from public.conversation_participants cp
    where cp.conversation_id = new.conversation_id
      and cp.user_id <> new.sender_id
    limit 1;

    select p.full_name, p.role::text
      into v_sender_name, v_sender_role
      from public.profiles p
     where p.id = new.sender_id;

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
        new.sender_id,
        v_sender_name,
        v_sender_role,
        'messaging.message_sent',
        'messaging',
        'Sent a private message.',
        'message',
        new.id,
        jsonb_build_object(
            'conversation_id', new.conversation_id,
            'recipient_id', v_other_user_id,
            'message_length', char_length(new.body)
        )
    );

    return new;
end;
$$;

drop trigger if exists record_message_sent on public.messages;
create trigger record_message_sent
    after insert on public.messages
    for each row execute function public.record_message_sent();

drop trigger if exists set_updated_at on public.conversations;
create trigger set_updated_at
    before update on public.conversations
    for each row execute function public.set_updated_at();

alter table public.conversations enable row level security;
alter table public.conversation_participants enable row level security;
alter table public.messages enable row level security;
alter table public.message_reads enable row level security;

drop policy if exists conversations_participant_read on public.conversations;
create policy conversations_participant_read on public.conversations
    for select to authenticated
    using (public.is_conversation_participant(id));

drop policy if exists conversation_participants_own_read on public.conversation_participants;
create policy conversation_participants_own_read on public.conversation_participants
    for select to authenticated
    using (user_id = auth.uid());

drop policy if exists conversation_participants_own_update on public.conversation_participants;
create policy conversation_participants_own_update on public.conversation_participants
    for update to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

drop policy if exists messages_participant_read on public.messages;
create policy messages_participant_read on public.messages
    for select to authenticated
    using (public.is_conversation_participant(conversation_id));

drop policy if exists messages_sender_insert on public.messages;
create policy messages_sender_insert on public.messages
    for insert to authenticated
    with check (
        sender_id = auth.uid()
        and public.is_conversation_participant(conversation_id)
    );

-- Clients never edit or delete conversation history.
revoke update, delete on public.conversations from anon, authenticated;
revoke insert, update, delete on public.conversation_participants from anon, authenticated;
revoke update, delete on public.messages from anon, authenticated;
revoke all on public.message_reads from anon, authenticated;

grant select on public.conversations to authenticated;
grant select, update on public.conversation_participants to authenticated;
grant select, insert on public.messages to authenticated;
grant usage, select on all sequences in schema public to authenticated;

revoke all on function public.is_conversation_participant(uuid) from public;
grant execute on function public.is_conversation_participant(uuid) to authenticated;

revoke all on function public.search_messaging_users(text) from public;
grant execute on function public.search_messaging_users(text) to authenticated;

revoke all on function public.get_or_create_direct_conversation(uuid) from public;
grant execute on function public.get_or_create_direct_conversation(uuid) to authenticated;

revoke all on function public.mark_conversation_read(uuid, bigint) from public;
grant execute on function public.mark_conversation_read(uuid, bigint) to authenticated;

revoke all on function public.get_messaging_inbox() from public;
grant execute on function public.get_messaging_inbox() to authenticated;

-- Postgres Changes applies the message SELECT policy, so subscribers receive
-- inserts only for conversations they belong to.
do $$
begin
    if not exists (
        select 1 from pg_publication where pubname = 'supabase_realtime'
    ) then
        raise notice 'supabase_realtime is absent; messaging will use polling until Realtime is enabled.';
    elsif not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = 'messages'
    ) then
        alter publication supabase_realtime add table public.messages;
    end if;
end;
$$;
