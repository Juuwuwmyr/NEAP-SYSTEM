-- Web Push subscriptions for background notifications.
-- Run this in the Supabase SQL Editor (the CLI is not linked to this project).
-- Safe to run more than once.

create table if not exists public.push_subscriptions (
    id             uuid primary key default gen_random_uuid(),
    user_id        uuid not null references public.profiles (id) on delete cascade,
    endpoint       text not null,
    p256dh         text not null,
    auth           text not null,
    role           text,
    user_agent     text,
    is_active      boolean not null default true,
    last_seen_at   timestamptz not null default now(),
    created_at     timestamptz not null default now(),
    updated_at     timestamptz not null default now()
);

create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
create index if not exists push_subscriptions_endpoint_idx on public.push_subscriptions (endpoint);

alter table public.push_subscriptions enable row level security;

-- Each signed-in browser manages only its own device rows. The Edge Function
-- reads every row with the service role, so no broad read policy is needed.
drop policy if exists "push_subscriptions_select_own" on public.push_subscriptions;
create policy "push_subscriptions_select_own"
    on public.push_subscriptions for select
    to authenticated
    using (auth.uid() = user_id);

drop policy if exists "push_subscriptions_insert_own" on public.push_subscriptions;
create policy "push_subscriptions_insert_own"
    on public.push_subscriptions for insert
    to authenticated
    with check (auth.uid() = user_id);

drop policy if exists "push_subscriptions_update_own" on public.push_subscriptions;
create policy "push_subscriptions_update_own"
    on public.push_subscriptions for update
    to authenticated
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

drop policy if exists "push_subscriptions_delete_own" on public.push_subscriptions;
create policy "push_subscriptions_delete_own"
    on public.push_subscriptions for delete
    to authenticated
    using (auth.uid() = user_id);

grant select, insert, update, delete on public.push_subscriptions to authenticated;
