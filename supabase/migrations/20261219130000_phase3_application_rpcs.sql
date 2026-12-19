-- =============================================================================
-- E-NEAP · Phase 3 · M5 — Application workflow RPCs & guard triggers (P0/P1)
--
-- Purpose:
--   Adds the guarded application workflow layer:
--     * internal helpers: neap_raise(), log_activity(),
--       neap_notify(), neap_notify_capability(), neap_missing_required_documents(),
--       neap_default_period_id(), neap_period_accepting(),
--       neap_config_flag(), neap_sod_enabled()
--     * protect_application_fields() — extended (same trigger, new body):
--       non-staff writers can no longer touch the Phase 3 workflow columns;
--       RPCs bypass it with the transaction-local `neap.rpc_capability` flag
--     * enforce_application_transition() + trigger on applications
--       (BEFORE INSERT OR UPDATE OF status): validates the transition matrix,
--       authorizes actor/capability, writes application_status_history
--     * enforce_document_transition() + trigger on application_documents
--       (BEFORE UPDATE): validates document status moves, writes
--       document_status_history
--     * get_next_waitlist_rank(bigint)
--     * RPCs (§4.3 A): create_application, submit_application,
--       accept_application, return_application_for_correction,
--       resubmit_application, save_application_evaluation, endorse_application,
--       record_application_decision, promote_waitlisted_application,
--       close_waitlisted_application, assign_application,
--       archive_application, unarchive_application
--
-- Pre-checks (read-only):
--   * M1, M2 (committed as its own execution), M3 and M4 must be applied first.
--     The SQL bodies below reference the `waitlisted` enum label only as text
--     comparisons / runtime casts inside PL/pgSQL bodies (§3.3), never in DDL.
--   * No existing row is modified by this file.
--
-- Notifications:
--   The canonical public.notify(...) helper is created by M8. neap_notify()
--   checks for it with to_regprocedure() and silently no-ops until M8 has been
--   applied, so these RPCs work before and after M8. neap_notify_capability()
--   fans out to active, non-archived staff holding the capability row
--   (admins are intentionally excluded to avoid noise — §7.2).
--
-- Manual maintenance / backfills:
--   Direct status changes executed in the SQL Editor (no JWT, no RPC) are
--   rejected unless the transaction enables the backfill flag first:
--     select set_config('neap.backfill_mode', 'on', true);
--     update public.applications set status = ... where id = ...;
--   Backfilled history rows are flagged is_backfilled = true.
--
-- Transition rules (enforced for every write path, incl. legacy direct writes):
--   draft -> submitted                 owner (applications.user_id = actor)
--   submitted -> under_review          application.review | application.assign
--   submitted|under_review -> incomplete  application.review (+ remarks)
--   incomplete -> submitted            owner
--   incomplete -> under_review         application.review
--   under_review -> approved|rejected|waitlisted  application.decide
--                                      (+ remarks for rejected, eligibility for approved)
--   waitlisted -> approved             application.decide
--   waitlisted -> rejected             application.decide (+ remarks)
--   same status                        allowed (no history row)
--   anything else                      NEAP_INVALID_STATE
--
-- Document status rules (enforce_document_transition):
--   any -> submitted                         owner (student / RPC) or
--                                            document.receive_f2f (staff direct)
--   submitted|under_verification|for_correction|rejected ->
--     verified|for_correction|rejected|under_verification
--                                            document.verify | document.reopen
--   verified -> under_verification|for_correction
--                                            document.reopen, locked_at cleared,
--                                            remarks required for direct writes
--   Note: the trigger is BEFORE UPDATE (not UPDATE OF document_status) because
--   legacy student resubmissions do not send document_status; the trigger
--   treats a direct non-staff update as a move to `submitted`, which is what
--   protect_document_fields() (running alphabetically after it) enforces.
--
-- Compatibility notes:
--   * Legacy SPA direct writes keep working: student submit/resubmit, staff
--     accept/evaluate/forward/decide, archive/unarchive, F2F receipt and
--     document decisions. Staff were backfilled with the full capability set
--     in M1, so capability checks pass. Legacy status moves that are NOT in
--     the matrix above (e.g. submitted -> approved directly) now fail with
--     NEAP_INVALID_STATE — those call sites switch to the RPCs (M5 cut-over).
--   * SoD flags and period config flags default to today's behaviour (off),
--     with `settings['sod.enforce']` as the global default for SoD (§5.4).
--   * protect_document_fields() is intentionally unchanged; M7 document RPCs
--     should set `neap.rpc_capability` / `neap.rpc_actor` and let
--     enforce_document_transition() write document_status_history (do not
--     insert duplicate history rows from the RPC).
--   * get_next_waitlist_rank() lives here per the implementation plan; M11
--     must use `create or replace function public.get_next_waitlist_rank(bigint)`
--     if it defines the function again.
--
-- Idempotent: every function is `create or replace`; triggers are dropped
--   before creation; no table data is modified.
--
-- Rollback (only if the feature must be withdrawn; never after data exists
--   without a backup):
--   drop trigger if exists enforce_document_transition on public.application_documents;
--   drop trigger if exists enforce_application_transition on public.applications;
--   drop function if exists public.unarchive_application(bigint, text);
--   drop function if exists public.archive_application(bigint, text);
--   drop function if exists public.assign_application(bigint, uuid, text);
--   drop function if exists public.close_waitlisted_application(bigint, text, text);
--   drop function if exists public.promote_waitlisted_application(bigint, text);
--   drop function if exists public.record_application_decision(bigint, text, text, integer, bigint);
--   drop function if exists public.endorse_application(bigint, bigint, text);
--   drop function if exists public.save_application_evaluation(bigint, text, text, text, jsonb);
--   drop function if exists public.resubmit_application(bigint);
--   drop function if exists public.return_application_for_correction(bigint, text, text[]);
--   drop function if exists public.accept_application(bigint, uuid);
--   drop function if exists public.submit_application(bigint);
--   drop function if exists public.create_application(bigint);
--   drop function if exists public.get_next_waitlist_rank(bigint);
--   drop function if exists public.enforce_document_transition();
--   drop function if exists public.enforce_application_transition();
--   -- restore public.protect_application_fields() from 20261213000000_init_neap.sql
--   drop function if exists public.neap_sod_enabled(jsonb, text);
--   drop function if exists public.neap_config_flag(jsonb, text, boolean);
--   drop function if exists public.neap_period_accepting(bigint, boolean);
--   drop function if exists public.neap_default_period_id();
--   drop function if exists public.neap_missing_required_documents(bigint);
--   drop function if exists public.neap_notify_capability(text, text, text, text, text, text, bigint, jsonb, text);
--   drop function if exists public.neap_notify(uuid, text, text, text, text, text, bigint, jsonb, text);
--   drop function if exists public.log_activity(text, text, text, text, bigint, jsonb);
--   drop function if exists public.neap_raise(text, text, text, text, text, text, jsonb);
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Internal helpers (not granted to authenticated)
-- -----------------------------------------------------------------------------

-- Single raise point so every error follows §4.2:
--   errcode P0001, message 'NEAP_<CODE>: ...', detail JSON object.
create or replace function public.neap_raise(
    p_code           text,
    p_message        text,
    p_entity         text default null,
    p_current_status text default null,
    p_field          text default null,
    p_prerequisite   text default null,
    p_extra          jsonb default '{}'::jsonb
) returns void
language plpgsql
as $$
begin
    raise exception using
        errcode = 'P0001',
        message = 'NEAP_' || p_code || ': ' || p_message,
        detail  = (
            jsonb_build_object(
                'entity', p_entity,
                'current_status', p_current_status,
                'field', p_field,
                'prerequisite', p_prerequisite
            ) || coalesce(p_extra, '{}'::jsonb)
        )::text;
    return;
end;
$$;

-- Audit helper (§4.1). set_activity_identity() fills user_id/user_name/
-- user_role from auth.uid() on insert.
create or replace function public.log_activity(
    p_action       text,
    p_category     text,
    p_description  text,
    p_subject_type text,
    p_subject_id   bigint,
    p_properties   jsonb default '{}'::jsonb
) returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
    v_id bigint;
begin
    insert into public.activity_logs (
        action, category, description, subject_type, subject_id, properties
    ) values (
        p_action,
        p_category,
        coalesce(nullif(btrim(p_description), ''), p_action),
        p_subject_type,
        p_subject_id,
        coalesce(p_properties, '{}'::jsonb)
    )
    returning id into v_id;

    return v_id;
end;
$$;

-- Notification shim. Calls public.notify(...) (M8) by dynamic SQL; no-ops
-- until M8 exists. Failures never roll back the business transaction.
create or replace function public.neap_notify(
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
    v_id bigint;
begin
    if p_user_id is null or p_type is null or p_title is null then
        return null;
    end if;

    if to_regprocedure('public.notify(uuid,text,text,text,text,text,bigint,jsonb,text)') is null then
        return null;
    end if;

    begin
        execute 'select public.notify($1, $2, $3, $4, $5, $6, $7, $8, $9)'
           into v_id
          using p_user_id, p_type, p_title, p_body, p_link,
                p_entity_type, p_entity_id, p_data, p_dedupe_key;
    exception when others then
        raise warning 'NEAP: notification % was not created: %', p_type, sqlerrm;
        v_id := null;
    end;

    return v_id;
end;
$$;

-- One notification per active, non-archived staff profile holding the
-- capability (admins excluded — §7.2 p_include_admins = false).
create or replace function public.neap_notify_capability(
    p_capability  text,
    p_type        text,
    p_title       text,
    p_body        text default null,
    p_link        text default null,
    p_entity_type text default null,
    p_entity_id   bigint default null,
    p_data        jsonb default null,
    p_dedupe_key  text default null
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_user  uuid;
    v_count integer := 0;
begin
    for v_user in
        select p.id
        from public.profiles p
        where p.role = 'staff'
          and p.is_active
          and not p.is_archived
          and exists (
              select 1
              from public.profile_capabilities pc
              where pc.profile_id = p.id
                and pc.capability = p_capability
                and pc.revoked_at is null
          )
        order by p.id
    loop
        perform public.neap_notify(
            v_user, p_type, p_title, p_body, p_link,
            p_entity_type, p_entity_id, p_data, p_dedupe_key
        );
        v_count := v_count + 1;
    end loop;

    return v_count;
end;
$$;

-- Required active requirement keys for the application period that do not
-- have a verified application_documents row yet. Empty array when the
-- application has no period (configuration not set up).
create or replace function public.neap_missing_required_documents(p_application_id bigint)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_period_id bigint;
    v_keys      text[];
begin
    select a.period_id into v_period_id
    from public.applications a
    where a.id = p_application_id;

    if v_period_id is null then
        return array[]::text[];
    end if;

    select coalesce(array_agg(r.requirement_key order by r.sort_order, r.id), array[]::text[])
      into v_keys
    from public.program_period_requirements r
    where r.period_id = v_period_id
      and r.is_active
      and r.is_required
      and not exists (
          select 1
          from public.application_documents d
          where d.application_id = p_application_id
            and d.document_type::text = r.requirement_key
            and d.document_status = 'verified'
      );

    return coalesce(v_keys, array[]::text[]);
end;
$$;

-- Current open period, else the most recent period, else null.
create or replace function public.neap_default_period_id()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(
        (select p.id from public.program_periods p where p.status = 'open' order by p.id asc limit 1),
        (select p.id from public.program_periods p order by p.id desc limit 1)
    );
$$;

-- Whether a period currently accepts (re)submissions.
--   * null / missing period -> true (no configuration; legacy behaviour)
--   * closed / archived     -> false
--   * require_period_window = 'true' (settings) additionally requires status = 'open'
--   * opens_at / closes_at are enforced whenever set
--   * allow_correction_after_close = 'true' in period.config bypasses the gate
create or replace function public.neap_period_accepting(
    p_period_id                bigint,
    p_allow_correction_after_close boolean default false
) returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_period   public.program_periods;
    v_setting  text;
    v_required boolean;
begin
    if p_period_id is null then
        return true;
    end if;

    select * into v_period from public.program_periods p where p.id = p_period_id;
    if not found then
        return true;
    end if;

    if p_allow_correction_after_close
       and coalesce(v_period.config ->> 'allow_correction_after_close', '') = 'true' then
        return true;
    end if;

    if v_period.status in ('closed', 'archived') then
        return false;
    end if;

    select s.value into v_setting from public.settings s where s.key = 'require_period_window';
    v_required := lower(btrim(coalesce(v_setting, ''))) in ('true', '1', 'on', 'yes');
    if v_required and v_period.status <> 'open' then
        return false;
    end if;

    if v_period.opens_at is not null and now() < v_period.opens_at then
        return false;
    end if;
    if v_period.closes_at is not null and now() > v_period.closes_at then
        return false;
    end if;

    return true;
end;
$$;

-- Period config boolean flag (jsonb true/false or 'true'/'1'/'on'/'yes').
create or replace function public.neap_config_flag(
    p_config  jsonb,
    p_key     text,
    p_default boolean default false
) returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare
    v_value text;
begin
    if p_config is null then
        return coalesce(p_default, false);
    end if;

    v_value := nullif(btrim(coalesce(p_config ->> p_key, '')), '');
    if v_value is null then
        return coalesce(p_default, false);
    end if;

    return lower(v_value) in ('true', '1', 'on', 'yes');
end;
$$;

-- Separation-of-duties flag: period config override, else settings['sod.enforce'],
-- else the approved default (D12): evaluator != final approver is ON, the other
-- role pairs are OFF until configured.
create or replace function public.neap_sod_enabled(p_config jsonb, p_flag text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_value text;
begin
    if p_config is not null and p_config ? p_flag then
        v_value := nullif(btrim(coalesce(p_config ->> p_flag, '')), '');
        if v_value is not null then
            return lower(v_value) in ('true', '1', 'on', 'yes');
        end if;
    end if;

    select s.value into v_value from public.settings s where s.key = 'sod.enforce';
    if nullif(btrim(coalesce(v_value, '')), '') is not null then
        return lower(btrim(v_value)) in ('true', '1', 'on', 'yes');
    end if;

    return p_flag = 'sod.decider_not_evaluator';
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. protect_application_fields() — extended (trigger already exists from init;
--    create or replace keeps the existing `protect_application_fields` trigger)
-- -----------------------------------------------------------------------------
-- RPC callers set `neap.rpc_capability` transaction-locally (set_config with
-- is_local = true) after their own explicit ownership/capability checks, so
-- this student guard steps aside for them. Direct client writes behave as
-- before, plus the Phase 3 workflow columns are forced to their OLD values.
create or replace function public.protect_application_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if nullif(current_setting('neap.rpc_capability', true), '') is not null then
        return new;
    end if;

    if auth.uid() is not null and not public.is_staff() then
        if tg_op = 'INSERT' then
            new.status := 'draft';
            new.eligibility := 'pending';
            new.evaluation_remarks := null;
            new.recommended_for_approval := false;
            new.forwarded_to_head := false;
            new.evaluated_by := null;
            new.evaluated_at := null;
            new.forwarded_at := null;
            new.reviewed_by := null;
            new.reviewed_at := null;
            new.period_id := null;
            new.assigned_to := null;
            new.assigned_at := null;
            new.status_changed_at := null;
            new.resubmitted_at := null;
            new.applicant_snapshot := null;
            new.waitlist_rank := null;
            new.is_archived := false;
            new.archived_at := null;
        else
            if new.user_id is distinct from old.user_id
               or new.eligibility is distinct from old.eligibility
               or new.evaluation_remarks is distinct from old.evaluation_remarks
               or new.recommended_for_approval is distinct from old.recommended_for_approval
               or new.forwarded_to_head is distinct from old.forwarded_to_head
               or new.evaluated_by is distinct from old.evaluated_by
               or new.evaluated_at is distinct from old.evaluated_at
               or new.forwarded_at is distinct from old.forwarded_at
               or new.reviewed_by is distinct from old.reviewed_by
               or new.reviewed_at is distinct from old.reviewed_at then
                raise exception 'Only NEAP staff can evaluate or review an application.';
            end if;

            if new.status is distinct from old.status
               and new.status not in ('submitted', 'incomplete') then
                raise exception 'Students may only submit their application or mark it incomplete.';
            end if;

            -- Phase 3 workflow columns are managed by RPCs / triggers only.
            new.period_id := old.period_id;
            new.assigned_to := old.assigned_to;
            new.assigned_at := old.assigned_at;
            new.resubmitted_at := old.resubmitted_at;
            new.applicant_snapshot := old.applicant_snapshot;
            new.waitlist_rank := old.waitlist_rank;
            new.is_archived := old.is_archived;
            new.archived_at := old.archived_at;
            if new.status is not distinct from old.status then
                new.status_changed_at := old.status_changed_at;
            end if;
        end if;
    end if;

    return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. enforce_application_transition() — state machine + history writer
-- -----------------------------------------------------------------------------
-- BEFORE INSERT OR UPDATE OF status on applications. Fires alphabetically
-- before protect_application_fields() / sync_archived_at(), so it sees the
-- requested NEW.status.
-- Actor/capability resolution:
--   1. `neap.backfill_mode` = 'on'  -> trusted maintenance path
--   2. `neap.rpc_capability` set    -> set by an RPC after its own checks
--   3. otherwise                    -> auth.uid() + public.has_capability()
create or replace function public.enforce_application_transition()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_rpc_cap     text := nullif(current_setting('neap.rpc_capability', true), '');
    v_rpc_actor   uuid := nullif(current_setting('neap.rpc_actor', true), '')::uuid;
    v_actor       uuid := coalesce(v_rpc_actor, auth.uid());
    v_backfill    boolean := coalesce(current_setting('neap.backfill_mode', true), '') = 'on';
    v_from        text;
    v_to          text;
    v_needed      text[];
    v_allowed     boolean := false;
    v_used_cap    text;
    v_changed_by  uuid;
    v_hist_remarks text;
begin
    -- INSERT: only drafts may be created directly; non-draft inserts require
    -- an RPC flag or backfill mode.
    if tg_op = 'INSERT' then
        if new.status = 'draft' then
            return new;
        end if;
        if v_backfill or v_rpc_cap is not null then
            new.status_changed_at := coalesce(new.status_changed_at, now());
            return new;
        end if;

        perform public.neap_raise(
            'INVALID_STATE', 'New applications must start as drafts.',
            'application', null, 'status', null
        );
        return new;
    end if;

    -- UPDATE with unchanged status: nothing to guard or record.
    if new.status is not distinct from old.status then
        return new;
    end if;

    v_from := old.status::text;
    v_to := new.status::text;
    new.status_changed_at := now();
    v_changed_by := (select p.id from public.profiles p where p.id = v_actor);

    -- Trusted maintenance / backfill path.
    if v_backfill then
        insert into public.application_status_history (
            application_id, from_status, to_status, changed_by, changed_by_capability,
            remarks, metadata, is_backfilled
        ) values (
            old.id, old.status, new.status, v_changed_by, 'backfill',
            nullif(btrim(coalesce(new.remarks, old.remarks, '')), ''),
            jsonb_build_object('backfilled', true), true
        );
        return new;
    end if;

    -- Transition matrix: valid pair -> required actor/capability.
    if v_from = 'draft' and v_to = 'submitted' then
        v_needed := array['owner'];
    elsif v_from = 'submitted' and v_to = 'under_review' then
        v_needed := array['application.review', 'application.assign'];
    elsif v_from in ('submitted', 'under_review') and v_to = 'incomplete' then
        v_needed := array['application.review'];
    elsif v_from = 'incomplete' and v_to = 'submitted' then
        v_needed := array['owner'];
    elsif v_from = 'incomplete' and v_to = 'under_review' then
        v_needed := array['application.review'];
    elsif v_from = 'under_review' and v_to in ('approved', 'rejected', 'waitlisted') then
        v_needed := array['application.decide'];
    elsif v_from = 'waitlisted' and v_to = 'approved' then
        v_needed := array['application.decide'];
    elsif v_from = 'waitlisted' and v_to = 'rejected' then
        v_needed := array['application.decide'];
    else
        perform public.neap_raise(
            'INVALID_STATE',
            'Application cannot change from ' || v_from || ' to ' || v_to || '.',
            'application', v_from, null, null
        );
    end if;

    if v_actor is null then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot change the status of this application.',
            'application', v_from, null, null
        );
    end if;

    -- Authorization.
    if 'owner' = any(v_needed) then
        if v_actor = old.user_id then
            v_allowed := true;
            v_used_cap := 'owner';
        end if;
    elsif v_rpc_cap is not null then
        if v_rpc_cap = any(v_needed) then
            v_allowed := true;
            v_used_cap := v_rpc_cap;
        end if;
    else
        foreach v_used_cap in array v_needed loop
            if public.has_capability(v_used_cap) then
                v_allowed := true;
                exit;
            end if;
        end loop;
        if not v_allowed then
            v_used_cap := null;
        end if;
    end if;

    if not v_allowed then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot perform this action.',
            'application', v_from, null, null
        );
    end if;

    -- Target prerequisites.
    if v_to = 'incomplete' then
        if nullif(btrim(coalesce(new.remarks, '')), '') is null then
            perform public.neap_raise(
                'REMARKS_REQUIRED',
                'Remarks are required when returning an application for correction.',
                'application', v_from, 'p_remarks', null
            );
        end if;
    elsif v_to = 'rejected' then
        if nullif(btrim(coalesce(new.remarks, '')), '') is null then
            perform public.neap_raise(
                'REMARKS_REQUIRED',
                'A reason is required when rejecting an application.',
                'application', v_from, 'p_remarks', null
            );
        end if;
    elsif v_to = 'approved' then
        if new.eligibility = 'ineligible' then
            perform public.neap_raise(
                'PREREQUISITE', 'An ineligible application cannot be approved.',
                'application', v_from, null, 'NOT_ELIGIBLE'
            );
        end if;
    end if;

    -- History remarks: the correction instructions travel with the move to
    -- `submitted`; decision remarks travel with the decision itself.
    if v_to in ('incomplete', 'rejected', 'waitlisted') then
        v_hist_remarks := nullif(btrim(coalesce(new.remarks, '')), '');
    elsif v_from = 'incomplete' and v_to = 'submitted' then
        v_hist_remarks := nullif(btrim(coalesce(old.remarks, '')), '');
    else
        v_hist_remarks := null;
    end if;

    insert into public.application_status_history (
        application_id, from_status, to_status, changed_by, changed_by_capability,
        remarks, metadata, is_backfilled
    ) values (
        old.id, old.status, new.status, v_changed_by, v_used_cap,
        v_hist_remarks, null, false
    );

    return new;
end;
$$;

drop trigger if exists enforce_application_transition on public.applications;
create trigger enforce_application_transition
    before insert or update of status on public.applications
    for each row execute function public.enforce_application_transition();

-- -----------------------------------------------------------------------------
-- 4. enforce_document_transition() — document state machine + history writer
-- -----------------------------------------------------------------------------
-- BEFORE UPDATE on application_documents. Direct student updates are treated
-- as a resubmission (target `submitted`) because protect_document_fields()
-- coerces the row to that state afterwards (it runs alphabetically after this
-- trigger). When it raises, the whole statement (and the history row) rolls
-- back — no history is recorded for rejected writes.
create or replace function public.enforce_document_transition()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_rpc_cap        text := nullif(current_setting('neap.rpc_capability', true), '');
    v_rpc_actor      uuid := nullif(current_setting('neap.rpc_actor', true), '')::uuid;
    v_actor          uuid := coalesce(v_rpc_actor, auth.uid());
    v_backfill       boolean := coalesce(current_setting('neap.backfill_mode', true), '') = 'on';
    v_student_direct boolean;
    v_from           public.document_status;
    v_to             public.document_status;
    v_cap            text;
    v_changed_by     uuid;
    v_version_id     bigint;
    v_remarks        text;
    v_owner          uuid;
begin
    v_student_direct := v_rpc_cap is null and v_actor is not null and not public.is_staff();
    v_from := old.document_status;
    if v_student_direct then
        v_to := 'submitted'::public.document_status;
    else
        v_to := new.document_status;
    end if;

    if v_to is not distinct from v_from then
        return new;
    end if;

    v_changed_by := (select p.id from public.profiles p where p.id = v_actor);

    -- Trusted maintenance / backfill path.
    if v_backfill then
        v_version_id := (
            select dv.id from public.document_versions dv
            where dv.document_id = old.id
              and dv.version_number = greatest(coalesce(old.current_version, 1), 1)
        );
        insert into public.document_status_history (
            document_id, version_id, from_status, to_status, changed_by,
            changed_by_capability, remarks, metadata, is_backfilled
        ) values (
            old.id, v_version_id, v_from, v_to, v_changed_by, 'backfill',
            nullif(btrim(coalesce(new.remarks, '')), ''),
            jsonb_build_object('backfilled', true), true
        );
        return new;
    end if;

    if v_to = 'submitted' then
        -- any -> submitted: new version / student resubmission / F2F receipt
        if v_student_direct then
            v_owner := (select a.user_id from public.applications a where a.id = old.application_id);
            if v_actor is distinct from v_owner then
                perform public.neap_raise(
                    'FORBIDDEN', 'You cannot submit a document for this application.',
                    'document', v_from::text, null, null
                );
            end if;
            v_cap := 'owner';
            v_remarks := null;
        else
            if v_actor is null then
                perform public.neap_raise(
                    'FORBIDDEN', 'You cannot change the status of this document.',
                    'document', v_from::text, null, null
                );
            end if;
            if v_rpc_cap = 'owner' then
                v_owner := (select a.user_id from public.applications a where a.id = old.application_id);
                if v_actor is distinct from v_owner then
                    perform public.neap_raise(
                        'FORBIDDEN', 'You cannot submit a document for this application.',
                        'document', v_from::text, null, null
                    );
                end if;
                v_cap := 'owner';
            elsif v_rpc_cap is not null then
                v_cap := v_rpc_cap;
            else
                v_cap := 'document.receive_f2f';
                if not public.has_capability(v_cap) then
                    perform public.neap_raise(
                        'FORBIDDEN', 'Your account cannot record documents as received.',
                        'document', v_from::text, null, null
                    );
                end if;
            end if;
            v_remarks := nullif(btrim(coalesce(new.remarks, '')), '');
        end if;
    elsif v_from = 'verified' then
        -- Reopening a verified document: only to under_verification / for_correction.
        if v_to not in ('under_verification', 'for_correction') then
            perform public.neap_raise(
                'INVALID_STATE',
                'A verified document can only be reopened for verification or correction.',
                'document', v_from::text, null, null
            );
        end if;
        v_cap := 'document.reopen';
        if v_actor is null then
            perform public.neap_raise(
                'FORBIDDEN', 'Your account cannot reopen a verified document.',
                'document', v_from::text, null, null
            );
        end if;
        if not (
            (v_rpc_cap is not null and v_rpc_cap = v_cap)
            or (v_rpc_cap is null and public.has_capability(v_cap))
        ) then
            perform public.neap_raise(
                'FORBIDDEN', 'Your account cannot reopen a verified document.',
                'document', v_from::text, null, null
            );
        end if;
        if new.locked_at is not null then
            perform public.neap_raise(
                'PREREQUISITE',
                'The document is locked; clear locked_at when reopening it.',
                'document', v_from::text, null, 'DOC_LOCKED'
            );
        end if;
        if nullif(btrim(coalesce(new.remarks, '')), '') is null and v_rpc_cap is null then
            perform public.neap_raise(
                'REMARKS_REQUIRED', 'A reason is required to reopen a verified document.',
                'document', v_from::text, 'remarks', null
            );
        end if;
        v_remarks := nullif(btrim(coalesce(new.remarks, '')), '');
    elsif v_from in ('submitted', 'under_verification', 'for_correction', 'rejected')
          and v_to in ('verified', 'for_correction', 'rejected', 'under_verification') then
        if v_actor is null then
            perform public.neap_raise(
                'FORBIDDEN', 'Your account cannot change the status of this document.',
                'document', v_from::text, null, null
            );
        end if;
        if not (
            (v_rpc_cap is not null and v_rpc_cap in ('document.verify', 'document.reopen'))
            or (v_rpc_cap is null and (
                public.has_capability('document.verify')
                or public.has_capability('document.reopen')
            ))
        ) then
            perform public.neap_raise(
                'FORBIDDEN', 'Your account cannot record document verification decisions.',
                'document', v_from::text, null, null
            );
        end if;
        v_cap := coalesce(v_rpc_cap, 'document.verify');
        v_remarks := nullif(btrim(coalesce(new.remarks, '')), '');
    else
        perform public.neap_raise(
            'INVALID_STATE',
            'Document cannot change from ' || v_from::text || ' to ' || v_to::text || '.',
            'document', v_from::text, null, null
        );
    end if;

    v_version_id := (
        select dv.id from public.document_versions dv
        where dv.document_id = old.id
          and dv.version_number = greatest(coalesce(new.current_version, 1), 1)
    );

    insert into public.document_status_history (
        document_id, version_id, from_status, to_status, changed_by,
        changed_by_capability, remarks, metadata, is_backfilled
    ) values (
        old.id, v_version_id, v_from, v_to, v_changed_by, v_cap,
        v_remarks, null, false
    );

    return new;
end;
$$;

drop trigger if exists enforce_document_transition on public.application_documents;
create trigger enforce_document_transition
    before update on public.application_documents
    for each row execute function public.enforce_document_transition();

-- -----------------------------------------------------------------------------
-- 5. get_next_waitlist_rank
-- -----------------------------------------------------------------------------
create or replace function public.get_next_waitlist_rank(p_period_id bigint)
returns integer
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(max(w.rank), 0) + 1
    from public.application_waitlist w
    where w.status = 'waiting'
      and (
          w.period_id = p_period_id
          or (p_period_id is null and w.period_id is null)
      );
$$;

-- -----------------------------------------------------------------------------
-- 6. Application lifecycle RPCs (§4.3 A)
-- -----------------------------------------------------------------------------

-- create_application — thin RPC from §4.4 that wraps next_reference_no() +
-- draft insert with the one-active-per-period and re-application gates.
create or replace function public.create_application(p_period_id bigint default null)
returns public.applications
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor     uuid := auth.uid();
    v_profile   public.profiles;
    v_period    public.program_periods;
    v_period_id bigint;
    v_existing  public.applications;
    v_final     public.applications;
    v_reapply   text;
    v_app       public.applications;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to start an application.', 'application');
    end if;

    select * into v_profile from public.profiles p where p.id = v_actor;
    if not found then
        perform public.neap_raise('FORBIDDEN', 'Your account cannot start an application.', 'application');
    end if;
    if not v_profile.is_active or v_profile.is_archived then
        perform public.neap_raise('FORBIDDEN', 'Your account cannot start an application.', 'application');
    end if;

    if p_period_id is not null then
        select * into v_period from public.program_periods p where p.id = p_period_id;
        if not found then
            perform public.neap_raise('NOT_FOUND', 'Application period not found.', 'program_period', null, 'p_period_id');
        end if;
        v_period_id := v_period.id;
    else
        v_period_id := public.neap_default_period_id();
    end if;

    if not public.neap_period_accepting(v_period_id, false) then
        perform public.neap_raise(
            'PREREQUISITE', 'The application period is closed.',
            'application', null, 'p_period_id', 'PERIOD_CLOSED'
        );
    end if;

    -- One active application per user per period (mirrors the unique index).
    select * into v_existing
    from public.applications a
    where a.user_id = v_actor
      and a.status in ('draft', 'submitted', 'under_review', 'incomplete')
      and not a.is_archived
      and a.period_id is not distinct from v_period_id
    order by a.id desc
    limit 1;
    if found then
        perform public.neap_raise(
            'CONFLICT', 'You already have an active application for this period.',
            'application', v_existing.status::text, 'p_period_id', null,
            jsonb_build_object('application_id', v_existing.id)
        );
    end if;

    -- Re-application gate (D5): a final (approved/rejected) application in the
    -- same period (or with no periods configured) requires settings.reapplication_open
    -- = '1' or period config allow_new_application_after_rejection = 'true'; a
    -- later application period counts as a fresh application period.
    select * into v_final
    from public.applications a
    where a.user_id = v_actor
      and a.status in ('approved', 'rejected')
    order by a.id desc
    limit 1;
    if found then
        if v_period_id is null or v_final.period_id is not distinct from v_period_id then
            select s.value into v_reapply from public.settings s where s.key = 'reapplication_open';
            if coalesce(v_reapply, '') <> '1'
               and not exists (
                   select 1
                   from public.program_periods p
                   where p.id = v_period_id
                     and public.neap_config_flag(p.config, 'allow_new_application_after_rejection')
               ) then
                perform public.neap_raise(
                    'PREREQUISITE',
                    'Applications for the next semester are not open yet. NEAP will announce when approved scholars can apply again.',
                    'application', v_final.status::text, 'p_period_id', 'REAPPLICATION_CLOSED'
                );
            end if;
        end if;
    end if;

    perform set_config('neap.rpc_capability', 'owner', true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    begin
        insert into public.applications (
            user_id, application_type, reference_no, status, eligibility, period_id
        ) values (
            v_actor, 'new', public.next_reference_no(), 'draft', 'pending', v_period_id
        )
        returning * into v_app;
    exception when unique_violation then
        perform public.neap_raise(
            'CONFLICT', 'You already have an active application for this period.',
            'application', null, 'p_period_id', null
        );
    end;

    perform public.log_activity(
        'application.created', 'application',
        'Application ' || coalesce(v_app.reference_no, v_app.id::text) || ' started.',
        'application', v_app.id,
        jsonb_build_object('application_id', v_app.id, 'period_id', v_period_id)
    );

    return v_app;
end;
$$;

-- submit_application
create or replace function public.submit_application(p_application_id bigint)
returns public.applications
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor      uuid := auth.uid();
    v_profile    public.profiles;
    v_app        public.applications;
    v_period_id  bigint;
    v_existing   bigint;
    v_snapshot   jsonb;
    v_history_id bigint;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to submit an application.', 'application');
    end if;

    select * into v_profile from public.profiles p where p.id = v_actor;
    if not found then
        perform public.neap_raise('FORBIDDEN', 'Your account cannot submit applications.', 'application');
    end if;
    if not v_profile.is_active or v_profile.is_archived then
        perform public.neap_raise('FORBIDDEN', 'Your account cannot submit applications.', 'application');
    end if;

    select * into v_app from public.applications a where a.id = p_application_id for update;
    if not found or v_app.user_id is distinct from v_actor then
        perform public.neap_raise('NOT_FOUND', 'Application not found.', 'application', null, 'p_application_id');
    end if;

    if v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is archived and cannot be submitted.',
            'application', v_app.status::text, null, null
        );
    end if;

    if v_app.status <> 'draft' then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is now ' || v_app.status::text || '.',
            'application', v_app.status::text, null, null
        );
    end if;

    if not coalesce(v_app.declaration_accepted, false) or v_app.declaration_signed_at is null then
        perform public.neap_raise(
            'PREREQUISITE',
            'Accept and sign the applicant declaration before submitting.',
            'application', 'draft', 'declaration_accepted', 'DECLARATION_MISSING'
        );
    end if;

    if not exists (select 1 from public.applicant_profiles ap where ap.user_id = v_actor)
       or not exists (select 1 from public.educational_backgrounds eb where eb.user_id = v_actor) then
        perform public.neap_raise(
            'PREREQUISITE',
            'Complete your personal and educational information before submitting.',
            'application', 'draft', null, 'PROFILE_INCOMPLETE'
        );
    end if;

    -- Resolve the period and check the submission window.
    v_period_id := v_app.period_id;
    if v_period_id is null then
        v_period_id := public.neap_default_period_id();
    end if;

    if not public.neap_period_accepting(v_period_id, false) then
        perform public.neap_raise(
            'PREREQUISITE', 'The application period is closed.',
            'application', 'draft', 'period_id', 'PERIOD_CLOSED'
        );
    end if;

    -- One active application per user per period.
    select a.id into v_existing
    from public.applications a
    where a.user_id = v_actor
      and a.id <> v_app.id
      and a.status in ('draft', 'submitted', 'under_review', 'incomplete')
      and not a.is_archived
      and a.period_id is not distinct from v_period_id
    order by a.id
    limit 1;
    if v_existing is not null then
        perform public.neap_raise(
            'CONFLICT', 'You already have an active application for this period.',
            'application', 'draft', 'period_id', null,
            jsonb_build_object('application_id', v_existing)
        );
    end if;

    -- Applicant snapshot: profile blocks + requirement set + criteria version.
    v_snapshot := jsonb_build_object(
        'applicant', (select to_jsonb(ap) from public.applicant_profiles ap where ap.user_id = v_actor),
        'education', (select to_jsonb(eb) from public.educational_backgrounds eb where eb.user_id = v_actor),
        'family',    (select to_jsonb(fb) from public.family_backgrounds fb where fb.user_id = v_actor),
        'guardian',  (select to_jsonb(pg) from public.parents_guardians pg where pg.user_id = v_actor),
        'requirement_set', coalesce((
            select jsonb_agg(
                jsonb_build_object(
                    'key', r.requirement_key,
                    'mode', r.submission_mode::text,
                    'required', r.is_required,
                    'sort_order', r.sort_order
                ) order by r.sort_order, r.id
            )
            from public.program_period_requirements r
            where r.period_id = v_period_id
              and r.is_active
        ), '[]'::jsonb),
        'criteria', coalesce((
            select jsonb_agg(
                jsonb_build_object('code', c.code, 'type', c.criterion_type) order by c.sort_order, c.id
            )
            from public.eligibility_criteria c
            where c.period_id = v_period_id
              and c.is_active
        ), '[]'::jsonb),
        'captured_at', now()
    );

    perform set_config('neap.rpc_capability', 'owner', true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    begin
        update public.applications
           set status = 'submitted',
               submitted_at = now(),
               period_id = v_period_id,
               applicant_snapshot = v_snapshot,
               status_changed_at = now()
         where id = v_app.id
        returning * into v_app;
    exception when unique_violation then
        perform public.neap_raise(
            'CONFLICT', 'You already have an active application for this period.',
            'application', 'draft', 'period_id', null
        );
    end;

    select h.id into v_history_id
    from public.application_status_history h
    where h.application_id = v_app.id
    order by h.id desc
    limit 1;

    perform public.neap_notify_capability(
        'application.review',
        'application.submitted',
        'New application submitted',
        'Application ' || coalesce(v_app.reference_no, v_app.id::text) || ' was submitted and is waiting for review.',
        '/staff/applications/' || v_app.id,
        'application', v_app.id,
        jsonb_build_object('application_id', v_app.id, 'history_id', v_history_id),
        'application:' || v_app.id || ':submitted:' || coalesce(v_history_id::text, '0')
    );

    perform public.log_activity(
        'application.submitted', 'application',
        'Application ' || coalesce(v_app.reference_no, v_app.id::text) || ' submitted.',
        'application', v_app.id,
        jsonb_build_object('application_id', v_app.id, 'history_id', v_history_id, 'period_id', v_period_id)
    );

    return v_app;
end;
$$;

-- accept_application
create or replace function public.accept_application(
    p_application_id bigint,
    p_assign_to      uuid default null
) returns public.applications
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor      uuid := auth.uid();
    v_app        public.applications;
    v_assignee   uuid;
    v_profile    public.profiles;
    v_history_id bigint;
    v_cap        text;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to accept an application.', 'application');
    end if;

    if not public.has_capability('application.review') then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot accept applications.',
            'application', null, null, null
        );
    end if;

    select * into v_app from public.applications a where a.id = p_application_id for update;
    if not found then
        perform public.neap_raise('NOT_FOUND', 'Application not found.', 'application', null, 'p_application_id');
    end if;

    if v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is archived.',
            'application', v_app.status::text, null, null
        );
    end if;

    if v_app.status <> 'submitted' then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is now ' || v_app.status::text || '.',
            'application', v_app.status::text, null, null
        );
    end if;

    v_assignee := coalesce(p_assign_to, v_actor);

    if v_assignee <> v_actor and not public.has_capability('application.assign') then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot assign applications to other staff.',
            'application', v_app.status::text, 'p_assign_to', null
        );
    end if;

    if v_app.assigned_to is not null
       and v_app.assigned_to <> v_assignee
       and not public.has_capability('application.assign') then
        perform public.neap_raise(
            'CONFLICT', 'This application is already assigned to another staff member.',
            'application', v_app.status::text, 'p_assign_to', null,
            jsonb_build_object('assigned_to', v_app.assigned_to)
        );
    end if;

    if v_assignee <> v_actor then
        select * into v_profile from public.profiles p where p.id = v_assignee;
        if not found or not public.profile_has_capability(v_assignee, 'application.review') then
            perform public.neap_raise(
                'VALIDATION', 'The selected assignee cannot review applications.',
                'application', v_app.status::text, 'p_assign_to', null
            );
        end if;
    end if;

    v_cap := case when v_assignee <> v_actor then 'application.assign' else 'application.review' end;
    perform set_config('neap.rpc_capability', v_cap, true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    update public.applications
       set status = 'under_review',
           assigned_to = v_assignee,
           assigned_at = now(),
           status_changed_at = now()
     where id = v_app.id
    returning * into v_app;

    select h.id into v_history_id
    from public.application_status_history h
    where h.application_id = v_app.id
    order by h.id desc
    limit 1;

    perform public.neap_notify(
        v_app.user_id,
        'application.accepted',
        'Application under review',
        'Your application ' || coalesce(v_app.reference_no, v_app.id::text) || ' has been accepted for review.',
        '/student/tracking',
        'application', v_app.id,
        jsonb_build_object('application_id', v_app.id, 'history_id', v_history_id),
        'application:' || v_app.id || ':accepted:' || coalesce(v_history_id::text, '0')
    );

    if v_assignee <> v_actor then
        perform public.neap_notify(
            v_assignee,
            'application.assigned',
            'Application assigned to you',
            'Application ' || coalesce(v_app.reference_no, v_app.id::text) || ' was assigned to you for review.',
            '/staff/applications/' || v_app.id,
            'application', v_app.id,
            jsonb_build_object('application_id', v_app.id, 'history_id', v_history_id, 'assigned_by', v_actor),
            'application:' || v_app.id || ':assigned:' || coalesce(v_history_id::text, '0')
        );
    end if;

    perform public.log_activity(
        'application.accepted', 'application',
        'Application ' || coalesce(v_app.reference_no, v_app.id::text) || ' accepted for review.',
        'application', v_app.id,
        jsonb_build_object('application_id', v_app.id, 'history_id', v_history_id, 'assigned_to', v_assignee)
    );

    return v_app;
end;
$$;

-- return_application_for_correction
create or replace function public.return_application_for_correction(
    p_application_id              bigint,
    p_remarks                     text,
    p_requested_document_types    text[] default null
) returns public.applications
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor      uuid := auth.uid();
    v_app        public.applications;
    v_remarks    text := nullif(btrim(coalesce(p_remarks, '')), '');
    v_type       text;
    v_history_id bigint;
    v_created    integer := 0;
    v_requested  jsonb;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to return an application.', 'application');
    end if;

    if not public.has_capability('application.review') then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot return applications for correction.',
            'application', null, null, null
        );
    end if;

    select * into v_app from public.applications a where a.id = p_application_id for update;
    if not found then
        perform public.neap_raise('NOT_FOUND', 'Application not found.', 'application', null, 'p_application_id');
    end if;

    if v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is archived.',
            'application', v_app.status::text, null, null
        );
    end if;

    if v_app.status not in ('submitted', 'under_review') then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is now ' || v_app.status::text || '.',
            'application', v_app.status::text, null, null
        );
    end if;

    if v_remarks is null then
        perform public.neap_raise(
            'REMARKS_REQUIRED',
            'A reason is required when returning an application for correction.',
            'application', v_app.status::text, 'p_remarks', null
        );
    end if;

    -- Validate the requested document types (active requirement keys for the
    -- application period, or document_type enum labels when no period is set).
    if p_requested_document_types is not null then
        foreach v_type in array p_requested_document_types loop
            v_type := btrim(coalesce(v_type, ''));
            if v_type = '' then
                perform public.neap_raise(
                    'VALIDATION', 'Document types cannot be blank.',
                    'application', v_app.status::text, 'p_requested_document_types', null
                );
            end if;
            if v_app.period_id is not null then
                if not exists (
                    select 1
                    from public.program_period_requirements r
                    where r.period_id = v_app.period_id
                      and r.requirement_key = v_type
                      and r.is_active
                ) then
                    perform public.neap_raise(
                        'VALIDATION', 'Unknown document requirement: ' || v_type,
                        'application', v_app.status::text, 'p_requested_document_types', null
                    );
                end if;
            else
                if not exists (
                    select 1
                    from pg_catalog.pg_enum e
                    join pg_catalog.pg_type t on t.oid = e.enumtypid
                    join pg_catalog.pg_namespace n on n.oid = t.typnamespace
                    where n.nspname = 'public'
                      and t.typname = 'document_type'
                      and e.enumlabel = v_type
                ) and not exists (
                    select 1
                    from public.program_period_requirements r
                    where r.requirement_key = v_type
                      and r.is_active
                ) then
                    perform public.neap_raise(
                        'VALIDATION', 'Unknown document type: ' || v_type,
                        'application', v_app.status::text, 'p_requested_document_types', null
                    );
                end if;
            end if;
        end loop;
    end if;

    perform set_config('neap.rpc_capability', 'application.review', true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    update public.applications
       set status = 'incomplete',
           remarks = v_remarks,
           status_changed_at = now()
     where id = v_app.id
    returning * into v_app;

    select h.id into v_history_id
    from public.application_status_history h
    where h.application_id = v_app.id
    order by h.id desc
    limit 1;

    -- Open one document request per requested type that has none open yet.
    if p_requested_document_types is not null then
        for v_type in
            select distinct x.type_key
            from unnest(p_requested_document_types) as x(type_key)
            where nullif(btrim(coalesce(x.type_key, '')), '') is not null
        loop
            if not exists (
                select 1
                from public.document_requests dr
                where dr.application_id = v_app.id
                  and dr.document_type = btrim(v_type)
                  and dr.status = 'requested'
            ) then
                insert into public.document_requests (
                    application_id, document_type, message, status, requested_by
                ) values (
                    v_app.id, btrim(v_type), v_remarks, 'requested', v_actor
                );
                v_created := v_created + 1;
            end if;
        end loop;
    end if;

    v_requested := coalesce(to_jsonb(p_requested_document_types), '[]'::jsonb);

    perform public.neap_notify(
        v_app.user_id,
        'application.returned_for_correction',
        'Action needed on your application',
        'Your application ' || coalesce(v_app.reference_no, v_app.id::text) || ' was returned for correction.',
        '/student/requirements',
        'application', v_app.id,
        jsonb_build_object(
            'application_id', v_app.id,
            'history_id', v_history_id,
            'requested_document_types', v_requested
        ),
        'application:' || v_app.id || ':returned:' || coalesce(v_history_id::text, '0')
    );

    perform public.log_activity(
        'application.returned_for_correction', 'application',
        'Application ' || coalesce(v_app.reference_no, v_app.id::text) || ' returned for correction.',
        'application', v_app.id,
        jsonb_build_object(
            'application_id', v_app.id,
            'history_id', v_history_id,
            'requested_document_types', v_requested,
            'document_requests_created', v_created
        )
    );

    return v_app;
end;
$$;

-- resubmit_application
create or replace function public.resubmit_application(p_application_id bigint)
returns public.applications
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor      uuid := auth.uid();
    v_profile    public.profiles;
    v_app        public.applications;
    v_history_id bigint;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to resubmit an application.', 'application');
    end if;

    select * into v_profile from public.profiles p where p.id = v_actor;
    if not found then
        perform public.neap_raise('FORBIDDEN', 'Your account cannot resubmit applications.', 'application');
    end if;
    if not v_profile.is_active or v_profile.is_archived then
        perform public.neap_raise('FORBIDDEN', 'Your account cannot resubmit applications.', 'application');
    end if;

    select * into v_app from public.applications a where a.id = p_application_id for update;
    if not found or v_app.user_id is distinct from v_actor then
        perform public.neap_raise('NOT_FOUND', 'Application not found.', 'application', null, 'p_application_id');
    end if;

    if v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is archived.',
            'application', v_app.status::text, null, null
        );
    end if;

    if v_app.status <> 'incomplete' then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is now ' || v_app.status::text || '.',
            'application', v_app.status::text, null, null
        );
    end if;

    if not public.neap_period_accepting(v_app.period_id, true) then
        perform public.neap_raise(
            'PREREQUISITE',
            'The application period is closed and corrections are no longer accepted.',
            'application', 'incomplete', 'period_id', 'PERIOD_CLOSED'
        );
    end if;

    perform set_config('neap.rpc_capability', 'owner', true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    -- The trigger copies OLD.remarks (the correction instructions) into the
    -- history row before the cache is cleared.
    update public.applications
       set status = 'submitted',
           resubmitted_at = now(),
           remarks = null,
           status_changed_at = now()
     where id = v_app.id
    returning * into v_app;

    select h.id into v_history_id
    from public.application_status_history h
    where h.application_id = v_app.id
    order by h.id desc
    limit 1;

    perform public.neap_notify_capability(
        'application.review',
        'application.resubmitted',
        'Application resubmitted',
        'Application ' || coalesce(v_app.reference_no, v_app.id::text) || ' was resubmitted after correction.',
        '/staff/applications/' || v_app.id,
        'application', v_app.id,
        jsonb_build_object('application_id', v_app.id, 'history_id', v_history_id),
        'application:' || v_app.id || ':resubmitted:' || coalesce(v_history_id::text, '0')
    );

    perform public.log_activity(
        'application.resubmitted', 'application',
        'Application ' || coalesce(v_app.reference_no, v_app.id::text) || ' resubmitted.',
        'application', v_app.id,
        jsonb_build_object('application_id', v_app.id, 'history_id', v_history_id)
    );

    return v_app;
end;
$$;

-- save_application_evaluation
create or replace function public.save_application_evaluation(
    p_application_id bigint,
    p_eligibility    text,
    p_recommendation text,
    p_findings       text default null,
    p_criteria       jsonb default '{}'::jsonb
) returns public.application_evaluations
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor      uuid := auth.uid();
    v_app        public.applications;
    v_period     public.program_periods;
    v_findings   text := nullif(btrim(coalesce(p_findings, '')), '');
    v_criteria   jsonb := coalesce(p_criteria, '{}'::jsonb);
    v_missing    text[];
    v_unknown    text;
    v_eval       public.application_evaluations;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to evaluate an application.', 'application');
    end if;

    if not public.has_capability('application.review') then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot evaluate applications.',
            'application', null, null, null
        );
    end if;

    if p_eligibility is null or p_eligibility not in ('eligible', 'ineligible') then
        perform public.neap_raise(
            'VALIDATION', 'Eligibility must be eligible or ineligible.',
            'application', null, 'p_eligibility', null
        );
    end if;

    if p_recommendation is null
       or p_recommendation not in ('recommend_approval', 'recommend_disapproval') then
        perform public.neap_raise(
            'VALIDATION', 'Recommendation must be recommend_approval or recommend_disapproval.',
            'application', null, 'p_recommendation', null
        );
    end if;

    if jsonb_typeof(v_criteria) <> 'object' then
        perform public.neap_raise(
            'VALIDATION', 'Criteria must be a JSON object.',
            'application', null, 'p_criteria', null
        );
    end if;

    select * into v_app from public.applications a where a.id = p_application_id for update;
    if not found then
        perform public.neap_raise('NOT_FOUND', 'Application not found.', 'application', null, 'p_application_id');
    end if;

    if v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is archived.',
            'application', v_app.status::text, null, null
        );
    end if;

    if v_app.status <> 'under_review' then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is now ' || v_app.status::text || '.',
            'application', v_app.status::text, null, null
        );
    end if;

    if (p_eligibility = 'ineligible' or p_recommendation = 'recommend_disapproval')
       and v_findings is null then
        perform public.neap_raise(
            'REMARKS_REQUIRED',
            'Findings are required when an application is marked ineligible or disapproval is recommended.',
            'application', 'under_review', 'p_findings', null
        );
    end if;

    if v_app.period_id is not null then
        select * into v_period from public.program_periods p where p.id = v_app.period_id;
    end if;

    -- Document rule (period config; off by default).
    if found
       and public.neap_config_flag(v_period.config, 'require_documents_verified_before_evaluation') then
        v_missing := public.neap_missing_required_documents(v_app.id);
        if coalesce(array_length(v_missing, 1), 0) > 0 then
            perform public.neap_raise(
                'PREREQUISITE', 'All required documents must be verified before evaluation.',
                'application', 'under_review', null, 'DOCUMENTS_NOT_VERIFIED',
                jsonb_build_object('documents', to_jsonb(v_missing))
            );
        end if;
    end if;

    -- Criteria keys must exist in eligibility_criteria when criteria are
    -- configured for the period (an empty set means free-form criteria).
    if v_app.period_id is not null
       and exists (
           select 1 from public.eligibility_criteria c
           where c.period_id = v_app.period_id and c.is_active
       ) then
        select string_agg(x.key, ', ' order by x.key)
          into v_unknown
          from jsonb_object_keys(v_criteria) as x(key)
         where not exists (
             select 1 from public.eligibility_criteria c
             where c.period_id = v_app.period_id
               and c.is_active
               and c.code = x.key
         );
        if v_unknown is not null then
            perform public.neap_raise(
                'VALIDATION', 'Unknown evaluation criteria: ' || v_unknown,
                'application', 'under_review', 'p_criteria', null
            );
        end if;
    end if;

    insert into public.application_evaluations (
        application_id, evaluator_id, eligibility, recommendation, findings, criteria
    ) values (
        v_app.id, v_actor, p_eligibility::public.eligibility_status,
        p_recommendation, v_findings, v_criteria
    )
    returning * into v_eval;

    perform set_config('neap.rpc_capability', 'application.review', true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    update public.applications
       set eligibility = p_eligibility::public.eligibility_status,
           evaluation_remarks = v_findings,
           recommended_for_approval = (p_recommendation = 'recommend_approval'),
           evaluated_by = v_actor,
           evaluated_at = now()
     where id = v_app.id;

    if p_recommendation = 'recommend_approval' then
        perform public.neap_notify_capability(
            'application.decide',
            'application.ready_for_decision',
            'Application ready for decision',
            'Application ' || coalesce(v_app.reference_no, v_app.id::text) || ' was evaluated and is ready for a decision.',
            '/staff/applications/' || v_app.id,
            'application', v_app.id,
            jsonb_build_object('application_id', v_app.id, 'evaluation_id', v_eval.id),
            'application:' || v_app.id || ':eval:' || v_eval.id
        );
    end if;

    perform public.log_activity(
        'application.evaluated', 'application',
        'Evaluation saved for application ' || coalesce(v_app.reference_no, v_app.id::text) || ' (' || p_eligibility || ').',
        'application', v_app.id,
        jsonb_build_object(
            'application_id', v_app.id,
            'evaluation_id', v_eval.id,
            'eligibility', p_eligibility,
            'recommendation', p_recommendation
        )
    );

    return v_eval;
end;
$$;

-- endorse_application
create or replace function public.endorse_application(
    p_application_id bigint,
    p_evaluation_id  bigint,
    p_remarks        text default null
) returns public.application_endorsements
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor       uuid := auth.uid();
    v_app         public.applications;
    v_period      public.program_periods;
    v_config      jsonb := '{}'::jsonb;
    v_eval        public.application_evaluations;
    v_remarks     text := nullif(btrim(coalesce(p_remarks, '')), '');
    v_missing     text[];
    v_endorsement public.application_endorsements;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to endorse an application.', 'application');
    end if;

    if not public.has_capability('application.endorse') then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot endorse applications.',
            'application', null, null, null
        );
    end if;

    select * into v_app from public.applications a where a.id = p_application_id for update;
    if not found then
        perform public.neap_raise('NOT_FOUND', 'Application not found.', 'application', null, 'p_application_id');
    end if;

    if v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is archived.',
            'application', v_app.status::text, null, null
        );
    end if;

    if v_app.status <> 'under_review' then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is now ' || v_app.status::text || '.',
            'application', v_app.status::text, null, null
        );
    end if;

    select * into v_eval from public.application_evaluations e where e.id = p_evaluation_id;
    if not found
       or v_eval.application_id <> v_app.id
       or v_eval.recommendation <> 'recommend_approval' then
        perform public.neap_raise(
            'PREREQUISITE', 'A recommendation for approval is required before endorsement.',
            'application', 'under_review', 'p_evaluation_id', 'EVALUATION_MISSING'
        );
    end if;

    if v_app.period_id is not null then
        select * into v_period from public.program_periods p where p.id = v_app.period_id;
        if found then
            v_config := coalesce(v_period.config, '{}'::jsonb);
        end if;
    end if;

    if public.neap_config_flag(v_config, 'require_documents_verified_before_evaluation') then
        v_missing := public.neap_missing_required_documents(v_app.id);
        if coalesce(array_length(v_missing, 1), 0) > 0 then
            perform public.neap_raise(
                'PREREQUISITE', 'All required documents must be verified before endorsement.',
                'application', 'under_review', null, 'DOCUMENTS_NOT_VERIFIED',
                jsonb_build_object('documents', to_jsonb(v_missing))
            );
        end if;
    end if;

    if public.neap_sod_enabled(v_config, 'sod.endorser_not_evaluator')
       and v_eval.evaluator_id = v_actor then
        perform public.neap_raise(
            'FORBIDDEN', 'The evaluator cannot endorse the same application.',
            'application', 'under_review', null, null,
            jsonb_build_object('rule', 'SOD')
        );
    end if;

    insert into public.application_endorsements (
        application_id, evaluation_id, endorsed_by, remarks
    ) values (
        v_app.id, v_eval.id, v_actor, v_remarks
    )
    returning * into v_endorsement;

    perform set_config('neap.rpc_capability', 'application.endorse', true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    update public.applications
       set forwarded_to_head = true,
           forwarded_at = now()
     where id = v_app.id;

    perform public.neap_notify_capability(
        'application.decide',
        'application.ready_for_decision',
        'Application ready for decision',
        'Application ' || coalesce(v_app.reference_no, v_app.id::text) || ' was endorsed and is ready for a decision.',
        '/staff/applications/' || v_app.id,
        'application', v_app.id,
        jsonb_build_object(
            'application_id', v_app.id,
            'evaluation_id', v_eval.id,
            'endorsement_id', v_endorsement.id
        ),
        'application:' || v_app.id || ':endorsement:' || v_endorsement.id
    );

    perform public.log_activity(
        'application.endorsed', 'application',
        'Application ' || coalesce(v_app.reference_no, v_app.id::text) || ' endorsed for decision.',
        'application', v_app.id,
        jsonb_build_object(
            'application_id', v_app.id,
            'evaluation_id', v_eval.id,
            'endorsement_id', v_endorsement.id
        )
    );

    return v_endorsement;
end;
$$;

-- record_application_decision
create or replace function public.record_application_decision(
    p_application_id bigint,
    p_decision       text,
    p_remarks        text default null,
    p_waitlist_rank  integer default null,
    p_evaluation_id  bigint default null
) returns public.application_decisions
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor              uuid := auth.uid();
    v_app                public.applications;
    v_period             public.program_periods;
    v_config             jsonb := '{}'::jsonb;
    v_remarks            text := nullif(btrim(coalesce(p_remarks, '')), '');
    v_eval               public.application_evaluations;
    v_eval_found         boolean := false;
    v_eval_id            bigint;
    v_endorsement        public.application_endorsements;
    v_endorsement_found  boolean := false;
    v_missing            text[];
    v_rank_owner         bigint;
    v_next_rank          integer;
    v_decision           public.application_decisions;
    v_history_id         bigint;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to record a decision.', 'application');
    end if;

    if not public.has_capability('application.decide') then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot record application decisions.',
            'application', null, null, null
        );
    end if;

    if p_decision is null or p_decision not in ('approved', 'rejected', 'waitlisted') then
        perform public.neap_raise(
            'VALIDATION', 'Decision must be approved, rejected or waitlisted.',
            'application', null, 'p_decision', null
        );
    end if;

    select * into v_app from public.applications a where a.id = p_application_id for update;
    if not found then
        perform public.neap_raise('NOT_FOUND', 'Application not found.', 'application', null, 'p_application_id');
    end if;

    if v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is archived.',
            'application', v_app.status::text, null, null
        );
    end if;

    if v_app.status <> 'under_review' then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is now ' || v_app.status::text || '.',
            'application', v_app.status::text, null, null
        );
    end if;

    if v_app.period_id is not null then
        select * into v_period from public.program_periods p where p.id = v_app.period_id;
        if found then
            v_config := coalesce(v_period.config, '{}'::jsonb);
        end if;
    end if;

    -- Remarks rules.
    if p_decision = 'rejected' and v_remarks is null then
        perform public.neap_raise(
            'REMARKS_REQUIRED', 'A reason is required when rejecting an application.',
            'application', 'under_review', 'p_remarks', null
        );
    end if;
    if p_decision in ('approved', 'waitlisted')
       and public.neap_config_flag(v_config, 'decision_remarks_required')
       and v_remarks is null then
        perform public.neap_raise(
            'REMARKS_REQUIRED', 'Remarks are required for this decision.',
            'application', 'under_review', 'p_remarks', null
        );
    end if;

    -- Evaluation the decision relies on (explicit or latest).
    if p_evaluation_id is not null then
        select * into v_eval from public.application_evaluations e where e.id = p_evaluation_id;
        if not found or v_eval.application_id <> v_app.id then
            perform public.neap_raise(
                'VALIDATION', 'The selected evaluation does not belong to this application.',
                'application', 'under_review', 'p_evaluation_id', null
            );
        end if;
        v_eval_found := true;
        v_eval_id := v_eval.id;
    else
        select * into v_eval
        from public.application_evaluations e
        where e.application_id = v_app.id
        order by e.created_at desc, e.id desc
        limit 1;
        v_eval_found := found;
        if v_eval_found then
            v_eval_id := v_eval.id;
        end if;
    end if;

    select * into v_endorsement
    from public.application_endorsements en
    where en.application_id = v_app.id
    order by en.created_at desc, en.id desc
    limit 1;
    v_endorsement_found := found;

    -- Approval eligibility.
    if p_decision = 'approved' then
        if v_app.eligibility = 'ineligible' then
            perform public.neap_raise(
                'PREREQUISITE', 'An ineligible application cannot be approved.',
                'application', 'under_review', null, 'NOT_ELIGIBLE'
            );
        end if;
        if v_eval_found and v_eval.eligibility <> 'eligible' then
            perform public.neap_raise(
                'PREREQUISITE', 'The latest evaluation is not eligible; the application cannot be approved.',
                'application', 'under_review', null, 'NOT_ELIGIBLE'
            );
        end if;
    end if;

    -- Configurable gates (all default off).
    if public.neap_config_flag(v_config, 'require_evaluation_before_decision')
       and not v_eval_found then
        perform public.neap_raise(
            'PREREQUISITE', 'An evaluation is required before a decision is made.',
            'application', 'under_review', 'p_evaluation_id', 'EVALUATION_MISSING'
        );
    end if;

    if public.neap_config_flag(v_config, 'require_endorsement_before_decision')
       and not v_endorsement_found then
        perform public.neap_raise(
            'PREREQUISITE', 'An endorsement is required before a decision is made.',
            'application', 'under_review', null, 'ENDORSEMENT_MISSING'
        );
    end if;

    if public.neap_config_flag(v_config, 'require_documents_verified_before_decision') then
        v_missing := public.neap_missing_required_documents(v_app.id);
        if coalesce(array_length(v_missing, 1), 0) > 0 then
            perform public.neap_raise(
                'PREREQUISITE', 'All required documents must be verified before a decision is made.',
                'application', 'under_review', null, 'DOCUMENTS_NOT_VERIFIED',
                jsonb_build_object('documents', to_jsonb(v_missing))
            );
        end if;
    end if;

    -- Separation of duties (§5.4).
    if public.neap_sod_enabled(v_config, 'sod.decider_not_evaluator')
       and v_eval_found
       and v_eval.evaluator_id = v_actor then
        perform public.neap_raise(
            'FORBIDDEN', 'The evaluator cannot record the final decision on the same application.',
            'application', 'under_review', null, null,
            jsonb_build_object('rule', 'SOD')
        );
    end if;

    if public.neap_sod_enabled(v_config, 'sod.decider_not_endorser')
       and v_endorsement_found
       and v_endorsement.endorsed_by = v_actor then
        perform public.neap_raise(
            'FORBIDDEN', 'The endorser cannot record the final decision on the same application.',
            'application', 'under_review', null, null,
            jsonb_build_object('rule', 'SOD')
        );
    end if;

    -- Waitlist rank.
    if p_decision = 'waitlisted' then
        if p_waitlist_rank is null or p_waitlist_rank <= 0 then
            perform public.neap_raise(
                'VALIDATION', 'A positive waitlist rank is required.',
                'application', 'under_review', 'p_waitlist_rank', null
            );
        end if;

        select w.application_id into v_rank_owner
        from public.application_waitlist w
        where w.status = 'waiting'
          and w.rank = p_waitlist_rank
          and w.period_id is not distinct from v_app.period_id
        order by w.id
        limit 1;
        if v_rank_owner is not null then
            select coalesce(max(w.rank), 0) + 1 into v_next_rank
            from public.application_waitlist w
            where w.status = 'waiting'
              and w.period_id is not distinct from v_app.period_id;
            perform public.neap_raise(
                'CONFLICT',
                'Waitlist rank ' || p_waitlist_rank || ' is already taken; the next free rank is ' || v_next_rank || '.',
                'application', 'under_review', 'p_waitlist_rank', null,
                jsonb_build_object('next_rank', v_next_rank)
            );
        end if;
    end if;

    perform set_config('neap.rpc_capability', 'application.decide', true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    insert into public.application_decisions (
        application_id, decided_by, decision, remarks, waitlist_rank, evaluation_id
    ) values (
        v_app.id, v_actor, p_decision, v_remarks,
        case when p_decision = 'waitlisted' then p_waitlist_rank else null end,
        v_eval_id
    )
    returning * into v_decision;

    -- Status text -> enum happens at runtime (the `waitlisted` label is added
    -- by M2 and used only inside PL/pgSQL bodies — §3.3).
    update public.applications
       set status = p_decision::public.application_status,
           remarks = v_remarks,
           reviewed_by = v_actor,
           reviewed_at = now(),
           waitlist_rank = case when p_decision = 'waitlisted' then p_waitlist_rank else null end,
           status_changed_at = now()
     where id = v_app.id
    returning * into v_app;

    select h.id into v_history_id
    from public.application_status_history h
    where h.application_id = v_app.id
    order by h.id desc
    limit 1;

    if p_decision = 'waitlisted' then
        begin
            insert into public.application_waitlist (
                application_id, period_id, rank, status, listed_decision_id, listed_at
            ) values (
                v_app.id, v_app.period_id, p_waitlist_rank, 'waiting', v_decision.id, now()
            );
        exception when unique_violation then
            select coalesce(max(w.rank), 0) + 1 into v_next_rank
            from public.application_waitlist w
            where w.status = 'waiting'
              and w.period_id is not distinct from v_app.period_id;
            perform public.neap_raise(
                'CONFLICT',
                'Waitlist rank ' || p_waitlist_rank || ' is already taken; the next free rank is ' || v_next_rank || '.',
                'application', 'under_review', 'p_waitlist_rank', null,
                jsonb_build_object('next_rank', v_next_rank)
            );
        end;
    end if;

    perform public.neap_notify(
        v_app.user_id,
        'application.decision.' || p_decision,
        case p_decision
            when 'approved' then 'Application approved'
            when 'rejected' then 'Application disapproved'
            else 'You are on the waitlist'
        end,
        case p_decision
            when 'approved' then 'Your application ' || coalesce(v_app.reference_no, v_app.id::text) || ' has been approved.'
            when 'rejected' then 'Your application ' || coalesce(v_app.reference_no, v_app.id::text) || ' was disapproved.'
            else 'Your application ' || coalesce(v_app.reference_no, v_app.id::text) || ' is on the waitlist (rank ' || p_waitlist_rank || ').'
        end,
        '/student/tracking',
        'application', v_app.id,
        jsonb_build_object(
            'application_id', v_app.id,
            'decision_id', v_decision.id,
            'decision', p_decision,
            'waitlist_rank', case when p_decision = 'waitlisted' then p_waitlist_rank else null end,
            'history_id', v_history_id
        ),
        'application:' || v_app.id || ':decision:' || v_decision.id
    );

    perform public.log_activity(
        'application.decided', 'application',
        'Application ' || coalesce(v_app.reference_no, v_app.id::text) || ' decision recorded: ' || p_decision || '.',
        'application', v_app.id,
        jsonb_build_object(
            'application_id', v_app.id,
            'decision_id', v_decision.id,
            'decision', p_decision,
            'waitlist_rank', case when p_decision = 'waitlisted' then p_waitlist_rank else null end,
            'history_id', v_history_id
        )
    );

    return v_decision;
end;
$$;

-- promote_waitlisted_application
create or replace function public.promote_waitlisted_application(
    p_application_id bigint,
    p_remarks        text default null
) returns public.application_decisions
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor       uuid := auth.uid();
    v_app         public.applications;
    v_wait        public.application_waitlist;
    v_period      public.program_periods;
    v_config      jsonb := '{}'::jsonb;
    v_remarks     text := nullif(btrim(coalesce(p_remarks, '')), '');
    v_eval        public.application_evaluations;
    v_eval_found  boolean := false;
    v_eval_id     bigint;
    v_endorsement public.application_endorsements;
    v_endorsement_found boolean := false;
    v_missing     text[];
    v_decision    public.application_decisions;
    v_history_id  bigint;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to promote a waitlisted application.', 'application');
    end if;

    if not public.has_capability('application.decide') then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot record application decisions.',
            'application', null, null, null
        );
    end if;

    select * into v_app from public.applications a where a.id = p_application_id for update;
    if not found then
        perform public.neap_raise('NOT_FOUND', 'Application not found.', 'application', null, 'p_application_id');
    end if;

    if v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is archived.',
            'application', v_app.status::text, null, null
        );
    end if;

    if v_app.status <> 'waitlisted' then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is now ' || v_app.status::text || '.',
            'application', v_app.status::text, null, null
        );
    end if;

    select * into v_wait
    from public.application_waitlist w
    where w.application_id = v_app.id
      and w.status = 'waiting'
    for update;
    if not found then
        perform public.neap_raise(
            'INVALID_STATE', 'This application has no active waitlist entry.',
            'application', 'waitlisted', null, null
        );
    end if;

    if v_app.period_id is not null then
        select * into v_period from public.program_periods p where p.id = v_app.period_id;
        if found then
            v_config := coalesce(v_period.config, '{}'::jsonb);
        end if;
    end if;

    if public.neap_config_flag(v_config, 'decision_remarks_required')
       and v_remarks is null then
        perform public.neap_raise(
            'REMARKS_REQUIRED', 'Remarks are required for this decision.',
            'application', 'waitlisted', 'p_remarks', null
        );
    end if;

    if public.neap_config_flag(v_config, 'require_documents_verified_before_decision') then
        v_missing := public.neap_missing_required_documents(v_app.id);
        if coalesce(array_length(v_missing, 1), 0) > 0 then
            perform public.neap_raise(
                'PREREQUISITE', 'All required documents must be verified before a decision is made.',
                'application', 'waitlisted', null, 'DOCUMENTS_NOT_VERIFIED',
                jsonb_build_object('documents', to_jsonb(v_missing))
            );
        end if;
    end if;

    select * into v_eval
    from public.application_evaluations e
    where e.application_id = v_app.id
    order by e.created_at desc, e.id desc
    limit 1;
    v_eval_found := found;
    if v_eval_found then
        v_eval_id := v_eval.id;
    end if;

    select * into v_endorsement
    from public.application_endorsements en
    where en.application_id = v_app.id
    order by en.created_at desc, en.id desc
    limit 1;
    v_endorsement_found := found;

    -- Promotion is an approval: the same eligibility rule applies.
    if v_app.eligibility = 'ineligible' then
        perform public.neap_raise(
            'PREREQUISITE', 'An ineligible application cannot be approved.',
            'application', 'waitlisted', null, 'NOT_ELIGIBLE'
        );
    end if;
    if v_eval_found and v_eval.eligibility <> 'eligible' then
        perform public.neap_raise(
            'PREREQUISITE', 'The latest evaluation is not eligible; the application cannot be approved.',
            'application', 'waitlisted', null, 'NOT_ELIGIBLE'
        );
    end if;

    if public.neap_sod_enabled(v_config, 'sod.decider_not_evaluator')
       and v_eval_found
       and v_eval.evaluator_id = v_actor then
        perform public.neap_raise(
            'FORBIDDEN', 'The evaluator cannot record the final decision on the same application.',
            'application', 'waitlisted', null, null,
            jsonb_build_object('rule', 'SOD')
        );
    end if;

    if public.neap_sod_enabled(v_config, 'sod.decider_not_endorser')
       and v_endorsement_found
       and v_endorsement.endorsed_by = v_actor then
        perform public.neap_raise(
            'FORBIDDEN', 'The endorser cannot record the final decision on the same application.',
            'application', 'waitlisted', null, null,
            jsonb_build_object('rule', 'SOD')
        );
    end if;

    perform set_config('neap.rpc_capability', 'application.decide', true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    insert into public.application_decisions (
        application_id, decided_by, decision, remarks, waitlist_rank, evaluation_id
    ) values (
        v_app.id, v_actor, 'approved', v_remarks, null, v_eval_id
    )
    returning * into v_decision;

    update public.applications
       set status = 'approved',
           remarks = v_remarks,
           reviewed_by = v_actor,
           reviewed_at = now(),
           waitlist_rank = null,
           status_changed_at = now()
     where id = v_app.id
    returning * into v_app;

    update public.application_waitlist
       set status = 'promoted',
           resolved_at = now(),
           resolved_by = v_actor,
           resolution_decision_id = v_decision.id,
           resolution_reason = 'promoted'
     where id = v_wait.id;

    select h.id into v_history_id
    from public.application_status_history h
    where h.application_id = v_app.id
    order by h.id desc
    limit 1;

    perform public.neap_notify(
        v_app.user_id,
        'application.waitlist_promoted',
        'Promoted from the waitlist',
        'Your application ' || coalesce(v_app.reference_no, v_app.id::text) || ' has been approved.',
        '/student/tracking',
        'application', v_app.id,
        jsonb_build_object(
            'application_id', v_app.id,
            'decision_id', v_decision.id,
            'waitlist_id', v_wait.id,
            'history_id', v_history_id
        ),
        'application:' || v_app.id || ':waitlist_promoted:' || v_decision.id
    );

    perform public.log_activity(
        'application.waitlist_promoted', 'application',
        'Waitlisted application ' || coalesce(v_app.reference_no, v_app.id::text) || ' promoted to approved.',
        'application', v_app.id,
        jsonb_build_object(
            'application_id', v_app.id,
            'decision_id', v_decision.id,
            'waitlist_id', v_wait.id,
            'history_id', v_history_id
        )
    );

    return v_decision;
end;
$$;

-- close_waitlisted_application
create or replace function public.close_waitlisted_application(
    p_application_id bigint,
    p_remarks        text,
    p_reason         text default 'rejected'
) returns public.application_decisions
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor        uuid := auth.uid();
    v_app          public.applications;
    v_wait         public.application_waitlist;
    v_remarks      text := nullif(btrim(coalesce(p_remarks, '')), '');
    v_effective    text;
    v_eval_id      bigint;
    v_decision     public.application_decisions;
    v_history_id   bigint;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to close a waitlisted application.', 'application');
    end if;

    if not public.has_capability('application.decide') then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot record application decisions.',
            'application', null, null, null
        );
    end if;

    if p_reason is null or p_reason not in ('rejected', 'period_closed', 'withdrawn') then
        perform public.neap_raise(
            'VALIDATION', 'Reason must be rejected, period_closed or withdrawn.',
            'application', null, 'p_reason', null
        );
    end if;

    select * into v_app from public.applications a where a.id = p_application_id for update;
    if not found then
        perform public.neap_raise('NOT_FOUND', 'Application not found.', 'application', null, 'p_application_id');
    end if;

    if v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is archived.',
            'application', v_app.status::text, null, null
        );
    end if;

    if v_app.status <> 'waitlisted' then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is now ' || v_app.status::text || '.',
            'application', v_app.status::text, null, null
        );
    end if;

    select * into v_wait
    from public.application_waitlist w
    where w.application_id = v_app.id
      and w.status = 'waiting'
    for update;
    if not found then
        perform public.neap_raise(
            'INVALID_STATE', 'This application has no active waitlist entry.',
            'application', 'waitlisted', null, null
        );
    end if;

    if p_reason = 'rejected' and v_remarks is null then
        perform public.neap_raise(
            'REMARKS_REQUIRED',
            'A reason is required when closing a waitlisted application as rejected.',
            'application', 'waitlisted', 'p_remarks', null
        );
    end if;

    -- Non-rejected closures still produce a rejected decision row, which the
    -- table constraint requires to carry non-blank remarks.
    v_effective := coalesce(
        v_remarks,
        'Waitlist closed: ' || replace(p_reason, '_', ' ') || '.'
    );

    select e.id into v_eval_id
    from public.application_evaluations e
    where e.application_id = v_app.id
    order by e.created_at desc, e.id desc
    limit 1;

    perform set_config('neap.rpc_capability', 'application.decide', true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    insert into public.application_decisions (
        application_id, decided_by, decision, remarks, waitlist_rank, evaluation_id
    ) values (
        v_app.id, v_actor, 'rejected', v_effective, null, v_eval_id
    )
    returning * into v_decision;

    update public.applications
       set status = 'rejected',
           remarks = v_effective,
           reviewed_by = v_actor,
           reviewed_at = now(),
           waitlist_rank = null,
           status_changed_at = now()
     where id = v_app.id
    returning * into v_app;

    update public.application_waitlist
       set status = 'closed',
           resolved_at = now(),
           resolved_by = v_actor,
           resolution_decision_id = v_decision.id,
           resolution_reason = p_reason
     where id = v_wait.id;

    select h.id into v_history_id
    from public.application_status_history h
    where h.application_id = v_app.id
    order by h.id desc
    limit 1;

    perform public.neap_notify(
        v_app.user_id,
        'application.decision.rejected',
        'Application disapproved',
        'Your application ' || coalesce(v_app.reference_no, v_app.id::text) || ' was removed from the waitlist and disapproved.',
        '/student/tracking',
        'application', v_app.id,
        jsonb_build_object(
            'application_id', v_app.id,
            'decision_id', v_decision.id,
            'waitlist_id', v_wait.id,
            'reason', p_reason,
            'history_id', v_history_id
        ),
        'application:' || v_app.id || ':decision:' || v_decision.id
    );

    perform public.log_activity(
        'application.waitlist_closed', 'application',
        'Waitlisted application ' || coalesce(v_app.reference_no, v_app.id::text) || ' closed (' || p_reason || ').',
        'application', v_app.id,
        jsonb_build_object(
            'application_id', v_app.id,
            'decision_id', v_decision.id,
            'waitlist_id', v_wait.id,
            'reason', p_reason,
            'history_id', v_history_id
        )
    );

    return v_decision;
end;
$$;

-- assign_application
create or replace function public.assign_application(
    p_application_id bigint,
    p_assignee       uuid,
    p_remarks        text default null
) returns public.applications
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor       uuid := auth.uid();
    v_app         public.applications;
    v_profile     public.profiles;
    v_cap         text;
    v_remarks     text := nullif(btrim(coalesce(p_remarks, '')), '');
    v_prev_status public.application_status;
    v_history_id  bigint;
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to assign an application.', 'application');
    end if;

    if p_assignee is null then
        perform public.neap_raise(
            'VALIDATION', 'A staff assignee is required.',
            'application', null, 'p_assignee', null
        );
    end if;

    if p_assignee = v_actor then
        if not public.has_capability('application.review') then
            perform public.neap_raise(
                'FORBIDDEN', 'Your account cannot assign applications.',
                'application', null, 'p_assignee', null
            );
        end if;
        v_cap := 'application.review';
    else
        if not public.has_capability('application.assign') then
            perform public.neap_raise(
                'FORBIDDEN', 'Your account cannot assign applications to other staff.',
                'application', null, 'p_assignee', null
            );
        end if;
        v_cap := 'application.assign';
    end if;

    select * into v_app from public.applications a where a.id = p_application_id for update;
    if not found then
        perform public.neap_raise('NOT_FOUND', 'Application not found.', 'application', null, 'p_application_id');
    end if;

    if v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is archived.',
            'application', v_app.status::text, null, null
        );
    end if;

    if v_app.status not in ('submitted', 'under_review') then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is now ' || v_app.status::text || '.',
            'application', v_app.status::text, null, null
        );
    end if;

    select * into v_profile from public.profiles p where p.id = p_assignee;
    if not found or not public.profile_has_capability(p_assignee, 'application.review') then
        perform public.neap_raise(
            'VALIDATION', 'The selected assignee cannot review applications.',
            'application', v_app.status::text, 'p_assignee', null
        );
    end if;

    v_prev_status := v_app.status;

    perform set_config('neap.rpc_capability', v_cap, true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    update public.applications
       set assigned_to = p_assignee,
           assigned_at = now(),
           status = case
               when v_app.status = 'submitted' then 'under_review'::public.application_status
               else v_app.status
           end
     where id = v_app.id
    returning * into v_app;

    if v_app.status is distinct from v_prev_status then
        select h.id into v_history_id
        from public.application_status_history h
        where h.application_id = v_app.id
        order by h.id desc
        limit 1;
    end if;

    if p_assignee <> v_actor then
        perform public.neap_notify(
            p_assignee,
            'application.assigned',
            'Application assigned to you',
            'Application ' || coalesce(v_app.reference_no, v_app.id::text) || ' was assigned to you for review.',
            '/staff/applications/' || v_app.id,
            'application', v_app.id,
            jsonb_build_object(
                'application_id', v_app.id,
                'assigned_by', v_actor,
                'history_id', v_history_id
            ),
            'application:' || v_app.id || ':assigned:' || p_assignee::text || ':'
                || to_char(clock_timestamp() at time zone 'UTC', 'YYYYMMDDHH24MISSUS')
        );
    end if;

    perform public.log_activity(
        'application.assigned', 'application',
        'Application ' || coalesce(v_app.reference_no, v_app.id::text) || ' assigned to a staff reviewer.',
        'application', v_app.id,
        jsonb_build_object(
            'application_id', v_app.id,
            'assignee_id', p_assignee,
            'previous_status', v_prev_status::text,
            'new_status', v_app.status::text,
            'history_id', v_history_id,
            'remarks', v_remarks
        )
    );

    return v_app;
end;
$$;

-- archive_application
create or replace function public.archive_application(
    p_application_id bigint,
    p_reason         text
) returns public.applications
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor  uuid := auth.uid();
    v_app    public.applications;
    v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to archive an application.', 'application');
    end if;

    if not public.has_capability('application.archive') then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot archive applications.',
            'application', null, null, null
        );
    end if;

    if v_reason is null then
        perform public.neap_raise(
            'REMARKS_REQUIRED', 'A reason is required when archiving an application.',
            'application', null, 'p_reason', null
        );
    end if;

    select * into v_app from public.applications a where a.id = p_application_id for update;
    if not found then
        perform public.neap_raise('NOT_FOUND', 'Application not found.', 'application', null, 'p_application_id');
    end if;

    if v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is already archived.',
            'application', v_app.status::text, null, null
        );
    end if;

    perform set_config('neap.rpc_capability', 'application.archive', true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    update public.applications
       set is_archived = true
     where id = v_app.id
    returning * into v_app;

    perform public.log_activity(
        'application.archived', 'application',
        'Application ' || coalesce(v_app.reference_no, v_app.id::text) || ' archived.',
        'application', v_app.id,
        jsonb_build_object(
            'application_id', v_app.id,
            'reference_no', v_app.reference_no,
            'status', v_app.status::text,
            'reason', v_reason
        )
    );

    return v_app;
end;
$$;

-- unarchive_application
create or replace function public.unarchive_application(
    p_application_id bigint,
    p_reason         text
) returns public.applications
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor  uuid := auth.uid();
    v_app    public.applications;
    v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
    if v_actor is null then
        perform public.neap_raise('UNAUTHENTICATED', 'You must be signed in to restore an application.', 'application');
    end if;

    if not public.has_capability('application.archive') then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot restore applications.',
            'application', null, null, null
        );
    end if;

    if v_reason is null then
        perform public.neap_raise(
            'REMARKS_REQUIRED', 'A reason is required when restoring an application.',
            'application', null, 'p_reason', null
        );
    end if;

    select * into v_app from public.applications a where a.id = p_application_id for update;
    if not found then
        perform public.neap_raise('NOT_FOUND', 'Application not found.', 'application', null, 'p_application_id');
    end if;

    if not v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is not archived.',
            'application', v_app.status::text, null, null
        );
    end if;

    perform set_config('neap.rpc_capability', 'application.archive', true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    update public.applications
       set is_archived = false
     where id = v_app.id
    returning * into v_app;

    perform public.log_activity(
        'application.restored', 'application',
        'Application ' || coalesce(v_app.reference_no, v_app.id::text) || ' restored.',
        'application', v_app.id,
        jsonb_build_object(
            'application_id', v_app.id,
            'reference_no', v_app.reference_no,
            'status', v_app.status::text,
            'reason', v_reason
        )
    );

    return v_app;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Grants
-- -----------------------------------------------------------------------------
-- Internal helpers: not callable by clients.
revoke all on function public.neap_raise(text, text, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.log_activity(text, text, text, text, bigint, jsonb) from public, anon, authenticated;
revoke all on function public.neap_notify(uuid, text, text, text, text, text, bigint, jsonb, text) from public, anon, authenticated;
revoke all on function public.neap_notify_capability(text, text, text, text, text, text, bigint, jsonb, text) from public, anon, authenticated;
revoke all on function public.neap_missing_required_documents(bigint) from public, anon, authenticated;
revoke all on function public.neap_default_period_id() from public, anon, authenticated;
revoke all on function public.neap_period_accepting(bigint, boolean) from public, anon, authenticated;
revoke all on function public.neap_config_flag(jsonb, text, boolean) from public, anon, authenticated;
revoke all on function public.neap_sod_enabled(jsonb, text) from public, anon, authenticated;

grant execute on function public.neap_notify(uuid, text, text, text, text, text, bigint, jsonb, text) to service_role;
grant execute on function public.neap_notify_capability(text, text, text, text, text, text, bigint, jsonb, text) to service_role;
grant execute on function public.log_activity(text, text, text, text, bigint, jsonb) to service_role;

-- Trigger functions: fired by the table triggers only, never called directly.
revoke all on function public.enforce_application_transition() from public, anon, authenticated;
revoke all on function public.enforce_document_transition() from public, anon, authenticated;
-- protect_application_fields() is a trigger function too; keep its existing
-- execute grants untouched (it was created by init without explicit grants).

-- Public helpers / RPCs: signed-in users only.
revoke all on function public.get_next_waitlist_rank(bigint) from public, anon;
grant execute on function public.get_next_waitlist_rank(bigint) to authenticated;

revoke all on function public.create_application(bigint) from public, anon;
grant execute on function public.create_application(bigint) to authenticated;

revoke all on function public.submit_application(bigint) from public, anon;
grant execute on function public.submit_application(bigint) to authenticated;

revoke all on function public.accept_application(bigint, uuid) from public, anon;
grant execute on function public.accept_application(bigint, uuid) to authenticated;

revoke all on function public.return_application_for_correction(bigint, text, text[]) from public, anon;
grant execute on function public.return_application_for_correction(bigint, text, text[]) to authenticated;

revoke all on function public.resubmit_application(bigint) from public, anon;
grant execute on function public.resubmit_application(bigint) to authenticated;

revoke all on function public.save_application_evaluation(bigint, text, text, text, jsonb) from public, anon;
grant execute on function public.save_application_evaluation(bigint, text, text, text, jsonb) to authenticated;

revoke all on function public.endorse_application(bigint, bigint, text) from public, anon;
grant execute on function public.endorse_application(bigint, bigint, text) to authenticated;

revoke all on function public.record_application_decision(bigint, text, text, integer, bigint) from public, anon;
grant execute on function public.record_application_decision(bigint, text, text, integer, bigint) to authenticated;

revoke all on function public.promote_waitlisted_application(bigint, text) from public, anon;
grant execute on function public.promote_waitlisted_application(bigint, text) to authenticated;

revoke all on function public.close_waitlisted_application(bigint, text, text) from public, anon;
grant execute on function public.close_waitlisted_application(bigint, text, text) to authenticated;

revoke all on function public.assign_application(bigint, uuid, text) from public, anon;
grant execute on function public.assign_application(bigint, uuid, text) to authenticated;

revoke all on function public.archive_application(bigint, text) from public, anon;
grant execute on function public.archive_application(bigint, text) to authenticated;

revoke all on function public.unarchive_application(bigint, text) from public, anon;
grant execute on function public.unarchive_application(bigint, text) to authenticated;

-- =============================================================================
-- End of migration 20261219130000_phase3_application_rpcs.sql
-- =============================================================================
