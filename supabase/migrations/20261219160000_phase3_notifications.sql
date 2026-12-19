-- =============================================================================
-- E-NEAP · Phase 3 · M8 — Notifications schema, helpers & read RPC (P1, D9)
--
-- Purpose:
--   Central in-app notification inbox, created only inside business RPCs /
--   triggers (never by clients):
--     * notifications            ✦ per-recipient rows (type, title, body, link,
--                                  entity_type/entity_id, data, dedupe_key,
--                                  channel, in_app, read_at, push_status,
--                                  push_attempted_at, delivered_at,
--                                  created_by, created_at)
--     * notification_deliveries  ✦ lazy per-channel delivery rows
--                                  (unique notification_id + channel)
--     * profiles.email_opt_in    ✎ boolean not null default false (D9:
--                                  email-ready profile flag; no sender yet)
--     * public.notify(...)             internal helper (same 9-arg signature
--                                  that M5's neap_notify() shim probes for;
--                                  returns the new/existing notification id,
--                                  inserts the in_app 'delivered' delivery row;
--                                  dedupe key is per-recipient:
--                                  user_id || ':' || coalesce(p_dedupe_key,
--                                  type:entity_type:coalesce(entity_id,0):
--                                  YYYYMMDDHH24MISS), inserted with
--                                  on conflict (user_id, dedupe_key) do nothing)
--     * public.notify_capability(...)  internal helper (one notification per
--                                  active non-archived staff profile holding
--                                  the capability; admins only when
--                                  p_include_admins = true; default false)
--     * public.mark_notification_read(p_notification_id, p_all, p_through_id)
--                                  -> integer (own unread rows only)
--     * guard_notification_fields()    BEFORE UPDATE trigger: owners may only
--                                  change read_at; other columns /
--                                  foreign-row updates raise NEAP_FORBIDDEN
--                                  unless the caller is service_role /
--                                  supabase_admin / a JWT-less trusted session.
--
-- D9 (approved): in-app + push only for this release. The schema is
--   email-ready: notifications.channel (default 'in_app'), notification_
--   deliveries.channel in ('in_app','push','email') and profiles.email_opt_in.
--   No email row or code path is created; settings 'notifications.channels'
--   is seeded to 'in_app,push'.
--
-- Self-contained: this file does NOT call M5 helper functions (neap_raise
-- etc.) so a P0-only rollout can apply M1, M4, M6, M8 before M5. Errors use
-- the same wire format: errcode P0001, message 'NEAP_<CODE>: ...', JSON detail.
--
-- Compatibility:
--   * New tables/column only; no existing table grant or policy is changed.
--   * M5's neap_notify(uuid,text,text,text,text,text,bigint,jsonb,text) shim
--     resolves public.notify(uuid,text,text,text,text,text,bigint,jsonb,text)
--     by exact signature and starts delivering once this file is applied.
--   * The push Edge Function (service_role) can read/update notifications and
--     upsert push delivery rows; authenticated clients get no insert/delete
--     and only column-level UPDATE (read_at).
--
-- Pre-checks (read-only):
--   * Run after M1 (profiles, profile_capabilities) and M5 (only needed for
--     the shims to deliver; this file itself has no M5 dependency).
--   * Assumes public.profiles(id) and public.settings(key, value, is_public)
--     exist (init + M3).
--
-- Idempotent: create table/index if not exists, add column if not exists,
--   create or replace function, drop policy/trigger if exists, seeds with
--   on conflict do nothing, re-runnable revoke/grant.
--
-- Rollback:
--   drop function if exists public.mark_notification_read(bigint, boolean, bigint);
--   drop function if exists public.notify_capability(text, text, text, text, text, text, bigint, jsonb, text, boolean);
--   drop function if exists public.notify(uuid, text, text, text, text, text, bigint, jsonb, text);
--   drop trigger if exists guard_notification_fields on public.notifications;
--   drop function if exists public.guard_notification_fields();
--   drop table if exists public.notification_deliveries;
--   drop table if exists public.notifications;
--   alter table public.profiles drop column if exists email_opt_in;
--   delete from public.settings where key = 'notifications.channels';
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
create table if not exists public.notifications (
    id                bigint generated always as identity primary key,
    user_id           uuid not null references public.profiles (id) on delete cascade,
    type              text not null,
    title             text not null,
    body              text,
    link              text,
    entity_type       text,
    entity_id         bigint,
    data              jsonb,
    dedupe_key        text,
    channel           text not null default 'in_app',
    created_by        uuid references public.profiles (id) on delete set null,
    created_at        timestamptz not null default now(),
    read_at           timestamptz,
    push_status       text not null default 'pending',
    push_attempted_at timestamptz,
    delivered_at      timestamptz,
    in_app            boolean not null default true,
    constraint notifications_channel_check
        check (channel in ('in_app', 'push', 'email')),
    constraint notifications_push_status_check
        check (push_status in ('pending', 'sent', 'skipped', 'failed', 'not_applicable'))
);

create table if not exists public.notification_deliveries (
    id              bigint generated by default as identity primary key,
    notification_id bigint not null references public.notifications (id) on delete cascade,
    channel         text not null,
    status          text not null default 'pending',
    attempted_at    timestamptz,
    delivered_at    timestamptz,
    error           text,
    created_at      timestamptz not null default now(),
    constraint notification_deliveries_channel_check
        check (channel in ('in_app', 'push', 'email')),
    constraint notification_deliveries_notification_channel_key
        unique (notification_id, channel)
);

-- D9: email-ready profile flag (no sender configured; clients do not read or
-- write it yet).
alter table public.profiles
    add column if not exists email_opt_in boolean not null default false;

-- -----------------------------------------------------------------------------
-- 2. Indexes
-- -----------------------------------------------------------------------------
create index if not exists notifications_user_created_idx
    on public.notifications (user_id, created_at desc, id desc);

create index if not exists notifications_user_unread_idx
    on public.notifications (user_id)
    where read_at is null;

create index if not exists notifications_entity_idx
    on public.notifications (entity_type, entity_id);

-- Replay/double-fire idempotency (unique (user_id, dedupe_key) where not null).
create unique index if not exists notifications_dedupe_unique
    on public.notifications (user_id, dedupe_key)
    where dedupe_key is not null;

create index if not exists notifications_push_pending_idx
    on public.notifications (push_status)
    where push_status = 'pending';

create index if not exists notification_deliveries_notification_idx
    on public.notification_deliveries (notification_id);

-- -----------------------------------------------------------------------------
-- 3. Creation helpers (internal — NOT granted to authenticated)
-- -----------------------------------------------------------------------------
-- Exact 9-argument signature: M5's neap_notify() shim calls this by
-- to_regprocedure('public.notify(uuid,text,text,text,text,text,bigint,jsonb,text)').
create or replace function public.notify(
    p_user_id     uuid,
    p_type        text,
    p_title       text,
    p_body        text default null,
    p_link        text default null,
    p_entity_type text default null,
    p_entity_id   bigint default null,
    p_data        jsonb default null,
    p_dedupe_key  text default null
) returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
    v_id      bigint;
    v_type    text;
    v_title   text;
    v_dedupe  text;
    v_creator uuid;
begin
    if p_user_id is null then
        return null;
    end if;

    v_type := nullif(btrim(coalesce(p_type, '')), '');
    v_title := nullif(btrim(coalesce(p_title, '')), '');
    if v_type is null or v_title is null then
        return null;
    end if;

    if not exists (select 1 from public.profiles p where p.id = p_user_id) then
        return null;
    end if;

    -- Per-recipient dedupe key: recipient id prefix + explicit key or a
    -- type/entity/second-resolution fallback so replay of the same business
    -- event collapses onto one row per recipient.
    v_dedupe := p_user_id::text || ':' || coalesce(
        nullif(btrim(coalesce(p_dedupe_key, '')), ''),
        v_type || ':' || coalesce(p_entity_type, '') || ':'
            || coalesce(p_entity_id, 0)::text || ':'
            || to_char(now(), 'YYYYMMDDHH24MISS')
    );
    v_creator := (select p.id from public.profiles p where p.id = auth.uid());

    insert into public.notifications (
        user_id, type, title, body, link, entity_type, entity_id, data,
        dedupe_key, channel, created_by, created_at, read_at, push_status,
        push_attempted_at, delivered_at, in_app
    ) values (
        p_user_id, v_type, v_title, p_body, p_link, p_entity_type, p_entity_id, p_data,
        v_dedupe, 'in_app', v_creator, now(), null, 'pending',
        null, now(), true
    )
    on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing
    returning id into v_id;

    if v_id is null and v_dedupe is not null then
        select n.id into v_id
        from public.notifications n
        where n.user_id = p_user_id
          and n.dedupe_key = v_dedupe
        limit 1;
    end if;

    if v_id is null then
        return null;
    end if;

    -- in_app is always delivered at creation (§7.1); the push function later
    -- updates notifications.push_status and upserts its own 'push' row.
    insert into public.notification_deliveries (
        notification_id, channel, status, attempted_at, delivered_at
    ) values (
        v_id, 'in_app', 'delivered', now(), now()
    )
    on conflict (notification_id, channel) do nothing;

    return v_id;
end;
$$;

-- One notification per active, non-archived staff profile holding the
-- capability; admins are excluded unless p_include_admins = true (§7.2).
create or replace function public.notify_capability(
    p_capability     text,
    p_type           text,
    p_title          text,
    p_body           text default null,
    p_link           text default null,
    p_entity_type    text default null,
    p_entity_id      bigint default null,
    p_data           jsonb default null,
    p_dedupe_key     text default null,
    p_include_admins boolean default false
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_user  uuid;
    v_id    bigint;
    v_count integer := 0;
begin
    if nullif(btrim(coalesce(p_capability, '')), '') is null then
        return 0;
    end if;

    for v_user in
        select p.id
        from public.profiles p
        where p.is_active
          and not p.is_archived
          and (
              (
                  p.role = 'staff'
                  and exists (
                      select 1
                      from public.profile_capabilities pc
                      where pc.profile_id = p.id
                        and pc.capability = p_capability
                        and pc.revoked_at is null
                  )
              )
              or (coalesce(p_include_admins, false) and p.role = 'admin')
          )
        order by p.id
    loop
        v_id := public.notify(
            v_user, p_type, p_title, p_body, p_link,
            p_entity_type, p_entity_id, p_data, p_dedupe_key
        );
        if v_id is not null then
            v_count := v_count + 1;
        end if;
    end loop;

    return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. mark_notification_read (RPC, §4.3 E)
-- -----------------------------------------------------------------------------
create or replace function public.mark_notification_read(
    p_notification_id bigint default null,
    p_all             boolean default false,
    p_through_id      bigint default null
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor uuid := auth.uid();
    v_count integer := 0;
begin
    if v_actor is null then
        raise exception using
            errcode = 'P0001',
            message = 'NEAP_UNAUTHENTICATED: You must be signed in to update notifications.',
            detail  = jsonb_build_object(
                'entity', 'notification',
                'current_status', null,
                'field', null,
                'prerequisite', null
            )::text;
    end if;

    if not coalesce(p_all, false) and p_notification_id is null and p_through_id is null then
        raise exception using
            errcode = 'P0001',
            message = 'NEAP_VALIDATION: Provide a notification id, a through id, or all = true.',
            detail  = jsonb_build_object(
                'entity', 'notification',
                'current_status', null,
                'field', 'p_notification_id',
                'prerequisite', null
            )::text;
    end if;

    update public.notifications
       set read_at = now()
     where user_id = v_actor
       and read_at is null
       and (
           (p_notification_id is not null and id = p_notification_id)
           or (p_through_id is not null and id <= p_through_id)
           or coalesce(p_all, false)
       );

    get diagnostics v_count = row_count;
    return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. guard_notification_fields() — owners may only change read_at (§5.3)
-- -----------------------------------------------------------------------------
create or replace function public.guard_notification_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_role   text := nullif(current_setting('request.jwt.claim.role', true), '');
    v_claims jsonb;
    v_uid    uuid := auth.uid();
begin
    if v_role is null then
        begin
            v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
            v_role := nullif(v_claims ->> 'role', '');
        exception when others then
            v_role := null;
        end;
    end if;

    -- Trusted callers: service_role / supabase_admin / JWT-less sessions
    -- (push Edge Function, SQL editor maintenance).
    if coalesce(v_role, '') in ('service_role', 'supabase_admin') then
        return new;
    end if;
    if v_uid is null then
        return new;
    end if;

    if old.user_id is distinct from v_uid or new.user_id is distinct from old.user_id then
        raise exception using
            errcode = 'P0001',
            message = 'NEAP_FORBIDDEN: You can only update your own notifications.',
            detail  = jsonb_build_object(
                'entity', 'notification',
                'current_status', old.push_status,
                'field', 'user_id',
                'prerequisite', null
            )::text;
    end if;

    if new.type is distinct from old.type
       or new.title is distinct from old.title
       or new.body is distinct from old.body
       or new.link is distinct from old.link
       or new.entity_type is distinct from old.entity_type
       or new.entity_id is distinct from old.entity_id
       or new.data is distinct from old.data
       or new.dedupe_key is distinct from old.dedupe_key
       or new.created_by is distinct from old.created_by
       or new.created_at is distinct from old.created_at
       or new.channel is distinct from old.channel
       or new.in_app is distinct from old.in_app
       or new.push_status is distinct from old.push_status
       or new.push_attempted_at is distinct from old.push_attempted_at
       or new.delivered_at is distinct from old.delivered_at then
        raise exception using
            errcode = 'P0001',
            message = 'NEAP_FORBIDDEN: Only the read state of a notification can be changed.',
            detail  = jsonb_build_object(
                'entity', 'notification',
                'current_status', old.push_status,
                'field', 'read_at',
                'prerequisite', null
            )::text;
    end if;

    return new;
end;
$$;

drop trigger if exists guard_notification_fields on public.notifications;
create trigger guard_notification_fields
    before update on public.notifications
    for each row execute function public.guard_notification_fields();

-- -----------------------------------------------------------------------------
-- 6. Row Level Security
-- -----------------------------------------------------------------------------
alter table public.notifications           enable row level security;
alter table public.notification_deliveries enable row level security;

-- notifications: owner (and admins for diagnostics) may read; owners may
-- update their own rows (addressee only; guard trigger limits to read_at).
drop policy if exists notifications_owner_read on public.notifications;
create policy notifications_owner_read on public.notifications
    for select to authenticated
    using (user_id = auth.uid() or public.is_admin());

drop policy if exists notifications_owner_update on public.notifications;
create policy notifications_owner_update on public.notifications
    for update to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

-- No insert/delete policies: notifications are created by definer RPCs and
-- triggers only.

-- notification_deliveries: own rows via parent notification, or staff/admin
-- diagnostics. No client writes.
drop policy if exists notification_deliveries_read on public.notification_deliveries;
create policy notification_deliveries_read on public.notification_deliveries
    for select to authenticated
    using (
        public.is_staff()
        or exists (
            select 1
            from public.notifications n
            where n.id = notification_deliveries.notification_id
              and n.user_id = auth.uid()
        )
    );

-- -----------------------------------------------------------------------------
-- 7. Grants
-- -----------------------------------------------------------------------------
-- Notifications: no anon access; authenticated reads own rows and may only
-- UPDATE the read_at column (column-level grant + guard trigger).
revoke all on public.notifications from public, anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- Deliveries: read-only for authenticated (RLS-scoped); no client writes.
revoke all on public.notification_deliveries from public, anon, authenticated;
grant select on public.notification_deliveries to authenticated;

-- service_role: push Edge Function and maintenance.
grant select, update on public.notifications to service_role;
grant select, insert, update on public.notification_deliveries to service_role;
grant usage, select on all sequences in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated;

-- Internal helpers: never callable by clients.
revoke all on function public.notify(uuid, text, text, text, text, text, bigint, jsonb, text) from public, anon, authenticated;
grant execute on function public.notify(uuid, text, text, text, text, text, bigint, jsonb, text) to service_role;

revoke all on function public.notify_capability(text, text, text, text, text, text, bigint, jsonb, text, boolean) from public, anon, authenticated;
grant execute on function public.notify_capability(text, text, text, text, text, text, bigint, jsonb, text, boolean) to service_role;

revoke all on function public.guard_notification_fields() from public, anon, authenticated;

-- Public RPC: signed-in users only (own rows enforced inside).
revoke all on function public.mark_notification_read(bigint, boolean, bigint) from public, anon;
grant execute on function public.mark_notification_read(bigint, boolean, bigint) to authenticated;

-- -----------------------------------------------------------------------------
-- 8. Settings seed (idempotent; D9 default channels = in_app,push)
-- -----------------------------------------------------------------------------
insert into public.settings (key, value, is_public) values
    ('notifications.channels', 'in_app,push', false)
on conflict (key) do nothing;

-- =============================================================================
-- End of migration 20261219160000_phase3_notifications.sql
-- =============================================================================
