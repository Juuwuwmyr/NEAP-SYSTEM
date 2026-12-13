-- =============================================================================
-- E-NEAP · Archive (soft-hide) and permanent delete
--
-- Adds `is_archived` + `archived_at` to the records the panels create, hides
-- archived rows from normal reads, and adds an administrator-only RPC that
-- deletes an Auth account (and, by cascade, its profile and linked records).
--
-- Run this in the Supabase SQL Editor (the CLI is not linked on this machine).
-- The browser app degrades gracefully before it runs: reads simply ignore the
-- missing columns, and archive actions show a "migration needed" message.
--
-- Sections:
--   1. Columns + indexes
--   2. archived_at trigger
--   3. Role helpers / profile guard / public read policy
--   4. Administrator account delete RPC
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Columns + indexes
-- -----------------------------------------------------------------------------
alter table public.profiles            add column if not exists is_archived boolean not null default false;
alter table public.profiles            add column if not exists archived_at timestamptz;

alter table public.announcements       add column if not exists is_archived boolean not null default false;
alter table public.announcements       add column if not exists archived_at timestamptz;

alter table public.applications        add column if not exists is_archived boolean not null default false;
alter table public.applications        add column if not exists archived_at timestamptz;

alter table public.scholarship_releases add column if not exists is_archived boolean not null default false;
alter table public.scholarship_releases add column if not exists archived_at timestamptz;

alter table public.service_activities  add column if not exists is_archived boolean not null default false;
alter table public.service_activities  add column if not exists archived_at timestamptz;

create index if not exists profiles_is_archived_idx             on public.profiles (is_archived) where is_archived;
create index if not exists announcements_is_archived_idx        on public.announcements (is_archived) where is_archived;
create index if not exists applications_is_archived_idx         on public.applications (is_archived) where is_archived;
create index if not exists scholarship_releases_is_archived_idx on public.scholarship_releases (is_archived) where is_archived;
create index if not exists service_activities_is_archived_idx   on public.service_activities (is_archived) where is_archived;

-- -----------------------------------------------------------------------------
-- 2. Keep archived_at in sync with is_archived
-- -----------------------------------------------------------------------------
create or replace function public.sync_archived_at()
returns trigger
language plpgsql
as $$
begin
    if tg_op = 'INSERT' then
        new.archived_at := case when new.is_archived then now() else null end;
    elsif new.is_archived is distinct from old.is_archived then
        new.archived_at := case when new.is_archived then now() else null end;
    end if;

    return new;
end;
$$;

do $$
declare
    t text;
begin
    foreach t in array array[
        'profiles',
        'announcements',
        'applications',
        'scholarship_releases',
        'service_activities'
    ] loop
        execute format('drop trigger if exists sync_archived_at on public.%I', t);
        execute format(
            'create trigger sync_archived_at before insert or update on public.%I for each row execute function public.sync_archived_at()',
            t
        );
    end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Role helpers, profile guard and the public announcement feed
-- -----------------------------------------------------------------------------

-- Archived accounts lose staff/admin powers immediately, so archiving an
-- account is effectively a soft-disable even while its Auth login exists.
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
          and p.is_active
          and not p.is_archived
          and p.role in ('staff', 'admin')
    );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from public.profiles p
        where p.id = auth.uid()
          and p.is_active
          and not p.is_archived
          and p.role = 'admin'
    );
$$;

-- The profile guard now also protects is_archived, and nobody can archive
-- their own account (that would lock the last administrator out).
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if coalesce(current_setting('neap.bypass_profile_guard', true), 'off') = 'on' then
        return new;
    end if;

    if auth.uid() is not null and new.id = auth.uid()
       and new.is_archived is distinct from old.is_archived then
        raise exception 'You cannot archive your own account. Ask another administrator to do it.';
    end if;

    if auth.uid() is not null and not public.is_admin() then
        if new.role is distinct from old.role
           or new.is_active is distinct from old.is_active
           or new.student_id_no is distinct from old.student_id_no
           or new.is_archived is distinct from old.is_archived
           or new.email is distinct from old.email then
            raise exception 'Only administrators can change role, account status, email or Student ID / LRN.';
        end if;
    end if;

    return new;
end;
$$;

-- Archived announcements disappear from the public / student feeds.
drop policy if exists announcements_public_read on public.announcements;
create policy announcements_public_read on public.announcements
    for select to anon, authenticated
    using (is_published and not is_archived);

-- -----------------------------------------------------------------------------
-- 4. Administrator account delete RPC
-- -----------------------------------------------------------------------------
-- The browser client only has the anon key, so it cannot delete an Auth user.
-- This SECURITY DEFINER function runs as the migration owner (postgres in the
-- SQL Editor) and re-checks the caller inside the database.
create or replace function public.admin_delete_account(target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if not public.is_admin() then
        raise exception 'Only administrators can delete accounts.';
    end if;

    if target is null then
        raise exception 'Missing account to delete.';
    end if;

    if target = auth.uid() then
        raise exception 'You cannot delete your own account.';
    end if;

    -- Cascades through profiles (and its child tables), applications,
    -- scholarship releases and service participations. activity_logs keep
    -- their rows with user_id set to null so the audit trail survives.
    delete from auth.users where id = target;

    if not found then
        raise exception 'That account no longer exists.';
    end if;
end;
$$;

revoke all on function public.admin_delete_account(uuid) from public;
revoke all on function public.admin_delete_account(uuid) from anon;
grant execute on function public.admin_delete_account(uuid) to authenticated;

-- =============================================================================
-- End of migration.
-- =============================================================================
