-- =============================================================================
-- E-NEAP · Phase 3 · M11 — Admin, account & configuration RPCs + D13 retention
--
-- Purpose:
--   * Account administration (capability model + admin safety invariants):
--       - admin_set_capabilities(p_profile_id, p_capabilities, p_reason)
--       - admin_promote_account(p_profile_id, p_role, p_capabilities, p_reason)
--       - admin_archive_account(p_profile_id, p_archived, p_reason)
--       - admin_delete_account(target, p_reason)   [2-arg overload, new]
--       - admin_delete_account(target)             [1-arg, body replaced,
--                                                   signature unchanged]
--   * Configuration:
--       - set_setting(p_key, p_value, p_is_public)
--       - upsert_program_period / upsert_period_requirement /
--         upsert_eligibility_criterion / upsert_grant_program / upsert_grant_level
--   * D13 retention policy register (data only — see the note below):
--       - public.retention_policies table + seeded defaults
--       - admin_update_retention_policy(p_data_category, p_retention_months,
--         p_active, p_legal_basis_note)
--   * Helper `known_settings()` (whitelist used by set_setting).
--   * Trigger `protect_last_admin()` on public.profiles (last active admin
--     cannot be demoted / deactivated / archived by a direct write either).
--
-- Notes on RPC behaviour:
--   * get_next_waitlist_rank(p_period_id bigint) already exists from M5
--     (20261219130000_phase3_application_rpcs.sql) with the documented
--     signature and grants; it is intentionally NOT redefined here.
--   * All account RPCs raise `NEAP_INVARIANT` with
--       detail.prerequisite = 'SELF_ACTION' | 'LAST_ADMIN' | 'RECORDS_EXIST'
--       detail.rule          = same rule id
--     and privileged account actions require a non-blank reason
--     (`NEAP_REMARKS_REQUIRED`).
--   * admin_delete_account(target, p_reason): the 1-arg legacy overload
--     delegates with `null` reason (kept working for the pre-cutover SPA).
--     The 2-arg overload rejects a blank/whitespace-only reason
--     (`NEAP_REMARKS_REQUIRED`); `null` is reserved for the 1-arg delegation.
--   * set_setting accepts the legacy public keys, the internal flags seeded by
--     M6/M8/M5 and any `retention.*` key. Values are validated and normalised;
--     values of non-public keys are never written to activity_logs.
--   * Config upserts are full-payload updates: nullable fields (dates,
--     config/rule/applicability, instructions/description) are replaced by the
--     value passed (null clears, defaults apply); required columns left null
--     keep their existing value on update and fail validation on insert.
--   * RPCs use `neap.rpc_capability` / `neap.rpc_actor` GUCs (transaction
--     local) so triggers know the caller already passed explicit capability
--     checks. The flag cannot be set by the browser role (PostgREST exposes no
--     arbitrary SQL; internal helpers are revoked from authenticated).
--
-- D13 retention — IMPORTANT:
--   `retention_policies` is a policy register only. NO purge job, NO scheduled
--   deletion and NO anonymisation job runs in Phase 3. Nothing reads these
--   rows to delete data. Purging is designed for Phase 4 and only after NEAP
--   confirms the schedule and a documented backup/restore drill. The table
--   lives outside `settings` because `settings` rows with is_public = true are
--   readable by anon. Admin-only read (RLS + grants); writes only through the
--   audited SECURITY DEFINER RPC.
--
-- Pre-checks (read-only):
--   * Run after M1..M10. M3 tables (program_periods, program_period_requirements,
--     eligibility_criteria, grant_programs, grant_levels), M1 profile_capabilities,
--     M4 history tables, M5 helpers (neap_raise, log_activity, neap_notify) and
--     M9 beneficiaries must exist. No existing rows are modified or deleted.
--
-- Idempotent: create table if not exists, on conflict do nothing seeds,
--   create or replace function, drop trigger/policy if exists before create,
--   guarded grants.
--
-- Rollback (only if the feature must be withdrawn; never after data exists
--   without a backup — manual backup before M12/M13 per §3.6):
--   -- restore previous admin_delete_account(uuid) body (verbatim from
--   -- 20261213120000_archive_and_delete.sql):
--   create or replace function public.admin_delete_account(target uuid)
--   returns void
--   language plpgsql
--   security definer
--   set search_path = public
--   as $$
--   begin
--       if not public.is_admin() then
--           raise exception 'Only administrators can delete accounts.';
--       end if;
--
--       if target is null then
--           raise exception 'Missing account to delete.';
--       end if;
--
--       if target = auth.uid() then
--           raise exception 'You cannot delete your own account.';
--       end if;
--
--       -- Cascades through profiles (and its child tables), applications,
--       -- scholarship releases and service participations. activity_logs keep
--       -- their rows with user_id set to null so the audit trail survives.
--       delete from auth.users where id = target;
--
--       if not found then
--           raise exception 'That account no longer exists.';
--       end if;
--   end;
--   $$;
--
--   revoke all on function public.admin_delete_account(uuid) from public;
--   revoke all on function public.admin_delete_account(uuid) from anon;
--   grant execute on function public.admin_delete_account(uuid) to authenticated;
--
--   drop function if exists public.admin_delete_account(uuid, text);
--   drop function if exists public.upsert_grant_level(bigint, bigint, text, text, numeric, text, integer, integer, boolean);
--   drop function if exists public.upsert_grant_program(bigint, bigint, text, text, text, boolean);
--   drop function if exists public.upsert_eligibility_criterion(bigint, bigint, text, text, text, text, jsonb, boolean, integer, boolean);
--   drop function if exists public.upsert_period_requirement(bigint, bigint, text, text, public.submission_type, boolean, integer, jsonb, text, boolean);
--   drop function if exists public.upsert_program_period(bigint, text, text, timestamptz, timestamptz, timestamptz, text, jsonb);
--   drop function if exists public.set_setting(text, text, boolean);
--   drop function if exists public.admin_archive_account(uuid, boolean, text);
--   drop function if exists public.admin_promote_account(uuid, text, text[], text);
--   drop function if exists public.admin_set_capabilities(uuid, text[], text);
--   drop function if exists public.admin_update_retention_policy(text, integer, boolean, text);
--   drop trigger if exists protect_last_admin on public.profiles;
--   drop function if exists public.protect_last_admin();
--   drop function if exists public.known_settings();
--   drop table if exists public.retention_policies;
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. D13 retention policy register (policy data only — NO purge job runs)
-- -----------------------------------------------------------------------------
create table if not exists public.retention_policies (
    id                  bigint generated by default as identity primary key,
    data_category       text not null,
    retention_months    integer not null,
    anchor              text not null,
    action              text not null,
    fields_to_anonymize text[],
    legal_basis_note    text,
    active              boolean not null default true,
    updated_by          uuid references public.profiles (id) on delete set null,
    updated_at          timestamptz not null default now(),
    created_at          timestamptz not null default now(),
    constraint retention_policies_data_category_key unique (data_category),
    constraint retention_policies_retention_months_check check (retention_months > 0),
    constraint retention_policies_action_check
        check (action in ('purge_files', 'delete_rows', 'anonymize_fields', 'none')),
    constraint retention_policies_fields_check
        check (fields_to_anonymize is null or action = 'anonymize_fields')
);

-- D13 approved defaults (decision-register D13). Data only: no job reads
-- these rows in Phase 3 and none of these actions is scheduled anywhere.
insert into public.retention_policies (
    data_category, retention_months, anchor, action, fields_to_anonymize, legal_basis_note
) values
    ('documents',             60,  'final_application_decision', 'purge_files',      null, 'D13 default (pending NEAP confirmation). No automatic purge runs in Phase 3; confirm the schedule and document a backup/restore drill first.'),
    ('document_versions',     60,  'final_application_decision', 'purge_files',      null, 'D13 default (pending NEAP confirmation). No automatic purge runs in Phase 3; confirm the schedule and document a backup/restore drill first.'),
    ('verification_metadata', 120, 'final_decision',             'none',             null, 'D13 default (pending NEAP confirmation). Retention register entry only; no automatic action runs in Phase 3.'),
    ('capture_sessions',      24,  'created_at',                 'anonymize_fields', array['device_information', 'ip_address']::text[], 'D13 default (pending NEAP confirmation). No automatic anonymisation runs in Phase 3; confirm the schedule and document a backup/restore drill first.'),
    ('screening_assessments', 24,  'created_at',                 'delete_rows',      null, 'D13 default (pending NEAP confirmation). No automatic deletion runs in Phase 3; confirm the schedule and document a backup/restore drill first.'),
    ('activity_logs',         60,  'created_at',                 'delete_rows',      null, 'D13 default (pending NEAP confirmation). No automatic deletion runs in Phase 3; confirm the schedule and document a backup/restore drill first.'),
    ('notifications',         12,  'created_at',                 'delete_rows',      null, 'D13 default (pending NEAP confirmation). No automatic deletion runs in Phase 3; confirm the schedule and document a backup/restore drill first.'),
    ('application_records',   120, 'final_decision',             'none',             null, 'D13 default (pending NEAP confirmation). Retention register entry only; no automatic action runs in Phase 3.')
on conflict (data_category) do nothing;

do $$
begin
    drop trigger if exists set_updated_at on public.retention_policies;
    create trigger set_updated_at before update on public.retention_policies
        for each row execute function public.set_updated_at();
end;
$$;

alter table public.retention_policies enable row level security;

drop policy if exists retention_policies_admin_read on public.retention_policies;
create policy retention_policies_admin_read on public.retention_policies
    for select to authenticated
    using (public.is_admin());

-- Admin read only. Writes happen exclusively through the SECURITY DEFINER
-- RPC below (no insert/update/delete policy and no table write grant).
revoke all on public.retention_policies from public;
revoke all on public.retention_policies from anon;
revoke all on public.retention_policies from authenticated;
grant select on public.retention_policies to authenticated;
grant select on public.retention_policies to service_role;

-- -----------------------------------------------------------------------------
-- 2. Internal helpers (not granted to authenticated)
-- -----------------------------------------------------------------------------

-- Whitelist of setting keys accepted by set_setting() (plus any retention.*).
create or replace function public.known_settings()
returns setof text
language sql
stable
security definer
set search_path = public
as $$
    select k
    from unnest(array[
        -- legacy public keys
        'academic_year',
        'application_deadline',
        'semester',
        'college_benefit',
        'shs_benefit',
        'office_hours',
        'reapplication_open',
        -- internal flags read by RPCs / helpers
        'require_period_window',
        'sod.enforce',
        'default_staff_capabilities',
        'notify.staff_on_document_submission',
        'capture.require_server_session',
        'capture_session_minutes',
        'notifications.channels',
        'documents.allow_waivers',
        'documents.reopen_after_decision',
        -- retention register mirrors (documentation only; no purge job in Phase 3)
        'retention.documents_months',
        'retention.capture_metadata_months',
        'retention.activity_logs_months',
        'retention.notifications_months'
    ]::text[]) as k;
$$;

revoke all on function public.known_settings() from public;
revoke all on function public.known_settings() from anon;
revoke all on function public.known_settings() from authenticated;
grant execute on function public.known_settings() to service_role;

-- Backstop for the last-active-admin invariant on direct profile writes
-- (profiles_admin_all policy path). Trigger name sorts before
-- protect_profile_fields() so the invariant error wins for admins changing
-- their own privileged fields. RPCs set `neap.rpc_capability` and perform
-- their own checks; `neap.bypass_profile_guard` is honoured for service /
-- backfill paths.
create or replace function public.protect_last_admin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_others integer := 0;
begin
    if coalesce(current_setting('neap.bypass_profile_guard', true), 'off') = 'on'
       or nullif(current_setting('neap.rpc_capability', true), '') is not null then
        return new;
    end if;

    -- No admin may demote, deactivate or archive their own account.
    if auth.uid() is not null
       and old.id = auth.uid()
       and old.role = 'admin'
       and (
           new.role::text <> 'admin'
           or (old.is_active and not new.is_active)
           or (new.is_archived and not old.is_archived)
       ) then
        perform public.neap_raise(
            'INVARIANT',
            'You cannot demote, deactivate or archive your own administrator account.',
            'profile', null, 'role', 'SELF_ACTION',
            jsonb_build_object('rule', 'SELF_ACTION')
        );
    end if;

    -- The last active, non-archived administrator must remain.
    if old.role = 'admin'
       and old.is_active
       and not old.is_archived
       and (
           new.role::text <> 'admin'
           or not new.is_active
           or new.is_archived
       ) then
        select count(*)
          into v_others
        from public.profiles p
        where p.role = 'admin'
          and p.is_active
          and not p.is_archived
          and p.id <> old.id;

        if v_others = 0 then
            perform public.neap_raise(
                'INVARIANT',
                'At least one active administrator account must remain.',
                'profile', null, 'role', 'LAST_ADMIN',
                jsonb_build_object('rule', 'LAST_ADMIN', 'active_admins', 0)
            );
        end if;
    end if;

    return new;
end;
$$;

revoke all on function public.protect_last_admin() from public;
revoke all on function public.protect_last_admin() from anon;
revoke all on function public.protect_last_admin() from authenticated;

drop trigger if exists protect_last_admin on public.profiles;
create trigger protect_last_admin
    before update on public.profiles
    for each row execute function public.protect_last_admin();

-- -----------------------------------------------------------------------------
-- 3. admin_update_retention_policy — audited config.manage + is_admin()
-- -----------------------------------------------------------------------------
create or replace function public.admin_update_retention_policy(
    p_data_category    text,
    p_retention_months integer default null,
    p_active           boolean default null,
    p_legal_basis_note text default null
) returns public.retention_policies
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor       uuid := auth.uid();
    v_category    text := btrim(coalesce(p_data_category, ''));
    v_note        text;
    v_row         public.retention_policies;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in.', 'retention_policy', null, 'auth');
    end if;

    if not (public.is_admin() and public.has_capability('config.manage')) then
        perform public.neap_raise('FORBIDDEN', 'Only administrators with configuration permission can edit retention policies.', 'retention_policy', null, 'p_data_category');
    end if;

    if v_category = '' then
        perform public.neap_raise('VALIDATION', 'A data category is required.', 'retention_policy', null, 'p_data_category');
    end if;

    if p_retention_months is not null and p_retention_months <= 0 then
        perform public.neap_raise('VALIDATION', 'Retention months must be greater than zero.', 'retention_policy', null, 'p_retention_months');
    end if;

    if p_legal_basis_note is not null then
        v_note := nullif(btrim(p_legal_basis_note), '');
        if v_note is not null and length(v_note) > 1000 then
            perform public.neap_raise('VALIDATION', 'The legal basis note is too long (maximum 1000 characters).', 'retention_policy', null, 'p_legal_basis_note');
        end if;
    end if;

    select * into v_row
    from public.retention_policies rp
    where rp.data_category = v_category
    for update;

    if not found then
        perform public.neap_raise('NOT_FOUND', 'Retention policy not found.', 'retention_policy', null, 'p_data_category');
    end if;

    update public.retention_policies rp
       set retention_months = coalesce(p_retention_months, rp.retention_months),
           active           = coalesce(p_active, rp.active),
           legal_basis_note = case
                                  when p_legal_basis_note is null then rp.legal_basis_note
                                  else v_note
                              end,
           updated_by       = v_actor,
           updated_at       = now()
     where rp.id = v_row.id
    returning * into v_row;

    perform public.log_activity(
        'config.retention_policy_updated',
        'settings',
        format('Retention policy for %s updated.', v_row.data_category),
        'retention_policy',
        v_row.id,
        jsonb_build_object(
            'data_category', v_row.data_category,
            'retention_months', v_row.retention_months,
            'anchor', v_row.anchor,
            'action', v_row.action,
            'active', v_row.active,
            'no_purge_job', true
        )
    );

    return v_row;
end;
$$;

revoke all on function public.admin_update_retention_policy(text, integer, boolean, text) from public;
revoke all on function public.admin_update_retention_policy(text, integer, boolean, text) from anon;
grant execute on function public.admin_update_retention_policy(text, integer, boolean, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. set_setting(p_key, p_value, p_is_public) → settings
-- -----------------------------------------------------------------------------
create or replace function public.set_setting(
    p_key       text,
    p_value     text,
    p_is_public boolean default null
) returns public.settings
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor      uuid := auth.uid();
    v_key        text := lower(btrim(coalesce(p_key, '')));
    v_trim       text := btrim(coalesce(p_value, ''));
    v_lower      text := lower(btrim(coalesce(p_value, '')));
    v_norm       text;
    v_int        integer;
    v_bad        text;
    v_row        public.settings;
    v_created    boolean := false;
    v_is_public  boolean;
    v_public_keys constant text[] := array[
        'academic_year', 'application_deadline', 'semester', 'college_benefit',
        'shs_benefit', 'office_hours', 'reapplication_open'
    ];
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in.', 'setting', null, 'auth');
    end if;

    if not public.has_capability('config.manage') then
        perform public.neap_raise('FORBIDDEN', 'You do not have permission to change settings.', 'setting', null, 'p_key');
    end if;

    if v_key = '' then
        perform public.neap_raise('VALIDATION', 'A setting key is required.', 'setting', null, 'p_key');
    end if;

    if v_key !~ '^retention\.[a-z0-9_]{1,64}$' then
        if not exists (
            select 1 from public.known_settings() as k(setting_key) where k.setting_key = v_key
        ) then
            perform public.neap_raise('VALIDATION', format('Unknown setting key: %s.', v_key), 'setting', null, 'p_key', null, jsonb_build_object('key', v_key));
        end if;
    end if;

    if p_value is null then
        perform public.neap_raise('VALIDATION', 'A setting value is required.', 'setting', null, 'p_value', null, jsonb_build_object('key', v_key));
    end if;

    -- Value validation + normalisation per key family.
    if v_key in ('college_benefit', 'shs_benefit') then
        if v_trim !~ '^[0-9]+(\.[0-9]+)?$' or length(v_trim) > 12 then
            perform public.neap_raise('VALIDATION', format('Setting %s must be a non-negative amount.', v_key), 'setting', null, 'p_value', null, jsonb_build_object('key', v_key));
        end if;
        v_norm := v_trim;

    elsif v_key = 'capture_session_minutes' then
        if v_trim !~ '^[0-9]+$' or length(v_trim) > 6 then
            perform public.neap_raise('VALIDATION', 'capture_session_minutes must be a whole number between 1 and 1440.', 'setting', null, 'p_value', null, jsonb_build_object('key', v_key));
        end if;
        v_int := v_trim::integer;
        if v_int < 1 or v_int > 1440 then
            perform public.neap_raise('VALIDATION', 'capture_session_minutes must be between 1 and 1440.', 'setting', null, 'p_value', null, jsonb_build_object('key', v_key));
        end if;
        v_norm := v_int::text;

    elsif v_key = 'reapplication_open' then
        if v_trim not in ('0', '1') then
            perform public.neap_raise('VALIDATION', 'reapplication_open must be 0 or 1.', 'setting', null, 'p_value', null, jsonb_build_object('key', v_key));
        end if;
        v_norm := v_trim;

    elsif v_key in (
        'require_period_window',
        'sod.enforce',
        'notify.staff_on_document_submission',
        'capture.require_server_session',
        'documents.allow_waivers',
        'documents.reopen_after_decision'
    ) then
        if v_lower in ('true', '1', 'on', 'yes') then
            v_norm := 'true';
        elsif v_lower in ('false', '0', 'off', 'no') then
            v_norm := 'false';
        else
            perform public.neap_raise('VALIDATION', format('Setting %s must be true or false.', v_key), 'setting', null, 'p_value', null, jsonb_build_object('key', v_key));
        end if;

    elsif v_key = 'notifications.channels' then
        select lower(btrim(x)) into v_bad
        from unnest(string_to_array(v_trim, ',')) as x
        where nullif(btrim(x), '') is not null
          and lower(btrim(x)) not in ('in_app', 'push', 'email')
        limit 1;
        if v_bad is not null then
            perform public.neap_raise('VALIDATION', format('Unknown notification channel: %s.', v_bad), 'setting', null, 'p_value', null, jsonb_build_object('key', v_key, 'channel', v_bad));
        end if;
        select string_agg(tok, ',' order by case tok when 'in_app' then 1 when 'push' then 2 else 3 end)
          into v_norm
        from (
            select distinct lower(btrim(x)) as tok
            from unnest(string_to_array(v_trim, ',')) as x
            where nullif(btrim(x), '') is not null
        ) s;
        if v_norm is null then
            perform public.neap_raise('VALIDATION', 'notifications.channels must list at least one channel (in_app, push, email).', 'setting', null, 'p_value', null, jsonb_build_object('key', v_key));
        end if;

    elsif v_key = 'default_staff_capabilities' then
        select btrim(x) into v_bad
        from unnest(string_to_array(v_trim, ',')) as x
        where nullif(btrim(x), '') is not null
          and not exists (
              select 1 from public.known_capabilities() as k(cap) where k.cap = btrim(x)
          )
        limit 1;
        if v_bad is not null then
            perform public.neap_raise('VALIDATION', format('Unknown capability in default_staff_capabilities: %s.', v_bad), 'setting', null, 'p_value', null, jsonb_build_object('key', v_key, 'capability', v_bad));
        end if;
        select string_agg(tok, ',' order by tok)
          into v_norm
        from (
            select distinct btrim(x) as tok
            from unnest(string_to_array(v_trim, ',')) as x
            where nullif(btrim(x), '') is not null
        ) s;
        v_norm := coalesce(v_norm, '');

    elsif v_key ~ '^retention\.[a-z0-9_]+_months$' then
        if v_trim !~ '^[0-9]+$' or length(v_trim) > 6 then
            perform public.neap_raise('VALIDATION', format('Setting %s must be a whole number of months between 1 and 1200.', v_key), 'setting', null, 'p_value', null, jsonb_build_object('key', v_key));
        end if;
        v_int := v_trim::integer;
        if v_int < 1 or v_int > 1200 then
            perform public.neap_raise('VALIDATION', format('Setting %s must be between 1 and 1200 months.', v_key), 'setting', null, 'p_value', null, jsonb_build_object('key', v_key));
        end if;
        v_norm := v_int::text;

    elsif v_key like 'retention.%' then
        if v_trim = '' or length(v_trim) > 500 then
            perform public.neap_raise('VALIDATION', format('Setting %s must be a non-empty value of at most 500 characters.', v_key), 'setting', null, 'p_value', null, jsonb_build_object('key', v_key));
        end if;
        v_norm := v_trim;

    else
        -- Remaining known text keys (academic_year, semester,
        -- application_deadline, office_hours).
        if v_trim = '' then
            perform public.neap_raise('VALIDATION', format('Setting %s cannot be empty.', v_key), 'setting', null, 'p_value', null, jsonb_build_object('key', v_key));
        end if;
        if length(v_trim) > 500 then
            perform public.neap_raise('VALIDATION', format('Setting %s is too long (maximum 500 characters).', v_key), 'setting', null, 'p_value', null, jsonb_build_object('key', v_key));
        end if;
        v_norm := v_trim;
    end if;

    -- Upsert. is_public: explicit argument wins; otherwise preserved on update
    -- and defaulted to true only for the legacy public keys on insert.
    if exists (select 1 from public.settings s where s.key = v_key) then
        update public.settings s
           set value      = v_norm,
               is_public  = coalesce(p_is_public, s.is_public),
               updated_at = now()
         where s.key = v_key
        returning * into v_row;
        v_created := false;
    else
        v_is_public := coalesce(p_is_public, v_key = any (v_public_keys));
        insert into public.settings (key, value, is_public, updated_at)
        values (v_key, v_norm, v_is_public, now())
        returning * into v_row;
        v_created := true;
    end if;

    perform public.log_activity(
        'config.setting_updated',
        'settings',
        format('Setting %s %s.', v_key, case when v_created then 'created' else 'updated' end),
        'setting',
        null,
        jsonb_build_object(
            'key', v_key,
            'is_public', v_row.is_public,
            'created', v_created,
            -- never record values of internal/sensitive keys
            'value', case when v_key = any (v_public_keys) then v_row.value else null end
        )
    );

    return v_row;
end;
$$;

revoke all on function public.set_setting(text, text, boolean) from public;
revoke all on function public.set_setting(text, text, boolean) from anon;
grant execute on function public.set_setting(text, text, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Account administration RPCs
-- -----------------------------------------------------------------------------

-- 5.1 admin_set_capabilities(p_profile_id, p_capabilities, p_reason)
create or replace function public.admin_set_capabilities(
    p_profile_id   uuid,
    p_capabilities text[],
    p_reason       text
) returns setof public.profile_capabilities
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor    uuid := auth.uid();
    v_profile  public.profiles;
    v_caps     text[] := array[]::text[];
    v_reason   text := nullif(btrim(coalesce(p_reason, '')), '');
    v_bad      text;
    v_revoked  text[] := array[]::text[];
    v_granted  text[] := array[]::text[];
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in.', 'profile', null, 'auth');
    end if;

    if not (public.is_admin() and public.has_capability('account.manage')) then
        perform public.neap_raise('FORBIDDEN', 'You do not have permission to manage account capabilities.', 'profile', null, 'capabilities');
    end if;

    if p_profile_id is null then
        perform public.neap_raise('VALIDATION', 'A profile is required.', 'profile', null, 'p_profile_id');
    end if;

    if v_reason is null then
        perform public.neap_raise('REMARKS_REQUIRED', 'A reason is required when changing account capabilities.', 'profile', null, 'p_reason');
    end if;

    if p_capabilities is null then
        perform public.neap_raise('VALIDATION', 'A capability list is required.', 'profile', null, 'p_capabilities');
    end if;

    select * into v_profile
    from public.profiles p
    where p.id = p_profile_id
    for update;

    if not found then
        perform public.neap_raise('NOT_FOUND', 'Profile not found.', 'profile', null, 'p_profile_id');
    end if;

    if v_profile.role not in ('staff', 'admin') then
        perform public.neap_raise('VALIDATION', 'Capabilities can only be assigned to staff or admin accounts.', 'profile', v_profile.role::text, 'p_profile_id');
    end if;

    select btrim(c.cap) into v_bad
    from unnest(p_capabilities) as c(cap)
    where nullif(btrim(c.cap), '') is not null
      and not exists (
          select 1 from public.known_capabilities() as k(cap) where k.cap = btrim(c.cap)
      )
    limit 1;

    if v_bad is not null then
        perform public.neap_raise('VALIDATION', format('Unknown capability: %s.', v_bad), 'profile', v_profile.role::text, 'p_capabilities', null, jsonb_build_object('capability', v_bad));
    end if;

    select coalesce(array_agg(distinct btrim(c.cap) order by btrim(c.cap)), array[]::text[])
      into v_caps
    from unnest(p_capabilities) as c(cap)
    where nullif(btrim(c.cap), '') is not null;

    perform set_config('neap.rpc_capability', 'account.manage', true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    with revoked as (
        update public.profile_capabilities pc
           set revoked_at = now(),
               revoked_by = v_actor
         where pc.profile_id = p_profile_id
           and pc.revoked_at is null
           and not (pc.capability = any (v_caps))
        returning pc.capability
    )
    select coalesce(array_agg(capability order by capability), array[]::text[])
      into v_revoked
      from revoked;

    with inserted as (
        insert into public.profile_capabilities (profile_id, capability, granted_by, granted_at)
        select p_profile_id, c.cap, v_actor, now()
        from unnest(v_caps) as c(cap)
        where not exists (
            select 1
            from public.profile_capabilities pc
            where pc.profile_id = p_profile_id
              and pc.capability = c.cap
              and pc.revoked_at is null
        )
        returning capability
    )
    select coalesce(array_agg(capability order by capability), array[]::text[])
      into v_granted
      from inserted;

    perform public.log_activity(
        'account.capabilities_updated',
        'admin',
        format('Capabilities updated for %s.', coalesce(nullif(btrim(v_profile.full_name), ''), p_profile_id::text)),
        'profile',
        null,
        jsonb_build_object(
            'profile_id', p_profile_id,
            'capabilities', to_jsonb(v_caps),
            'granted', to_jsonb(v_granted),
            'revoked', to_jsonb(v_revoked),
            'reason', v_reason
        )
    );

    perform public.neap_notify(
        p_profile_id,
        'account.capabilities_changed',
        'Your account permissions were updated',
        'An administrator updated the capabilities assigned to your account.',
        null,
        'profile',
        null,
        jsonb_build_object('capabilities', to_jsonb(v_caps))
    );

    return query
    select pc.*
    from public.profile_capabilities pc
    where pc.profile_id = p_profile_id
      and pc.revoked_at is null
    order by pc.capability;
    return;
end;
$$;

revoke all on function public.admin_set_capabilities(uuid, text[], text) from public;
revoke all on function public.admin_set_capabilities(uuid, text[], text) from anon;
grant execute on function public.admin_set_capabilities(uuid, text[], text) to authenticated;

-- 5.2 admin_promote_account(p_profile_id, p_role, p_capabilities, p_reason)
create or replace function public.admin_promote_account(
    p_profile_id   uuid,
    p_role         text,
    p_capabilities text[] default null,
    p_reason       text default null
) returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor       uuid := auth.uid();
    v_role        text := lower(btrim(coalesce(p_role, '')));
    v_reason      text := nullif(btrim(coalesce(p_reason, '')), '');
    v_profile     public.profiles;
    v_updated     public.profiles;
    v_prev_role   text;
    v_prev_rank   integer;
    v_new_rank    integer;
    v_action      text;
    v_apply_caps  boolean := false;
    v_raw_caps    text[] := array[]::text[];
    v_default     text;
    v_caps        text[] := array[]::text[];
    v_bad         text;
    v_revoked     text[] := array[]::text[];
    v_granted     text[] := array[]::text[];
    v_others      integer := 0;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in.', 'profile', null, 'auth');
    end if;

    if not (public.is_admin() and public.has_capability('account.manage')) then
        perform public.neap_raise('FORBIDDEN', 'You do not have permission to change account roles.', 'profile', null, 'p_role');
    end if;

    if p_profile_id is null then
        perform public.neap_raise('VALIDATION', 'A profile is required.', 'profile', null, 'p_profile_id');
    end if;

    if v_role not in ('student', 'staff', 'admin') then
        perform public.neap_raise('VALIDATION', 'Role must be student, staff or admin.', 'profile', null, 'p_role');
    end if;

    if v_reason is null then
        perform public.neap_raise('REMARKS_REQUIRED', 'A reason is required when changing an account role.', 'profile', null, 'p_reason');
    end if;

    if p_profile_id = v_actor then
        perform public.neap_raise(
            'INVARIANT',
            'You cannot change your own account role.',
            'profile', null, 'p_profile_id', 'SELF_ACTION',
            jsonb_build_object('rule', 'SELF_ACTION')
        );
    end if;

    select * into v_profile
    from public.profiles p
    where p.id = p_profile_id
    for update;

    if not found then
        perform public.neap_raise('NOT_FOUND', 'Profile not found.', 'profile', null, 'p_profile_id');
    end if;

    v_prev_role := v_profile.role::text;

    -- Last active administrator cannot be demoted.
    if v_prev_role = 'admin'
       and v_role <> 'admin'
       and v_profile.is_active
       and not v_profile.is_archived then
        select count(*)
          into v_others
        from public.profiles p
        where p.role = 'admin'
          and p.is_active
          and not p.is_archived
          and p.id <> p_profile_id;

        if v_others = 0 then
            perform public.neap_raise(
                'INVARIANT',
                'The last active administrator cannot be demoted.',
                'profile', v_prev_role, 'p_role', 'LAST_ADMIN',
                jsonb_build_object('rule', 'LAST_ADMIN', 'active_admins', 0)
            );
        end if;
    end if;

    -- Resolve the capability set the new role should hold.
    if v_role = 'student' then
        v_apply_caps := true;
        v_raw_caps := array[]::text[];
    elsif v_role = 'staff' then
        v_apply_caps := true;
        if p_capabilities is not null then
            v_raw_caps := p_capabilities;
        else
            select s.value into v_default
            from public.settings s
            where s.key = 'default_staff_capabilities';
            v_raw_caps := string_to_array(coalesce(v_default, ''), ',');
        end if;
    else
        -- admin: capabilities are redundant (has_capability short-circuits);
        -- apply only when an explicit list was supplied.
        if p_capabilities is not null then
            v_apply_caps := true;
            v_raw_caps := p_capabilities;
        else
            v_apply_caps := false;
        end if;
    end if;

    if v_apply_caps then
        select btrim(c.cap) into v_bad
        from unnest(v_raw_caps) as c(cap)
        where nullif(btrim(c.cap), '') is not null
          and not exists (
              select 1 from public.known_capabilities() as k(cap) where k.cap = btrim(c.cap)
          )
        limit 1;

        if v_bad is not null then
            perform public.neap_raise('VALIDATION', format('Unknown capability: %s.', v_bad), 'profile', v_prev_role, 'p_capabilities', null, jsonb_build_object('capability', v_bad));
        end if;

        select coalesce(array_agg(distinct btrim(c.cap) order by btrim(c.cap)), array[]::text[])
          into v_caps
        from unnest(v_raw_caps) as c(cap)
        where nullif(btrim(c.cap), '') is not null;
    end if;

    perform set_config('neap.rpc_capability', 'account.manage', true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    update public.profiles p
       set role = v_role::public.user_role
     where p.id = p_profile_id
    returning * into v_updated;

    if v_apply_caps then
        with revoked as (
            update public.profile_capabilities pc
               set revoked_at = now(),
                   revoked_by = v_actor
             where pc.profile_id = p_profile_id
               and pc.revoked_at is null
               and not (pc.capability = any (v_caps))
            returning pc.capability
        )
        select coalesce(array_agg(capability order by capability), array[]::text[])
          into v_revoked
          from revoked;

        with inserted as (
            insert into public.profile_capabilities (profile_id, capability, granted_by, granted_at)
            select p_profile_id, c.cap, v_actor, now()
            from unnest(v_caps) as c(cap)
            where not exists (
                select 1
                from public.profile_capabilities pc
                where pc.profile_id = p_profile_id
                  and pc.capability = c.cap
                  and pc.revoked_at is null
            )
            returning capability
        )
        select coalesce(array_agg(capability order by capability), array[]::text[])
          into v_granted
          from inserted;
    end if;

    v_prev_rank := case v_prev_role when 'admin' then 2 when 'staff' then 1 else 0 end;
    v_new_rank  := case v_role      when 'admin' then 2 when 'staff' then 1 else 0 end;
    if v_new_rank > v_prev_rank then
        v_action := 'account.promoted';
    elsif v_new_rank < v_prev_rank then
        v_action := 'account.demoted';
    else
        v_action := 'account.capabilities_updated';
    end if;

    perform public.log_activity(
        v_action,
        'admin',
        format('Account role changed from %s to %s.', v_prev_role, v_role),
        'profile',
        null,
        jsonb_build_object(
            'profile_id', p_profile_id,
            'previous_role', v_prev_role,
            'new_role', v_role,
            'capabilities_applied', v_apply_caps,
            'capabilities', to_jsonb(v_caps),
            'granted', to_jsonb(v_granted),
            'revoked', to_jsonb(v_revoked),
            'reason', v_reason
        )
    );

    perform public.neap_notify(
        p_profile_id,
        'account.role_changed',
        'Your account role was updated',
        format('An administrator changed your account role to %s.', v_role),
        null,
        'profile',
        null,
        jsonb_build_object('previous_role', v_prev_role, 'role', v_role)
    );

    return v_updated;
end;
$$;

revoke all on function public.admin_promote_account(uuid, text, text[], text) from public;
revoke all on function public.admin_promote_account(uuid, text, text[], text) from anon;
grant execute on function public.admin_promote_account(uuid, text, text[], text) to authenticated;

-- 5.3 admin_archive_account(p_profile_id, p_archived, p_reason)
create or replace function public.admin_archive_account(
    p_profile_id uuid,
    p_archived   boolean,
    p_reason     text
) returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor    uuid := auth.uid();
    v_reason   text := nullif(btrim(coalesce(p_reason, '')), '');
    v_profile  public.profiles;
    v_updated  public.profiles;
    v_others   integer := 0;
    v_action   text;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in.', 'profile', null, 'auth');
    end if;

    if not (public.is_admin() and public.has_capability('account.manage')) then
        perform public.neap_raise('FORBIDDEN', 'You do not have permission to archive or restore accounts.', 'profile', null, 'p_archived');
    end if;

    if p_profile_id is null then
        perform public.neap_raise('VALIDATION', 'A profile is required.', 'profile', null, 'p_profile_id');
    end if;

    if p_archived is null then
        perform public.neap_raise('VALIDATION', 'An archive flag is required.', 'profile', null, 'p_archived');
    end if;

    if v_reason is null then
        perform public.neap_raise('REMARKS_REQUIRED', 'A reason is required when archiving or restoring an account.', 'profile', null, 'p_reason');
    end if;

    if p_profile_id = v_actor then
        perform public.neap_raise(
            'INVARIANT',
            'You cannot archive or restore your own account.',
            'profile', null, 'p_profile_id', 'SELF_ACTION',
            jsonb_build_object('rule', 'SELF_ACTION')
        );
    end if;

    select * into v_profile
    from public.profiles p
    where p.id = p_profile_id
    for update;

    if not found then
        perform public.neap_raise('NOT_FOUND', 'Profile not found.', 'profile', null, 'p_profile_id');
    end if;

    if p_archived then
        if v_profile.is_archived then
            perform public.neap_raise('INVALID_STATE', 'The account is already archived.', 'profile', 'archived', 'p_archived');
        end if;

        if v_profile.role = 'admin'
           and v_profile.is_active
           and not v_profile.is_archived then
            select count(*)
              into v_others
            from public.profiles p
            where p.role = 'admin'
              and p.is_active
              and not p.is_archived
              and p.id <> p_profile_id;

            if v_others = 0 then
                perform public.neap_raise(
                    'INVARIANT',
                    'The last active administrator cannot be archived.',
                    'profile', 'active', 'p_archived', 'LAST_ADMIN',
                    jsonb_build_object('rule', 'LAST_ADMIN', 'active_admins', 0)
                );
            end if;
        end if;
    else
        if not v_profile.is_archived then
            perform public.neap_raise('INVALID_STATE', 'The account is not archived.', 'profile', 'active', 'p_archived');
        end if;
    end if;

    perform set_config('neap.rpc_capability', 'account.manage', true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    -- sync_archived_at() fills/clears archived_at.
    update public.profiles p
       set is_archived = p_archived
     where p.id = p_profile_id
    returning * into v_updated;

    v_action := case when p_archived then 'account.archived' else 'account.restored' end;

    perform public.log_activity(
        v_action,
        'admin',
        case
            when p_archived then 'Account archived.'
            else 'Account restored.'
        end,
        'profile',
        null,
        jsonb_build_object(
            'profile_id', p_profile_id,
            'role', v_updated.role::text,
            'is_archived', v_updated.is_archived,
            'reason', v_reason
        )
    );

    perform public.neap_notify(
        p_profile_id,
        v_action,
        case when p_archived then 'Your account was archived' else 'Your account was restored' end,
        case
            when p_archived then 'An administrator archived your account. Contact the NEAP office if you believe this is a mistake.'
            else 'An administrator restored your account.'
        end,
        null,
        'profile',
        null,
        jsonb_build_object('is_archived', p_archived)
    );

    return v_updated;
end;
$$;

revoke all on function public.admin_archive_account(uuid, boolean, text) from public;
revoke all on function public.admin_archive_account(uuid, boolean, text) from anon;
grant execute on function public.admin_archive_account(uuid, boolean, text) to authenticated;

-- 5.4 admin_delete_account(target, p_reason) — guarded 2-arg overload.
--     NOTE: p_reason intentionally has NO default: adding one would make the
--     legacy 1-arg call ambiguous with admin_delete_account(uuid).
create or replace function public.admin_delete_account(
    target   uuid,
    p_reason text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor          uuid := auth.uid();
    v_profile        public.profiles;
    v_reason         text := nullif(btrim(coalesce(p_reason, '')), '');
    v_other_admins   integer := 0;
    v_applications   bigint := 0;
    v_beneficiaries  bigint := 0;
    v_releases       bigint := 0;
    v_participations bigint := 0;
    v_total          bigint := 0;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in.', 'profile', null, 'auth');
    end if;

    if not (public.is_admin() and public.has_capability('account.manage')) then
        perform public.neap_raise('FORBIDDEN', 'You do not have permission to delete accounts.', 'profile', null, 'target');
    end if;

    if target is null then
        perform public.neap_raise('VALIDATION', 'Missing account to delete.', 'profile', null, 'target');
    end if;

    if target = v_actor then
        perform public.neap_raise(
            'INVARIANT',
            'You cannot delete your own account.',
            'profile', null, 'target', 'SELF_ACTION',
            jsonb_build_object('rule', 'SELF_ACTION')
        );
    end if;

    -- A blank/whitespace reason is rejected on the 2-arg overload; null is
    -- reserved for the legacy 1-arg delegation (admin_delete_account(target)).
    if p_reason is not null and v_reason is null then
        perform public.neap_raise('REMARKS_REQUIRED', 'A reason is required when deleting an account.', 'profile', null, 'p_reason');
    end if;

    select * into v_profile
    from public.profiles p
    where p.id = target
    for update;

    if not found then
        perform public.neap_raise('NOT_FOUND', 'That account no longer exists.', 'profile', null, 'target');
    end if;

    if v_profile.role = 'admin'
       and v_profile.is_active
       and not v_profile.is_archived then
        select count(*)
          into v_other_admins
        from public.profiles p
        where p.role = 'admin'
          and p.is_active
          and not p.is_archived
          and p.id <> target;

        if v_other_admins = 0 then
            perform public.neap_raise(
                'INVARIANT',
                'The last active administrator cannot be deleted.',
                'profile', 'active', 'target', 'LAST_ADMIN',
                jsonb_build_object('rule', 'LAST_ADMIN', 'active_admins', 0)
            );
        end if;
    end if;

    -- Records-exist guard: hard delete is refused when the account has
    -- official records; the UI offers archive instead.
    select count(*) into v_applications   from public.applications a          where a.user_id = target;
    select count(*) into v_beneficiaries  from public.beneficiaries b         where b.user_id = target;
    select count(*) into v_releases       from public.scholarship_releases r  where r.user_id = target;
    select count(*) into v_participations from public.service_participations sp where sp.user_id = target;
    v_total := v_applications + v_beneficiaries + v_releases + v_participations;

    if v_total > 0 then
        perform public.neap_raise(
            'INVARIANT',
            'This account has records and cannot be permanently deleted. Archive the account instead.',
            'profile', null, 'target', 'RECORDS_EXIST',
            jsonb_build_object(
                'rule', 'RECORDS_EXIST',
                'counts', jsonb_build_object(
                    'applications', v_applications,
                    'beneficiaries', v_beneficiaries,
                    'scholarship_releases', v_releases,
                    'service_participations', v_participations
                ),
                'applications', v_applications,
                'beneficiaries', v_beneficiaries,
                'scholarship_releases', v_releases,
                'service_participations', v_participations
            )
        );
    end if;

    -- Audit before the cascade: subject_id is bigint, so the uuid goes into
    -- properties; activity_logs.user_id becomes null via ON DELETE SET NULL
    -- while user_name/user_role keep the actor identity.
    perform public.log_activity(
        'account.deleted',
        'admin',
        'Account permanently deleted.',
        'profile',
        null,
        jsonb_build_object(
            'profile_id', target,
            'role', v_profile.role::text,
            'reason', v_reason
        )
    );

    -- Same cascade behaviour as before: profiles and child tables cascade,
    -- activity_logs keep their rows with user_id set to null.
    delete from auth.users where id = target;

    if not found then
        perform public.neap_raise('NOT_FOUND', 'That account no longer exists.', 'profile', null, 'target');
    end if;
end;
$$;

revoke all on function public.admin_delete_account(uuid, text) from public;
revoke all on function public.admin_delete_account(uuid, text) from anon;
grant execute on function public.admin_delete_account(uuid, text) to authenticated;

-- 5.5 admin_delete_account(target) — legacy 1-arg overload kept with the same
--     signature; delegates to the guarded 2-arg overload with a null reason.
create or replace function public.admin_delete_account(target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    perform public.admin_delete_account(target, null::text);
    return;
end;
$$;

revoke all on function public.admin_delete_account(uuid) from public;
revoke all on function public.admin_delete_account(uuid) from anon;
grant execute on function public.admin_delete_account(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Configuration CRUD RPCs (config.manage)
-- -----------------------------------------------------------------------------

-- 6.1 upsert_program_period
create or replace function public.upsert_program_period(
    p_id                     bigint default null,
    p_academic_year          text default null,
    p_semester               text default null,
    p_opens_at               timestamptz default null,
    p_closes_at              timestamptz default null,
    p_reapplication_opens_at timestamptz default null,
    p_status                 text default 'draft',
    p_config                 jsonb default '{}'::jsonb
) returns public.program_periods
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor         uuid := auth.uid();
    v_row           public.program_periods;
    v_year          text;
    v_sem           text;
    v_status        text;
    v_config        jsonb;
    v_allowed_keys  constant text[] := array[
        'require_period_window',
        'allow_correction_after_close',
        'allow_new_application_after_rejection',
        'allow_document_reopen_after_decision',
        'require_documents_verified_before_evaluation',
        'require_documents_verified_before_decision',
        'require_evaluation_before_decision',
        'require_endorsement_before_decision',
        'decision_remarks_required',
        'auto_create_beneficiary_on_approval',
        'sod.endorser_not_evaluator',
        'sod.decider_not_evaluator',
        'sod.decider_not_endorser',
        'allow_document_waivers',
        'service_require_approved_beneficiary'
    ];
    v_bad_key       text;
    v_conflict_id   bigint;
    v_other_open    bigint;
    v_created       boolean := false;
    v_prev_status   text;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in.', 'program_period', null, 'auth');
    end if;

    if not public.has_capability('config.manage') then
        perform public.neap_raise('FORBIDDEN', 'You do not have permission to configure program periods.', 'program_period', null, 'p_id');
    end if;

    if p_id is not null then
        select * into v_row
        from public.program_periods p
        where p.id = p_id
        for update;

        if not found then
            perform public.neap_raise('NOT_FOUND', 'Program period not found.', 'program_period', null, 'p_id');
        end if;

        if v_row.status = 'archived' then
            perform public.neap_raise('INVALID_STATE', 'Archived program periods cannot be modified.', 'program_period', 'archived', 'p_id');
        end if;
    end if;

    if p_id is null then
        v_prev_status := null;
    else
        v_prev_status := v_row.status;
    end if;
    v_created := p_id is null;

    -- Required text columns: insert requires values; update keeps existing
    -- when omitted.
    v_year := btrim(coalesce(p_academic_year, ''));
    if v_year = '' then
        v_year := case when p_id is null then '' else v_row.academic_year end;
    end if;
    v_sem := btrim(coalesce(p_semester, ''));
    if v_sem = '' then
        v_sem := case when p_id is null then '' else v_row.semester end;
    end if;

    if v_year = '' then
        perform public.neap_raise('VALIDATION', 'An academic year is required.', 'program_period', null, 'p_academic_year');
    end if;
    if v_sem = '' then
        perform public.neap_raise('VALIDATION', 'A semester is required.', 'program_period', null, 'p_semester');
    end if;
    if length(v_year) > 100 or length(v_sem) > 100 then
        perform public.neap_raise('VALIDATION', 'Academic year and semester must be at most 100 characters.', 'program_period', null, 'p_academic_year');
    end if;

    -- Status: insert starts as draft or open; update follows the documented
    -- transition graph draft→open→closed→archived (+ draft→archived).
    if p_status is not null then
        v_status := lower(btrim(p_status));
    elsif p_id is not null then
        v_status := v_row.status;
    else
        v_status := 'draft';
    end if;
    if v_status not in ('draft', 'open', 'closed', 'archived') then
        perform public.neap_raise('VALIDATION', 'Status must be draft, open, closed or archived.', 'program_period', v_prev_status, 'p_status');
    end if;

    if p_id is null then
        if v_status not in ('draft', 'open') then
            perform public.neap_raise('VALIDATION', 'A new program period must start as draft or open.', 'program_period', null, 'p_status');
        end if;
    elsif v_status <> v_row.status then
        if not (
            (v_row.status = 'draft'  and v_status in ('open', 'archived'))
            or (v_row.status = 'open'   and v_status = 'closed')
            or (v_row.status = 'closed' and v_status = 'archived')
        ) then
            perform public.neap_raise(
                'INVALID_STATE',
                format('A program period cannot move from %s to %s.', v_row.status, v_status),
                'program_period', v_row.status, 'p_status'
            );
        end if;
    end if;

    -- Window check (mirrors program_periods_window_check).
    if p_closes_at is not null and p_opens_at is not null and p_closes_at <= p_opens_at then
        perform public.neap_raise('VALIDATION', 'The closing date must be after the opening date.', 'program_period', v_prev_status, 'p_closes_at');
    end if;

    -- Config: object with keys from the documented period-config key list and
    -- boolean (or null) values.
    v_config := coalesce(p_config, '{}'::jsonb);
    if p_id is not null and p_config is null then
        v_config := v_row.config;
    end if;
    if jsonb_typeof(v_config) <> 'object' then
        perform public.neap_raise('VALIDATION', 'Config must be a JSON object.', 'program_period', v_prev_status, 'p_config');
    end if;

    select c.k into v_bad_key
    from jsonb_each(v_config) as c(k, v)
    where c.k <> all (v_allowed_keys)
       or jsonb_typeof(c.v) not in ('boolean', 'null')
    limit 1;
    if v_bad_key is not null then
        perform public.neap_raise(
            'VALIDATION',
            format('Unknown or invalid program period config key: %s.', v_bad_key),
            'program_period', v_prev_status, 'p_config', null,
            jsonb_build_object('key', v_bad_key)
        );
    end if;

    -- Unique (academic_year, semester).
    select p.id into v_conflict_id
    from public.program_periods p
    where p.academic_year = v_year
      and p.semester = v_sem
      and p.id is distinct from p_id
    limit 1;
    if v_conflict_id is not null then
        perform public.neap_raise('CONFLICT', 'A program period with this academic year and semester already exists.', 'program_period', v_prev_status, 'p_academic_year');
    end if;

    -- Only one open period at a time.
    if v_status = 'open' then
        select p.id into v_other_open
        from public.program_periods p
        where p.status = 'open'
          and p.id is distinct from p_id
        limit 1;
        if v_other_open is not null then
            perform public.neap_raise('CONFLICT', 'Another program period is already open.', 'program_period', v_prev_status, 'p_status');
        end if;
    end if;

    begin
        if p_id is null then
            insert into public.program_periods (
                academic_year, semester, opens_at, closes_at,
                reapplication_opens_at, status, config, created_by
            ) values (
                v_year, v_sem, p_opens_at, p_closes_at,
                p_reapplication_opens_at, v_status, v_config, v_actor
            )
            returning * into v_row;
        else
            update public.program_periods p
               set academic_year          = v_year,
                   semester               = v_sem,
                   opens_at               = p_opens_at,
                   closes_at              = p_closes_at,
                   reapplication_opens_at = p_reapplication_opens_at,
                   status                 = v_status,
                   config                 = v_config,
                   updated_at             = now()
             where p.id = p_id
            returning * into v_row;
        end if;
    exception when unique_violation then
        perform public.neap_raise('CONFLICT', 'A program period with this academic year and semester already exists or another period is already open.', 'program_period', v_prev_status, 'p_academic_year');
    end;

    perform public.log_activity(
        'config.period_saved',
        'settings',
        format('Program period %s %s saved (%s).', v_row.academic_year, v_row.semester, v_row.status),
        'program_period',
        v_row.id,
        jsonb_build_object(
            'period_id', v_row.id,
            'academic_year', v_row.academic_year,
            'semester', v_row.semester,
            'status', v_row.status,
            'previous_status', v_prev_status,
            'opens_at', v_row.opens_at,
            'closes_at', v_row.closes_at,
            'reapplication_opens_at', v_row.reapplication_opens_at,
            'config', v_row.config,
            'created', v_created
        )
    );

    return v_row;
end;
$$;

revoke all on function public.upsert_program_period(bigint, text, text, timestamptz, timestamptz, timestamptz, text, jsonb) from public;
revoke all on function public.upsert_program_period(bigint, text, text, timestamptz, timestamptz, timestamptz, text, jsonb) from anon;
grant execute on function public.upsert_program_period(bigint, text, text, timestamptz, timestamptz, timestamptz, text, jsonb) to authenticated;

-- 6.2 upsert_period_requirement
create or replace function public.upsert_period_requirement(
    p_id              bigint default null,
    p_period_id       bigint default null,
    p_requirement_key text default null,
    p_label           text default null,
    p_submission_mode public.submission_type default null,
    p_is_required     boolean default true,
    p_sort_order      integer default 0,
    p_applicability   jsonb default '{}'::jsonb,
    p_instructions    text default null,
    p_is_active       boolean default true
) returns public.program_period_requirements
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor     uuid := auth.uid();
    v_row       public.program_period_requirements;
    v_period    public.program_periods;
    v_period_id bigint;
    v_key       text;
    v_label     text;
    v_mode      public.submission_type;
    v_appl      jsonb;
    v_created   boolean := false;
    v_conflict  bigint;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in.', 'program_period_requirement', null, 'auth');
    end if;

    if not public.has_capability('config.manage') then
        perform public.neap_raise('FORBIDDEN', 'You do not have permission to configure program requirements.', 'program_period_requirement', null, 'p_id');
    end if;

    if p_id is not null then
        select * into v_row
        from public.program_period_requirements r
        where r.id = p_id
        for update;

        if not found then
            perform public.neap_raise('NOT_FOUND', 'Requirement not found.', 'program_period_requirement', null, 'p_id');
        end if;

        if p_period_id is not null and p_period_id <> v_row.period_id then
            perform public.neap_raise('VALIDATION', 'A requirement cannot be moved to another program period.', 'program_period_requirement', null, 'p_period_id');
        end if;
        v_period_id := v_row.period_id;
    else
        v_created := true;
        if p_period_id is null then
            perform public.neap_raise('VALIDATION', 'A program period is required.', 'program_period_requirement', null, 'p_period_id');
        end if;
        v_period_id := p_period_id;
    end if;

    select * into v_period
    from public.program_periods p
    where p.id = v_period_id
    for share;

    if not found then
        perform public.neap_raise('NOT_FOUND', 'Program period not found.', 'program_period_requirement', null, 'p_period_id');
    end if;

    if v_period.status = 'archived' then
        perform public.neap_raise('INVALID_STATE', 'Requirements of an archived program period cannot be modified.', 'program_period_requirement', 'archived', 'p_period_id');
    end if;

    v_key := btrim(coalesce(p_requirement_key, ''));
    if v_key = '' then
        v_key := case when p_id is null then '' else v_row.requirement_key end;
    end if;
    if v_key = '' then
        perform public.neap_raise('VALIDATION', 'A requirement key is required.', 'program_period_requirement', v_period.status, 'p_requirement_key');
    end if;
    if length(v_key) > 64 then
        perform public.neap_raise('VALIDATION', 'The requirement key is too long (maximum 64 characters).', 'program_period_requirement', v_period.status, 'p_requirement_key');
    end if;
    if not public.neap_is_document_type(v_key) then
        perform public.neap_raise('VALIDATION', format('Requirement key must be a known document type: %s.', v_key), 'program_period_requirement', v_period.status, 'p_requirement_key');
    end if;

    v_label := btrim(coalesce(p_label, ''));
    if v_label = '' then
        v_label := case when p_id is null then '' else v_row.label end;
    end if;
    if v_label = '' then
        perform public.neap_raise('VALIDATION', 'A requirement label is required.', 'program_period_requirement', v_period.status, 'p_label');
    end if;
    if length(v_label) > 200 then
        perform public.neap_raise('VALIDATION', 'The requirement label is too long (maximum 200 characters).', 'program_period_requirement', v_period.status, 'p_label');
    end if;

    v_mode := p_submission_mode;
    if v_mode is null and p_id is not null then
        v_mode := v_row.submission_mode;
    end if;
    if v_mode is null then
        perform public.neap_raise('VALIDATION', 'A submission mode (camera, upload or f2f) is required.', 'program_period_requirement', v_period.status, 'p_submission_mode');
    end if;

    v_appl := coalesce(p_applicability, '{}'::jsonb);
    if jsonb_typeof(v_appl) <> 'object' then
        perform public.neap_raise('VALIDATION', 'Applicability must be a JSON object.', 'program_period_requirement', v_period.status, 'p_applicability');
    end if;

    select r.id into v_conflict
    from public.program_period_requirements r
    where r.period_id = v_period_id
      and r.requirement_key = v_key
      and r.id is distinct from p_id
    limit 1;
    if v_conflict is not null then
        perform public.neap_raise('CONFLICT', 'A requirement with this key already exists for the period.', 'program_period_requirement', v_period.status, 'p_requirement_key');
    end if;

    begin
        if p_id is null then
            insert into public.program_period_requirements (
                period_id, requirement_key, label, submission_mode, is_required,
                sort_order, applicability, instructions, is_active
            ) values (
                v_period_id, v_key, v_label, v_mode, coalesce(p_is_required, true),
                coalesce(p_sort_order, 0), v_appl,
                nullif(btrim(p_instructions), ''), coalesce(p_is_active, true)
            )
            returning * into v_row;
        else
            update public.program_period_requirements r
               set requirement_key = v_key,
                   label           = v_label,
                   submission_mode = v_mode,
                   is_required     = coalesce(p_is_required, r.is_required),
                   sort_order      = coalesce(p_sort_order, r.sort_order),
                   applicability   = v_appl,
                   instructions    = nullif(btrim(p_instructions), ''),
                   is_active       = coalesce(p_is_active, r.is_active),
                   updated_at      = now()
             where r.id = p_id
            returning * into v_row;
        end if;
    exception when unique_violation then
        perform public.neap_raise('CONFLICT', 'A requirement with this key already exists for the period.', 'program_period_requirement', v_period.status, 'p_requirement_key');
    end;

    perform public.log_activity(
        'config.requirement_saved',
        'settings',
        format('Requirement %s saved for program period #%s.', v_key, v_period_id::text),
        'program_period_requirement',
        v_row.id,
        jsonb_build_object(
            'requirement_id', v_row.id,
            'period_id', v_period_id,
            'requirement_key', v_row.requirement_key,
            'label', v_row.label,
            'submission_mode', v_row.submission_mode::text,
            'is_required', v_row.is_required,
            'sort_order', v_row.sort_order,
            'applicability', v_row.applicability,
            'is_active', v_row.is_active,
            'created', v_created
        )
    );

    return v_row;
end;
$$;

revoke all on function public.upsert_period_requirement(bigint, bigint, text, text, public.submission_type, boolean, integer, jsonb, text, boolean) from public;
revoke all on function public.upsert_period_requirement(bigint, bigint, text, text, public.submission_type, boolean, integer, jsonb, text, boolean) from anon;
grant execute on function public.upsert_period_requirement(bigint, bigint, text, text, public.submission_type, boolean, integer, jsonb, text, boolean) to authenticated;

-- 6.3 upsert_eligibility_criterion
create or replace function public.upsert_eligibility_criterion(
    p_id             bigint default null,
    p_period_id      bigint default null,
    p_code           text default null,
    p_label          text default null,
    p_description    text default null,
    p_criterion_type text default 'manual',
    p_rule           jsonb default '{}'::jsonb,
    p_is_required    boolean default false,
    p_sort_order     integer default 0,
    p_is_active      boolean default true
) returns public.eligibility_criteria
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor     uuid := auth.uid();
    v_row       public.eligibility_criteria;
    v_period    public.program_periods;
    v_period_id bigint;
    v_code      text;
    v_label     text;
    v_type      text;
    v_rule      jsonb;
    v_created   boolean := false;
    v_conflict  bigint;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in.', 'eligibility_criterion', null, 'auth');
    end if;

    if not public.has_capability('config.manage') then
        perform public.neap_raise('FORBIDDEN', 'You do not have permission to configure eligibility criteria.', 'eligibility_criterion', null, 'p_id');
    end if;

    if p_id is not null then
        select * into v_row
        from public.eligibility_criteria c
        where c.id = p_id
        for update;

        if not found then
            perform public.neap_raise('NOT_FOUND', 'Eligibility criterion not found.', 'eligibility_criterion', null, 'p_id');
        end if;

        if p_period_id is not null and p_period_id <> v_row.period_id then
            perform public.neap_raise('VALIDATION', 'A criterion cannot be moved to another program period.', 'eligibility_criterion', null, 'p_period_id');
        end if;
        v_period_id := v_row.period_id;
    else
        v_created := true;
        if p_period_id is null then
            perform public.neap_raise('VALIDATION', 'A program period is required.', 'eligibility_criterion', null, 'p_period_id');
        end if;
        v_period_id := p_period_id;
    end if;

    select * into v_period
    from public.program_periods p
    where p.id = v_period_id
    for share;

    if not found then
        perform public.neap_raise('NOT_FOUND', 'Program period not found.', 'eligibility_criterion', null, 'p_period_id');
    end if;

    if v_period.status = 'archived' then
        perform public.neap_raise('INVALID_STATE', 'Criteria of an archived program period cannot be modified.', 'eligibility_criterion', 'archived', 'p_period_id');
    end if;

    v_code := lower(btrim(coalesce(p_code, '')));
    if v_code = '' then
        v_code := case when p_id is null then '' else v_row.code end;
    end if;
    if v_code !~ '^[a-z0-9_]{2,64}$' then
        perform public.neap_raise('VALIDATION', 'Criterion code must be 2-64 characters of lowercase letters, digits or underscores.', 'eligibility_criterion', v_period.status, 'p_code');
    end if;

    v_label := btrim(coalesce(p_label, ''));
    if v_label = '' then
        v_label := case when p_id is null then '' else v_row.label end;
    end if;
    if v_label = '' then
        perform public.neap_raise('VALIDATION', 'A criterion label is required.', 'eligibility_criterion', v_period.status, 'p_label');
    end if;
    if length(v_label) > 200 then
        perform public.neap_raise('VALIDATION', 'The criterion label is too long (maximum 200 characters).', 'eligibility_criterion', v_period.status, 'p_label');
    end if;

    v_type := lower(btrim(coalesce(p_criterion_type, 'manual')));
    if v_type = '' then
        v_type := case when p_id is null then 'manual' else v_row.criterion_type end;
    end if;
    if v_type not in ('boolean', 'threshold', 'manual') then
        perform public.neap_raise('VALIDATION', 'Criterion type must be boolean, threshold or manual.', 'eligibility_criterion', v_period.status, 'p_criterion_type');
    end if;

    v_rule := coalesce(p_rule, '{}'::jsonb);
    if p_id is not null and p_rule is null then
        v_rule := v_row.rule;
    end if;
    if jsonb_typeof(v_rule) <> 'object' then
        perform public.neap_raise('VALIDATION', 'Rule must be a JSON object.', 'eligibility_criterion', v_period.status, 'p_rule');
    end if;

    select c.id into v_conflict
    from public.eligibility_criteria c
    where c.period_id = v_period_id
      and c.code = v_code
      and c.id is distinct from p_id
    limit 1;
    if v_conflict is not null then
        perform public.neap_raise('CONFLICT', 'A criterion with this code already exists for the period.', 'eligibility_criterion', v_period.status, 'p_code');
    end if;

    begin
        if p_id is null then
            insert into public.eligibility_criteria (
                period_id, code, label, description, criterion_type, rule,
                is_required, sort_order, is_active
            ) values (
                v_period_id, v_code, v_label,
                nullif(btrim(p_description), ''),
                v_type, v_rule,
                coalesce(p_is_required, false),
                coalesce(p_sort_order, 0),
                coalesce(p_is_active, true)
            )
            returning * into v_row;
        else
            update public.eligibility_criteria c
               set code           = v_code,
                   label          = v_label,
                   description    = nullif(btrim(p_description), ''),
                   criterion_type = v_type,
                   rule           = v_rule,
                   is_required    = coalesce(p_is_required, c.is_required),
                   sort_order     = coalesce(p_sort_order, c.sort_order),
                   is_active      = coalesce(p_is_active, c.is_active),
                   updated_at     = now()
             where c.id = p_id
            returning * into v_row;
        end if;
    exception when unique_violation then
        perform public.neap_raise('CONFLICT', 'A criterion with this code already exists for the period.', 'eligibility_criterion', v_period.status, 'p_code');
    end;

    perform public.log_activity(
        'config.criterion_saved',
        'settings',
        format('Eligibility criterion %s saved for program period #%s.', v_code, v_period_id::text),
        'eligibility_criterion',
        v_row.id,
        jsonb_build_object(
            'criterion_id', v_row.id,
            'period_id', v_period_id,
            'code', v_row.code,
            'label', v_row.label,
            'criterion_type', v_row.criterion_type,
            'rule', v_row.rule,
            'is_required', v_row.is_required,
            'sort_order', v_row.sort_order,
            'is_active', v_row.is_active,
            'created', v_created
        )
    );

    return v_row;
end;
$$;

revoke all on function public.upsert_eligibility_criterion(bigint, bigint, text, text, text, text, jsonb, boolean, integer, boolean) from public;
revoke all on function public.upsert_eligibility_criterion(bigint, bigint, text, text, text, text, jsonb, boolean, integer, boolean) from anon;
grant execute on function public.upsert_eligibility_criterion(bigint, bigint, text, text, text, text, jsonb, boolean, integer, boolean) to authenticated;

-- 6.4 upsert_grant_program
create or replace function public.upsert_grant_program(
    p_id        bigint default null,
    p_period_id bigint default null,
    p_code      text default null,
    p_name      text default null,
    p_level     text default null,
    p_is_active boolean default true
) returns public.grant_programs
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor     uuid := auth.uid();
    v_row       public.grant_programs;
    v_period    public.program_periods;
    v_period_id bigint;
    v_code      text;
    v_name      text;
    v_level     text;
    v_created   boolean := false;
    v_conflict  bigint;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in.', 'grant_program', null, 'auth');
    end if;

    if not public.has_capability('config.manage') then
        perform public.neap_raise('FORBIDDEN', 'You do not have permission to configure grant programs.', 'grant_program', null, 'p_id');
    end if;

    if p_id is not null then
        select * into v_row
        from public.grant_programs gp
        where gp.id = p_id
        for update;

        if not found then
            perform public.neap_raise('NOT_FOUND', 'Grant program not found.', 'grant_program', null, 'p_id');
        end if;

        if p_period_id is not null and p_period_id <> v_row.period_id then
            perform public.neap_raise('VALIDATION', 'A grant program cannot be moved to another program period.', 'grant_program', null, 'p_period_id');
        end if;
        v_period_id := v_row.period_id;
    else
        v_created := true;
        if p_period_id is null then
            perform public.neap_raise('VALIDATION', 'A program period is required.', 'grant_program', null, 'p_period_id');
        end if;
        v_period_id := p_period_id;
    end if;

    select * into v_period
    from public.program_periods p
    where p.id = v_period_id
    for share;

    if not found then
        perform public.neap_raise('NOT_FOUND', 'Program period not found.', 'grant_program', null, 'p_period_id');
    end if;

    if v_period.status = 'archived' then
        perform public.neap_raise('INVALID_STATE', 'Grant programs of an archived program period cannot be modified.', 'grant_program', 'archived', 'p_period_id');
    end if;

    v_code := btrim(coalesce(p_code, ''));
    if v_code = '' then
        v_code := case when p_id is null then '' else v_row.code end;
    end if;
    if v_code = '' then
        perform public.neap_raise('VALIDATION', 'A grant program code is required.', 'grant_program', v_period.status, 'p_code');
    end if;
    if length(v_code) > 64 then
        perform public.neap_raise('VALIDATION', 'The grant program code is too long (maximum 64 characters).', 'grant_program', v_period.status, 'p_code');
    end if;

    v_name := btrim(coalesce(p_name, ''));
    if v_name = '' then
        v_name := case when p_id is null then '' else v_row.name end;
    end if;
    if v_name = '' then
        perform public.neap_raise('VALIDATION', 'A grant program name is required.', 'grant_program', v_period.status, 'p_name');
    end if;
    if length(v_name) > 200 then
        perform public.neap_raise('VALIDATION', 'The grant program name is too long (maximum 200 characters).', 'grant_program', v_period.status, 'p_name');
    end if;

    v_level := lower(btrim(coalesce(p_level, '')));
    if v_level = '' then
        v_level := case when p_id is null then '' else v_row.level end;
    end if;
    if v_level not in ('college', 'shs') then
        perform public.neap_raise('VALIDATION', 'Grant program level must be college or shs.', 'grant_program', v_period.status, 'p_level');
    end if;

    select gp.id into v_conflict
    from public.grant_programs gp
    where gp.period_id = v_period_id
      and gp.code = v_code
      and gp.id is distinct from p_id
    limit 1;
    if v_conflict is not null then
        perform public.neap_raise('CONFLICT', 'A grant program with this code already exists for the period.', 'grant_program', v_period.status, 'p_code');
    end if;

    begin
        if p_id is null then
            insert into public.grant_programs (period_id, code, name, level, is_active)
            values (v_period_id, v_code, v_name, v_level, coalesce(p_is_active, true))
            returning * into v_row;
        else
            update public.grant_programs gp
               set code       = v_code,
                   name       = v_name,
                   level      = v_level,
                   is_active  = coalesce(p_is_active, gp.is_active),
                   updated_at = now()
             where gp.id = p_id
            returning * into v_row;
        end if;
    exception when unique_violation then
        perform public.neap_raise('CONFLICT', 'A grant program with this code already exists for the period.', 'grant_program', v_period.status, 'p_code');
    end;

    perform public.log_activity(
        'config.grant_program_saved',
        'settings',
        format('Grant program %s saved for program period #%s.', v_code, v_period_id::text),
        'grant_program',
        v_row.id,
        jsonb_build_object(
            'grant_program_id', v_row.id,
            'period_id', v_period_id,
            'code', v_row.code,
            'name', v_row.name,
            'level', v_row.level,
            'is_active', v_row.is_active,
            'created', v_created
        )
    );

    return v_row;
end;
$$;

revoke all on function public.upsert_grant_program(bigint, bigint, text, text, text, boolean) from public;
revoke all on function public.upsert_grant_program(bigint, bigint, text, text, text, boolean) from anon;
grant execute on function public.upsert_grant_program(bigint, bigint, text, text, text, boolean) to authenticated;

-- 6.5 upsert_grant_level
--     p_currency is text (not char(3)): PostgreSQL does not allow type modifiers
--     in function arguments and bare `character` would mean character(1).
--     The value is validated as 3 uppercase letters and stored in char(3).
create or replace function public.upsert_grant_level(
    p_id         bigint default null,
    p_program_id bigint default null,
    p_code       text default null,
    p_label      text default null,
    p_amount     numeric default null,
    p_currency   text default 'PHP',
    p_slots      integer default null,
    p_sort_order integer default 0,
    p_is_active  boolean default true
) returns public.grant_levels
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor      uuid := auth.uid();
    v_row        public.grant_levels;
    v_program    public.grant_programs;
    v_period     public.program_periods;
    v_program_id bigint;
    v_code       text;
    v_label      text;
    v_amount     numeric(12, 2);
    v_currency   text;
    v_created    boolean := false;
    v_conflict   bigint;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in.', 'grant_level', null, 'auth');
    end if;

    if not public.has_capability('config.manage') then
        perform public.neap_raise('FORBIDDEN', 'You do not have permission to configure grant levels.', 'grant_level', null, 'p_id');
    end if;

    if p_id is not null then
        select * into v_row
        from public.grant_levels gl
        where gl.id = p_id
        for update;

        if not found then
            perform public.neap_raise('NOT_FOUND', 'Grant level not found.', 'grant_level', null, 'p_id');
        end if;

        if p_program_id is not null and p_program_id <> v_row.program_id then
            perform public.neap_raise('VALIDATION', 'A grant level cannot be moved to another grant program.', 'grant_level', null, 'p_program_id');
        end if;
        v_program_id := v_row.program_id;
    else
        v_created := true;
        if p_program_id is null then
            perform public.neap_raise('VALIDATION', 'A grant program is required.', 'grant_level', null, 'p_program_id');
        end if;
        v_program_id := p_program_id;
    end if;

    select * into v_program
    from public.grant_programs gp
    where gp.id = v_program_id
    for share;

    if not found then
        perform public.neap_raise('NOT_FOUND', 'Grant program not found.', 'grant_level', null, 'p_program_id');
    end if;

    select * into v_period
    from public.program_periods p
    where p.id = v_program.period_id
    for share;

    if not found then
        perform public.neap_raise('NOT_FOUND', 'Program period not found.', 'grant_level', null, 'p_program_id');
    end if;

    if v_period.status = 'archived' then
        perform public.neap_raise('INVALID_STATE', 'Grant levels of an archived program period cannot be modified.', 'grant_level', 'archived', 'p_program_id');
    end if;

    v_code := btrim(coalesce(p_code, ''));
    if v_code = '' then
        v_code := case when p_id is null then '' else v_row.code end;
    end if;
    if v_code = '' then
        perform public.neap_raise('VALIDATION', 'A grant level code is required.', 'grant_level', v_period.status, 'p_code');
    end if;
    if length(v_code) > 64 then
        perform public.neap_raise('VALIDATION', 'The grant level code is too long (maximum 64 characters).', 'grant_level', v_period.status, 'p_code');
    end if;

    v_label := btrim(coalesce(p_label, ''));
    if v_label = '' then
        v_label := case when p_id is null then '' else v_row.label end;
    end if;
    if v_label = '' then
        perform public.neap_raise('VALIDATION', 'A grant level label is required.', 'grant_level', v_period.status, 'p_label');
    end if;
    if length(v_label) > 200 then
        perform public.neap_raise('VALIDATION', 'The grant level label is too long (maximum 200 characters).', 'grant_level', v_period.status, 'p_label');
    end if;

    if p_amount is null then
        perform public.neap_raise('VALIDATION', 'A grant amount is required.', 'grant_level', v_period.status, 'p_amount');
    end if;
    if p_amount < 0 then
        perform public.neap_raise('VALIDATION', 'The grant amount cannot be negative.', 'grant_level', v_period.status, 'p_amount');
    end if;
    if p_amount > 9999999999.99 then
        perform public.neap_raise('VALIDATION', 'The grant amount is too large.', 'grant_level', v_period.status, 'p_amount');
    end if;
    v_amount := round(p_amount, 2);

    v_currency := upper(btrim(coalesce(p_currency, 'PHP')));
    if v_currency !~ '^[A-Z]{3}$' then
        perform public.neap_raise('VALIDATION', 'Currency must be a 3-letter code such as PHP.', 'grant_level', v_period.status, 'p_currency');
    end if;

    if p_slots is not null and p_slots < 0 then
        perform public.neap_raise('VALIDATION', 'Slots cannot be negative.', 'grant_level', v_period.status, 'p_slots');
    end if;

    select gl.id into v_conflict
    from public.grant_levels gl
    where gl.program_id = v_program_id
      and gl.code = v_code
      and gl.id is distinct from p_id
    limit 1;
    if v_conflict is not null then
        perform public.neap_raise('CONFLICT', 'A grant level with this code already exists for the program.', 'grant_level', v_period.status, 'p_code');
    end if;

    begin
        if p_id is null then
            insert into public.grant_levels (
                program_id, code, label, amount, currency, slots, sort_order, is_active
            ) values (
                v_program_id, v_code, v_label, v_amount, v_currency::character(3),
                p_slots, coalesce(p_sort_order, 0), coalesce(p_is_active, true)
            )
            returning * into v_row;
        else
            update public.grant_levels gl
               set code       = v_code,
                   label      = v_label,
                   amount     = v_amount,
                   currency   = v_currency::character(3),
                   slots      = p_slots,
                   sort_order = coalesce(p_sort_order, gl.sort_order),
                   is_active  = coalesce(p_is_active, gl.is_active),
                   updated_at = now()
             where gl.id = p_id
            returning * into v_row;
        end if;
    exception when unique_violation then
        perform public.neap_raise('CONFLICT', 'A grant level with this code already exists for the program.', 'grant_level', v_period.status, 'p_code');
    end;

    perform public.log_activity(
        'config.grant_level_saved',
        'settings',
        format('Grant level %s saved for grant program #%s.', v_code, v_program_id::text),
        'grant_level',
        v_row.id,
        jsonb_build_object(
            'grant_level_id', v_row.id,
            'program_id', v_program_id,
            'period_id', v_period.id,
            'code', v_row.code,
            'label', v_row.label,
            'amount', v_row.amount,
            'currency', btrim(v_row.currency),
            'slots', v_row.slots,
            'sort_order', v_row.sort_order,
            'is_active', v_row.is_active,
            'created', v_created
        )
    );

    return v_row;
end;
$$;

revoke all on function public.upsert_grant_level(bigint, bigint, text, text, numeric, text, integer, integer, boolean) from public;
revoke all on function public.upsert_grant_level(bigint, bigint, text, text, numeric, text, integer, integer, boolean) from anon;
grant execute on function public.upsert_grant_level(bigint, bigint, text, text, numeric, text, integer, integer, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. get_next_waitlist_rank
-- -----------------------------------------------------------------------------
-- Already defined by M5 (20261219130000_phase3_application_rpcs.sql) as
-- public.get_next_waitlist_rank(p_period_id bigint) returns integer, stable,
-- security definer, with execute granted to authenticated. Not redefined here
-- to avoid diverging from the M5 implementation.

-- =============================================================================
-- End of migration 20261219190000_phase3_admin_config_rpcs.sql
-- =============================================================================
