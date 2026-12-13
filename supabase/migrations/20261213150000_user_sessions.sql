-- Active device sessions shown in the account menu.
--
-- Each browser/device stores a random id in localStorage and upserts one row
-- on sign-in and every minute. Revoking a row makes that device sign itself
-- out on its next heartbeat; "sign out other devices" also invalidates their
-- refresh tokens through Supabase Auth.
--
-- Run this in the Supabase SQL Editor (the CLI is not linked).

create table if not exists public.user_sessions (
    id            uuid primary key,
    user_id       uuid not null references public.profiles (id) on delete cascade,
    device_label  text,
    platform      text,
    language      text,
    user_agent    text,
    timezone      text,
    is_revoked    boolean not null default false,
    revoked_at    timestamptz,
    created_at    timestamptz not null default now(),
    last_seen_at  timestamptz not null default now()
);

create index if not exists user_sessions_user_id_seen_idx
    on public.user_sessions (user_id, last_seen_at desc);

alter table public.user_sessions enable row level security;

drop policy if exists user_sessions_owner_read on public.user_sessions;
create policy user_sessions_owner_read on public.user_sessions
    for select to authenticated
    using (user_id = auth.uid());

drop policy if exists user_sessions_owner_insert on public.user_sessions;
create policy user_sessions_owner_insert on public.user_sessions
    for insert to authenticated
    with check (user_id = auth.uid());

drop policy if exists user_sessions_owner_update on public.user_sessions;
create policy user_sessions_owner_update on public.user_sessions
    for update to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

drop policy if exists user_sessions_owner_delete on public.user_sessions;
create policy user_sessions_owner_delete on public.user_sessions
    for delete to authenticated
    using (user_id = auth.uid());

grant select, insert, update, delete on public.user_sessions to authenticated;
