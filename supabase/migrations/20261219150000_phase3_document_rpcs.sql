-- =============================================================================
-- E-NEAP · Phase 3 · M7 — Document RPCs (§4.3 B) + D3/D6/D11 enforcement (P0/P1)
--
-- Purpose:
--   Transaction-owned document workflow RPCs (all SECURITY DEFINER, owned by
--   the migration runner, explicit auth.uid()/has_capability checks first):
--     * start_capture_session(p_application_id, p_document_type, p_device)
--         -> jsonb {session_id, token, expires_at}            (D11)
--     * submit_document_version(p_session_token, ...) -> application_documents
--     * record_document_decision(p_document_id, p_decision, p_remarks,
--         p_version_id, p_checklist) -> document_verifications
--     * reopen_document(p_document_id, p_reason, p_target) -> application_documents
--     * receive_f2f_document(p_application_id, p_document_type, p_remarks)
--         -> application_documents
--     * request_document(p_application_id, p_document_type, p_message)
--         -> document_requests
--     * resolve_document_request(p_request_id, p_resolution_note)
--         -> document_requests
--     * grant_document_waiver(p_application_id, p_requirement_key, p_reason)
--         -> document_requirement_waivers                      (D3)
--   Replaces two functions from earlier migrations (same signatures, bodies
--   extended, existing grants left in place):
--     * neap_missing_required_documents(bigint) — now D3-aware: a required
--       requirement is satisfied by an active waiver, or by a document row
--       meeting the requirement's `min_state` ('verified' default,
--       'received' = verified or received_at set, 'submitted' = submitted /
--       under_verification / verified).
--     * protect_document_fields() — now bypassed while the transaction-local
--       `neap.rpc_capability` GUC is set (same pattern as M5's
--       protect_application_fields), so definer RPCs can write the fields
--       they validated; direct client writes keep the old coercion rules.
--
--   Capability map (M1): document.verify, document.reopen,
--   document.receive_f2f, document.request, application.decide (waivers and
--   post-decision reopen).
--
-- Pre-checks (read-only):
--   * Run after M1–M6 (M6 adds expires_at/consumed_at/issued_via, checklist,
--     resolved_by/resolution_note, claimed_by/claimed_at, min_state,
--     document_screening_results, document_requirement_waivers and seeds
--     capture.require_server_session = 'true', capture_session_minutes,
--     notify.staff_on_document_submission, documents.allow_waivers = 'false').
--   * Depends on M5 helpers: neap_raise, log_activity, neap_notify (shim to
--     M8 public.notify), neap_notify_capability, neap_config_flag,
--     neap_default_period_id, enforce_document_transition.
--
-- Compatibility / deploy order (D11):
--   * No table grant or RLS policy is changed here; legacy direct writes keep
--     working while D11's rollback toggle `capture.require_server_session` is
--     'false'. While it is 'true' (seeded default) submit_document_version
--     only accepts sessions issued_via='rpc' with a non-null expires_at;
--     legacy client-created sessions are refused with NEAP_DISABLED
--     (detail.reason = 'SESSION_NOT_SERVER_ISSUED').
--   * Deploy order: apply M1–M8 (this file included) BEFORE releasing the SPA
--     capture changes; the seeded `capture.require_server_session='true'`
--     enforces server sessions immediately, and the rollback path is setting
--     it back to 'false'. Owner INSERT/UPDATE policies on
--     document_capture_sessions are intentionally left in place here and
--     revoked later in M12 after the SPA release.
--   * D6: reopen before a final decision (application status submitted /
--     incomplete / under_review) needs document.reopen + reason; after a
--     final decision it additionally needs application.decide AND the period
--     config allow_document_reopen_after_decision='true' (or setting
--     documents.reopen_after_decision='true').
--   * D3: waivers are OFF by default (setting documents.allow_waivers =
--     'false', or period config allow_document_waivers='true'), granted only
--     with application.decide and a mandatory reason.
--
-- Notes / deviations from the architecture text:
--   * Expired sessions: raising SESSION_EXPIRED rolls back any "set expired"
--     update in the same transaction, so submit_document_version only raises
--     (start_capture_session marks previous started sessions 'expired').
--   * A document row that is verified or has locked_at set is always refused
--     for student resubmission (DOC_LOCKED), including draft applications,
--     because protect_document_version_fields() would raise anyway.
--   * enforce_document_transition() fires BEFORE UPDATE only. RPC paths that
--     change document_status normally let the trigger write
--     document_status_history; the RPC inserts the history row itself only
--     for INSERTs (new document) and same-status resubmissions/receipts.
--
-- Idempotent: create or replace function, revoke/grant re-runnable, no data
--   mutation.
--
-- Rollback:
--   drop function if exists public.grant_document_waiver(bigint, text, text);
--   drop function if exists public.resolve_document_request(bigint, text);
--   drop function if exists public.request_document(bigint, text, text);
--   drop function if exists public.receive_f2f_document(bigint, text, text);
--   drop function if exists public.reopen_document(bigint, text, text);
--   drop function if exists public.record_document_decision(bigint, text, text, bigint, jsonb);
--   drop function if exists public.submit_document_version(text, bigint, text, text, text, text, bigint, text, public.submission_type, uuid, jsonb);
--   drop function if exists public.start_capture_session(bigint, text, jsonb);
--   drop function if exists public.neap_document_label(bigint, text);
--   drop function if exists public.neap_is_document_type(text);
--   drop function if exists public.neap_setting_flag(text, boolean);
--   -- then re-apply M5 for neap_missing_required_documents() and init for
--   -- protect_document_fields().
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Internal helpers (not granted to authenticated; service_role only)
-- -----------------------------------------------------------------------------

-- Boolean settings flag (settings.value text: true/1/on/yes vs false/0/off/no).
create or replace function public.neap_setting_flag(
    p_key     text,
    p_default boolean default false
) returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(
        (
            select case
                       when lower(btrim(coalesce(s.value, ''))) in ('true', '1', 'on', 'yes') then true
                       when lower(btrim(coalesce(s.value, ''))) in ('false', '0', 'off', 'no') then false
                       else p_default
                   end
            from public.settings s
            where s.key = p_key
        ),
        coalesce(p_default, false)
    );
$$;

-- Is p_label an existing label of the public.document_type enum?
create or replace function public.neap_is_document_type(p_label text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1
        from pg_catalog.pg_enum e
        join pg_catalog.pg_type t on t.oid = e.enumtypid
        join pg_catalog.pg_namespace n on n.oid = t.typnamespace
        where n.nspname = 'public'
          and t.typname = 'document_type'
          and e.enumlabel = p_label
    );
$$;

-- Human label for a document type: period requirement label if configured,
-- else a title-cased version of the enum label.
create or replace function public.neap_document_label(
    p_period_id     bigint,
    p_document_type text
) returns text
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(
        (
            select r.label
            from public.program_period_requirements r
            where r.period_id = p_period_id
              and r.requirement_key = p_document_type
            order by r.id
            limit 1
        ),
        initcap(replace(coalesce(nullif(btrim(p_document_type), ''), 'document'), '_', ' '))
    );
$$;

-- D3-aware required-document rule. Returns the active, required requirement
-- keys of the application's period that are neither waived nor satisfied at
-- the requirement's min_state. Empty array when the application has no period.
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
          from public.document_requirement_waivers w
          where w.application_id = p_application_id
            and w.requirement_key = r.requirement_key
            and w.revoked_at is null
      )
      and not exists (
          select 1
          from public.application_documents d
          where d.application_id = p_application_id
            and d.document_type::text = r.requirement_key
            and (
                (coalesce(r.min_state, 'verified') = 'verified'
                    and d.document_status = 'verified')
                or (coalesce(r.min_state, 'verified') = 'received'
                    and (d.document_status = 'verified' or d.received_at is not null))
                or (coalesce(r.min_state, 'verified') = 'submitted'
                    and d.document_status in ('submitted', 'under_verification', 'verified'))
            )
      );

    return coalesce(v_keys, array[]::text[]);
end;
$$;

-- Same body as init_neap with one addition: definer RPCs that set the
-- transaction-local `neap.rpc_capability` GUC bypass the student coercion
-- because they have already validated every field they write.
create or replace function public.protect_document_fields()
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
            new.document_status := 'submitted';
            new.verification_status := 'pending';
            new.is_verified := false;
            new.verified_by := null;
            new.verified_at := null;
            new.received_by := null;
            new.received_at := null;
            new.locked_at := null;
            new.remarks := null;
            new.camera_security_status := 'camera_verification_unavailable';
            new.authenticity_assessment := 'assessment_unavailable';
            new.image_quality_status := 'unavailable';
            new.duplicate_status := 'unavailable';
            new.current_version := 1;
        else
            if old.document_status = 'verified' or old.locked_at is not null then
                raise exception 'This document is locked because it has already been verified. Ask NEAP staff to reopen it for correction.';
            end if;

            if new.application_id is distinct from old.application_id
               or new.document_type is distinct from old.document_type
               or new.submission_type is distinct from old.submission_type
               or new.camera_security_status is distinct from old.camera_security_status
               or new.authenticity_assessment is distinct from old.authenticity_assessment
               or new.image_quality_status is distinct from old.image_quality_status
               or new.duplicate_status is distinct from old.duplicate_status
               or new.received_by is distinct from old.received_by
               or new.received_at is distinct from old.received_at then
                raise exception 'Only NEAP staff or the assessment service can change verification fields.';
            end if;

            -- A student update is a resubmission, so the document returns to
            -- the pending queue and any prior correction remarks are cleared.
            new.document_status := 'submitted';
            new.verification_status := 'pending';
            new.is_verified := false;
            new.verified_by := null;
            new.verified_at := null;
            new.locked_at := null;
            new.remarks := null;
        end if;
    end if;

    return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. start_capture_session (D11)
-- -----------------------------------------------------------------------------
create or replace function public.start_capture_session(
    p_application_id bigint,
    p_document_type  text,
    p_device         jsonb default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor         uuid := auth.uid();
    v_profile       public.profiles;
    v_app           public.applications;
    v_period_id     bigint;
    v_requirement   public.program_period_requirements;
    v_existing      public.application_documents;
    v_label         text;
    v_minutes       integer := 30;
    v_minutes_text  text;
    v_token         text;
    v_session_id    bigint;
    v_expires_at    timestamptz;
    v_headers       jsonb;
    v_ip            text;
begin
    if v_actor is null then
        perform public.neap_raise(
            'UNAUTHENTICATED', 'You must be signed in to start a capture session.', 'document'
        );
    end if;

    select * into v_profile from public.profiles p where p.id = v_actor;
    if not found or not v_profile.is_active or v_profile.is_archived then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot start document capture sessions.', 'document'
        );
    end if;

    select * into v_app from public.applications a where a.id = p_application_id for update;
    if not found or v_app.user_id is distinct from v_actor then
        perform public.neap_raise(
            'NOT_FOUND', 'Application not found.', 'application', null, 'p_application_id'
        );
    end if;

    if v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is archived and cannot accept documents.',
            'application', v_app.status::text
        );
    end if;

    if v_app.status not in ('draft', 'submitted', 'incomplete', 'under_review') then
        perform public.neap_raise(
            'INVALID_STATE', 'Documents cannot be submitted for an application in its current state.',
            'application', v_app.status::text, null, null
        );
    end if;

    if not public.neap_is_document_type(p_document_type) then
        perform public.neap_raise(
            'VALIDATION', 'Unknown document type.', 'document', null, 'p_document_type'
        );
    end if;

    v_period_id := coalesce(v_app.period_id, public.neap_default_period_id());

    if v_period_id is not null then
        select * into v_requirement
        from public.program_period_requirements r
        where r.period_id = v_period_id
          and r.requirement_key = p_document_type
          and r.is_active
        limit 1;

        if not found then
            perform public.neap_raise(
                'VALIDATION', 'This document is not an active requirement for your application period.',
                'document', null, 'p_document_type'
            );
        end if;

        if v_requirement.submission_mode not in ('camera', 'upload') then
            perform public.neap_raise(
                'VALIDATION', 'This requirement is submitted in person and does not use a capture session.',
                'document', null, 'p_document_type'
            );
        end if;
    end if;

    select * into v_existing
    from public.application_documents d
    where d.application_id = p_application_id
      and d.document_type = p_document_type::public.document_type
    order by d.id desc
    limit 1;

    if found and (v_existing.document_status = 'verified' or v_existing.locked_at is not null) then
        perform public.neap_raise(
            'PREREQUISITE',
            'This document is locked because it has already been verified. Ask NEAP staff to reopen it.',
            'document', v_existing.document_status::text, 'p_document_type', 'DOC_LOCKED'
        );
    end if;

    -- Session lifetime from settings.capture_session_minutes (1..1440, default 30).
    select s.value into v_minutes_text from public.settings s where s.key = 'capture_session_minutes';
    if v_minutes_text is not null and btrim(v_minutes_text) ~ '^[0-9]+$' then
        v_minutes := least(greatest(btrim(v_minutes_text)::int, 1), 1440);
    end if;

    v_expires_at := now() + make_interval(mins => v_minutes);

    -- 192-bit server token. pgcrypto may live in public or extensions;
    -- fall back to 256 bits from core gen_random_uuid().
    begin
        execute 'select encode(public.gen_random_bytes(24), ''hex'')' into v_token;
    exception when others then
        begin
            execute 'select encode(extensions.gen_random_bytes(24), ''hex'')' into v_token;
        exception when others then
            v_token := replace(gen_random_uuid()::text, '-', '')
                    || replace(gen_random_uuid()::text, '-', '');
        end;
    end;

    begin
        v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
    exception when others then
        v_headers := null;
    end;
    if v_headers is not null then
        v_ip := nullif(btrim(split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1)), '');
    end if;

    -- Previous started sessions of the same user + type are expired first.
    update public.document_capture_sessions
       set status = 'expired'
     where user_id = v_actor
       and document_type = p_document_type
       and status = 'started';

    insert into public.document_capture_sessions (
        token, user_id, application_id, document_type, status,
        capture_started_at, device_information, ip_address, expires_at, issued_via
    ) values (
        v_token, v_actor, p_application_id, p_document_type, 'started',
        now(), p_device, v_ip, v_expires_at, 'rpc'
    )
    returning id, expires_at into v_session_id, v_expires_at;

    v_label := public.neap_document_label(v_period_id, p_document_type);

    perform public.log_activity(
        'document.capture_session_started', 'document',
        'Capture session started for ' || v_label || '.',
        'document_capture_session', v_session_id,
        jsonb_build_object(
            'session_id', v_session_id,
            'application_id', p_application_id,
            'document_type', p_document_type,
            'expires_at', v_expires_at
        )
    );

    return jsonb_build_object(
        'session_id', v_session_id,
        'token', v_token,
        'expires_at', v_expires_at
    );
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. submit_document_version
-- -----------------------------------------------------------------------------
create or replace function public.submit_document_version(
    p_session_token     text,
    p_application_id    bigint,
    p_document_type     text,
    p_file_path         text,
    p_sha256            text,
    p_file_type         text,
    p_file_size         bigint,
    p_original_filename text default null,
    p_submission_type   public.submission_type default 'camera',
    p_screening_ref     uuid default null,
    p_client_metrics    jsonb default null
) returns public.application_documents
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor            uuid := auth.uid();
    v_profile          public.profiles;
    v_session          public.document_capture_sessions;
    v_session_id       bigint;
    v_require_server   boolean;
    v_app              public.applications;
    v_period_id        bigint;
    v_existing         public.application_documents;
    v_doc              public.application_documents;
    v_doc_type         public.document_type;
    v_sha              text;
    v_file_type        text;
    v_orig             text;
    v_prefix           text;
    v_new_version      integer;
    v_version_id       bigint;
    v_old_status       public.document_status;
    v_label            text;
    v_cam              public.camera_security_status := 'camera_verification_unavailable';
    v_auth             public.authenticity_assessment := 'assessment_unavailable';
    v_img              public.image_quality_status := 'unavailable';
    v_dup              public.duplicate_status := 'none';
    v_risk             public.manipulation_risk_level := 'unknown';
    v_score            numeric(5, 4);
    v_confidence       numeric(5, 4);
    v_dup_found        boolean := false;
begin
    if v_actor is null then
        perform public.neap_raise(
            'UNAUTHENTICATED', 'You must be signed in to submit a document.', 'document'
        );
    end if;

    select * into v_profile from public.profiles p where p.id = v_actor;
    if not found or not v_profile.is_active or v_profile.is_archived then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot submit documents.', 'document'
        );
    end if;

    -- ---- input validation ---------------------------------------------------
    if nullif(btrim(coalesce(p_session_token, '')), '') is null then
        perform public.neap_raise(
            'VALIDATION', 'A capture session token is required.', 'document', null, 'p_session_token'
        );
    end if;

    if p_application_id is null then
        perform public.neap_raise(
            'VALIDATION', 'An application is required.', 'application', null, 'p_application_id'
        );
    end if;

    if not public.neap_is_document_type(p_document_type) then
        perform public.neap_raise(
            'VALIDATION', 'Unknown document type.', 'document', null, 'p_document_type'
        );
    end if;
    v_doc_type := p_document_type::public.document_type;

    v_file_type := lower(btrim(coalesce(p_file_type, '')));
    if v_file_type not in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf') then
        perform public.neap_raise(
            'VALIDATION', 'This file type is not allowed for document uploads.',
            'document', null, 'p_file_type'
        );
    end if;

    if p_file_size is null or p_file_size <= 0 or p_file_size > 15728640 then
        perform public.neap_raise(
            'VALIDATION', 'The file size must be between 1 byte and 15 MB.',
            'document', null, 'p_file_size'
        );
    end if;

    v_sha := lower(btrim(coalesce(p_sha256, '')));
    if v_sha !~ '^[a-f0-9]{64}$' then
        perform public.neap_raise(
            'VALIDATION', 'A valid SHA-256 hash is required.', 'document', null, 'p_sha256'
        );
    end if;

    v_prefix := v_actor::text || '/' || p_application_id::text || '/' || p_document_type || '/';
    if p_file_path is null
       or left(p_file_path, length(v_prefix)) <> v_prefix
       or position('..' in p_file_path) > 0 then
        perform public.neap_raise(
            'VALIDATION', 'The file path must be inside your application document folder.',
            'document', null, 'p_file_path'
        );
    end if;

    if p_submission_type is null then
        perform public.neap_raise(
            'VALIDATION', 'A submission type is required.', 'document', null, 'p_submission_type'
        );
    end if;
    if p_submission_type = 'f2f' then
        perform public.neap_raise(
            'VALIDATION', 'In-person documents are recorded by NEAP staff.',
            'document', null, 'p_submission_type'
        );
    end if;

    v_orig := nullif(btrim(coalesce(p_original_filename, '')), '');

    -- ---- capture session (locked, one-time, server-issued when D11 is on) ---
    select * into v_session
    from public.document_capture_sessions s
    where s.token = p_session_token
    for update;

    if not found then
        perform public.neap_raise(
            'VALIDATION', 'Capture session not found.', 'document', null, 'p_session_token'
        );
    end if;

    v_session_id := v_session.id;

    if v_session.user_id is distinct from v_actor then
        perform public.neap_raise(
            'FORBIDDEN', 'This capture session belongs to another account.', 'document'
        );
    end if;

    v_require_server := public.neap_setting_flag('capture.require_server_session', true);

    if v_session.status <> 'started' then
        perform public.neap_raise(
            'PREREQUISITE', 'This capture session has already been used.',
            'document', v_session.status::text, 'p_session_token', 'SESSION_USED'
        );
    end if;

    if v_require_server
       and (v_session.issued_via is distinct from 'rpc' or v_session.expires_at is null) then
        perform public.neap_raise(
            'DISABLED',
            'Capture sessions must be started through start_capture_session.',
            'document', v_session.status::text, 'p_session_token', null,
            jsonb_build_object('reason', 'SESSION_NOT_SERVER_ISSUED')
        );
    end if;

    if v_session.expires_at is not null and v_session.expires_at <= now() then
        -- Note: marking the row 'expired' here would roll back with this raise.
        perform public.neap_raise(
            'PREREQUISITE', 'This capture session has expired. Start a new capture.',
            'document', v_session.status::text, 'p_session_token', 'SESSION_EXPIRED'
        );
    end if;

    if v_session.application_id is distinct from p_application_id
       or v_session.document_type <> p_document_type then
        perform public.neap_raise(
            'VALIDATION', 'This capture session was issued for a different document.',
            'document', v_session.status::text, 'p_session_token'
        );
    end if;

    -- ---- application ---------------------------------------------------------
    select * into v_app from public.applications a where a.id = p_application_id for update;
    if not found or v_app.user_id is distinct from v_actor then
        perform public.neap_raise(
            'NOT_FOUND', 'Application not found.', 'application', null, 'p_application_id'
        );
    end if;

    if v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is archived and cannot accept documents.',
            'application', v_app.status::text
        );
    end if;

    if v_app.status not in ('draft', 'submitted', 'incomplete', 'under_review') then
        perform public.neap_raise(
            'INVALID_STATE', 'Documents cannot be submitted for an application in its current state.',
            'application', v_app.status::text, null, null
        );
    end if;

    v_period_id := coalesce(v_app.period_id, public.neap_default_period_id());
    v_label := public.neap_document_label(v_period_id, p_document_type);

    select * into v_existing
    from public.application_documents d
    where d.application_id = p_application_id
      and d.document_type = v_doc_type
    order by d.id desc
    limit 1
    for update;

    if found and (v_existing.document_status = 'verified' or v_existing.locked_at is not null) then
        perform public.neap_raise(
            'PREREQUISITE',
            'This document is locked because it has already been verified. Ask NEAP staff to reopen it.',
            'document', v_existing.document_status::text, 'p_document_type', 'DOC_LOCKED'
        );
    end if;

    -- ---- optional advisory screening reference --------------------------------
    if p_screening_ref is not null then
        if not exists (
            select 1
            from public.document_screening_results r
            where r.screening_ref = p_screening_ref
              and r.user_id = v_actor
              and r.sha256 = v_sha
              and r.document_id is null
        ) then
            perform public.neap_raise(
                'VALIDATION', 'The screening reference is unknown or does not match this file.',
                'document', null, 'p_screening_ref'
            );
        end if;
    end if;

    -- ---- advisory values (whitelisted from client metrics) -------------------
    if p_client_metrics is not null then
        if (p_client_metrics ->> 'camera_security_status')
               in ('secure_capture', 'review_required', 'suspicious', 'camera_verification_unavailable') then
            v_cam := (p_client_metrics ->> 'camera_security_status')::public.camera_security_status;
        end if;
        if (p_client_metrics ->> 'authenticity_assessment')
               in ('no_significant_indicators', 'review_required', 'possible_manipulation', 'assessment_unavailable') then
            v_auth := (p_client_metrics ->> 'authenticity_assessment')::public.authenticity_assessment;
        end if;
        if (p_client_metrics ->> 'image_quality_status')
               in ('passed', 'review_required', 'failed', 'unavailable') then
            v_img := (p_client_metrics ->> 'image_quality_status')::public.image_quality_status;
        end if;
        if (p_client_metrics ->> 'duplicate_status')
               in ('none', 'possible_duplicate', 'unavailable') then
            v_dup := (p_client_metrics ->> 'duplicate_status')::public.duplicate_status;
        end if;
        if (p_client_metrics ->> 'manipulation_risk_level')
               in ('none', 'low', 'medium', 'high', 'unknown') then
            v_risk := (p_client_metrics ->> 'manipulation_risk_level')::public.manipulation_risk_level;
        end if;
        if (p_client_metrics ->> 'score') ~ '^[0-9]+(\.[0-9]+)?$' then
            v_score := least(round((p_client_metrics ->> 'score')::numeric, 4), 1.0000);
        elsif (p_client_metrics ->> 'confidence') ~ '^[0-9]+(\.[0-9]+)?$' then
            v_score := least(round((p_client_metrics ->> 'confidence')::numeric, 4), 1.0000);
        end if;
        if (p_client_metrics ->> 'confidence_score') ~ '^[0-9]+(\.[0-9]+)?$' then
            v_confidence := least(round((p_client_metrics ->> 'confidence_score')::numeric, 4), 1.0000);
        end if;
    end if;

    -- ---- D3/D6-aware RPC writes (definer: bypass protect_document_fields) -----
    perform set_config('neap.rpc_capability', 'owner', true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    if v_existing.id is not null then
        -- Resubmission: insert the new version first so the transition trigger
        -- can resolve version_id, then update the document row.
        v_old_status := v_existing.document_status;
        v_new_version := greatest(coalesce(v_existing.current_version, 1), 1) + 1;

        insert into public.document_versions (
            document_id, version_number, file_path, original_filename, file_type,
            file_size, sha256_hash, capture_session_id, uploaded_by, version_status
        ) values (
            v_existing.id, v_new_version, p_file_path, v_orig, v_file_type,
            p_file_size, v_sha, v_session_id, v_actor, 'submitted'
        )
        returning id into v_version_id;

        update public.application_documents
           set file_path = p_file_path,
               file_name = v_orig,
               original_filename = v_orig,
               file_type = v_file_type,
               file_size = p_file_size,
               sha256_hash = v_sha,
               submission_type = p_submission_type,
               capture_session_id = v_session_id,
               current_version = v_new_version,
               document_status = 'submitted',
               verification_status = 'pending',
               is_verified = false,
               verified_by = null,
               verified_at = null,
               locked_at = null,
               remarks = null,
               submitted_at = now(),
               last_assessed_at = now(),
               claimed_by = null,
               claimed_at = null,
               camera_security_status = v_cam,
               authenticity_assessment = v_auth,
               image_quality_status = v_img,
               duplicate_status = v_dup
         where id = v_existing.id
        returning * into v_doc;

        -- Same-status resubmission: enforce_document_transition() early-returns
        -- when OLD and NEW status are both 'submitted', so record it here.
        if v_old_status = 'submitted' then
            insert into public.document_status_history (
                document_id, version_id, from_status, to_status, changed_by,
                changed_by_capability, remarks, metadata, is_backfilled
            ) values (
                v_doc.id, v_version_id, 'submitted', 'submitted', v_actor, 'owner', null,
                jsonb_build_object('reason', 'resubmission', 'version_number', v_new_version),
                false
            );
        end if;
    else
        -- First document row for this application + type.
        v_new_version := 1;

        insert into public.application_documents (
            application_id, document_type, submission_type, file_path, file_name,
            original_filename, file_type, file_size, sha256_hash, capture_session_id,
            submitted_at, current_version, document_status, verification_status,
            is_verified, last_assessed_at, camera_security_status,
            authenticity_assessment, image_quality_status, duplicate_status
        ) values (
            p_application_id, v_doc_type, p_submission_type, p_file_path, v_orig,
            v_orig, v_file_type, p_file_size, v_sha, v_session_id,
            now(), 1, 'submitted', 'pending',
            false, now(), v_cam,
            v_auth, v_img, v_dup
        )
        returning * into v_doc;

        insert into public.document_versions (
            document_id, version_number, file_path, original_filename, file_type,
            file_size, sha256_hash, capture_session_id, uploaded_by, version_status
        ) values (
            v_doc.id, 1, p_file_path, v_orig, v_file_type,
            p_file_size, v_sha, v_session_id, v_actor, 'submitted'
        )
        returning id into v_version_id;

        insert into public.document_status_history (
            document_id, version_id, from_status, to_status, changed_by,
            changed_by_capability, remarks, metadata, is_backfilled
        ) values (
            v_doc.id, v_version_id, null, 'submitted', v_actor, 'owner', null,
            jsonb_build_object(
                'reason', 'initial_submission',
                'version_number', 1,
                'capture_session_id', v_session_id
            ),
            false
        );
    end if;

    -- ---- duplicate sha256 screening (advisory, never blocks) -----------------
    select true into v_dup_found
    from public.document_versions dv
    where dv.sha256_hash = v_sha
      and dv.document_id <> v_doc.id
    limit 1;

    if not coalesce(v_dup_found, false) then
        select true into v_dup_found
        from public.application_documents d
        where d.sha256_hash = v_sha
          and d.id <> v_doc.id
        limit 1;
    end if;
    v_dup_found := coalesce(v_dup_found, false);

    if v_dup_found then
        v_dup := 'possible_duplicate';
        update public.application_documents
           set duplicate_status = 'possible_duplicate'
         where id = v_doc.id
        returning * into v_doc;
    end if;

    -- ---- advisory screening rows (append-only) -------------------------------
    if p_screening_ref is not null then
        update public.document_screening_results r
           set document_id = v_doc.id,
               version_id = v_version_id,
               capture_session_id = v_session_id,
               application_id = p_application_id
         where r.screening_ref = p_screening_ref
           and r.user_id = v_actor
           and r.document_id is null;
    end if;

    if p_client_metrics is not null then
        insert into public.document_screening_results (
            user_id, application_id, document_id, version_id, capture_session_id,
            sha256, dimension, source, outcome, score, indicators, summary, raw
        ) values (
            v_actor, p_application_id, v_doc.id, v_version_id, v_session_id,
            v_sha, 'capture_quality', 'client_metrics',
            left(coalesce(
                nullif(btrim(coalesce(p_client_metrics ->> 'outcome', '')), ''),
                nullif(btrim(coalesce(p_client_metrics ->> 'status', '')), ''),
                'recorded'
            ), 64),
            v_score,
            (p_client_metrics -> 'indicators'),
            left(p_client_metrics ->> 'summary', 500),
            p_client_metrics
        );
    end if;

    if v_dup_found then
        insert into public.document_screening_results (
            user_id, application_id, document_id, version_id, capture_session_id,
            sha256, dimension, source, outcome, indicators, summary
        ) values (
            v_actor, p_application_id, v_doc.id, v_version_id, v_session_id,
            v_sha, 'duplicate', 'client_metrics', 'possible_duplicate',
            jsonb_build_object('match', 'sha256', 'cross_document', true),
            'The same file was already submitted for another document. Staff will review.'
        );
    end if;

    -- ---- consolidated advisory security assessment row -----------------------
    insert into public.document_security_assessments (
        document_id, version_id, capture_session_id, camera_security_status,
        authenticity_assessment, manipulation_risk_level, image_quality_status,
        ocr_status, duplicate_status, detected_indicators, assessment_method,
        confidence_score
    ) values (
        v_doc.id, v_version_id, v_session_id, v_cam,
        v_auth, v_risk, v_img,
        'not_run', v_dup,
        coalesce(p_client_metrics -> 'indicators', '[]'::jsonb),
        case when p_screening_ref is not null then 'vision' else 'client_capture' end,
        v_confidence
    );

    -- ---- consume the capture session -----------------------------------------
    update public.document_capture_sessions
       set status = 'submitted',
           capture_submitted_at = now(),
           consumed_at = now(),
           document_id = v_doc.id
     where id = v_session_id;

    -- ---- open document requests for this requirement -> submitted ------------
    update public.document_requests
       set status = 'submitted'
     where application_id = p_application_id
       and document_type = p_document_type
       and status = 'requested';

    -- ---- notify staff holding document.verify --------------------------------
    if public.neap_setting_flag('notify.staff_on_document_submission', true) then
        perform public.neap_notify_capability(
            'document.verify',
            'document.submitted',
            'Document submitted: ' || v_label,
            'A student submitted ' || lower(v_label) || ' for application #'
                || p_application_id::text || ' (version ' || v_new_version::text || ').',
            '/staff/documents?document=' || v_doc.id::text,
            'document',
            v_doc.id,
            jsonb_build_object(
                'document_id', v_doc.id,
                'application_id', p_application_id,
                'document_type', p_document_type,
                'version_number', v_new_version,
                'possible_duplicate', v_dup_found
            ),
            'document:' || v_doc.id::text || ':v' || v_new_version::text || ':submitted'
        );
    end if;

    perform public.log_activity(
        'document.version_submitted', 'document',
        v_label || ' submitted (version ' || v_new_version::text || ').',
        'application_document', v_doc.id,
        jsonb_build_object(
            'document_id', v_doc.id,
            'application_id', p_application_id,
            'document_type', p_document_type,
            'version_number', v_new_version,
            'version_id', v_version_id,
            'capture_session_id', v_session_id,
            'submission_type', p_submission_type::text,
            'screening_linked', p_screening_ref is not null,
            'possible_duplicate', v_dup_found
        )
    );

    return v_doc;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. record_document_decision
-- -----------------------------------------------------------------------------
create or replace function public.record_document_decision(
    p_document_id bigint,
    p_decision    text,
    p_remarks     text default null,
    p_version_id  bigint default null,
    p_checklist   jsonb default null
) returns public.document_verifications
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor          uuid := auth.uid();
    v_profile        public.profiles;
    v_doc            public.application_documents;
    v_app            public.applications;
    v_decision       text;
    v_remarks        text;
    v_from_status    public.document_status;
    v_new_status     public.document_status;
    v_is_verified    boolean;
    v_verif_state    public.verification_state;
    v_locked_at      timestamptz;
    v_version        public.document_versions;
    v_version_id     bigint;
    v_version_status public.document_version_status;
    v_verif          public.document_verifications;
    v_period_id      bigint;
    v_label          text;
    v_notify_type    text;
    v_title          text;
    v_body           text;
begin
    if v_actor is null then
        perform public.neap_raise(
            'UNAUTHENTICATED', 'You must be signed in to record a document decision.', 'document'
        );
    end if;

    select * into v_profile from public.profiles p where p.id = v_actor;
    if not found or not v_profile.is_active or v_profile.is_archived then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot record document decisions.', 'document'
        );
    end if;

    if not public.has_capability('document.verify') then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot record document decisions.', 'document'
        );
    end if;

    v_decision := lower(btrim(coalesce(p_decision, '')));
    if v_decision not in ('verified', 'for_correction', 'rejected', 'investigation') then
        perform public.neap_raise(
            'VALIDATION', 'Decision must be verified, for_correction, rejected or investigation.',
            'document', null, 'p_decision'
        );
    end if;

    v_remarks := nullif(btrim(coalesce(p_remarks, '')), '');
    if v_decision in ('for_correction', 'rejected', 'investigation') and v_remarks is null then
        perform public.neap_raise(
            'REMARKS_REQUIRED',
            'Remarks are required for corrections, rejections and investigations.',
            'document', null, 'p_remarks'
        );
    end if;

    select * into v_doc from public.application_documents d where d.id = p_document_id for update;
    if not found then
        perform public.neap_raise(
            'NOT_FOUND', 'Document not found.', 'document', null, 'p_document_id'
        );
    end if;

    select * into v_app from public.applications a where a.id = v_doc.application_id for update;
    if not found then
        perform public.neap_raise(
            'NOT_FOUND', 'Application not found.', 'application', null, 'p_document_id'
        );
    end if;

    if v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is archived; its documents cannot be decided.',
            'application', v_app.status::text
        );
    end if;

    if v_app.status = 'draft' then
        perform public.neap_raise(
            'PREREQUISITE', 'A draft application has no documents to verify.',
            'document', v_doc.document_status::text, 'p_document_id', 'DOC_IN_DRAFT'
        );
    end if;

    if v_doc.locked_at is not null or v_doc.document_status = 'verified' then
        perform public.neap_raise(
            'INVALID_STATE',
            'This document is locked because it has already been verified. Reopen it before changing the decision.',
            'document', v_doc.document_status::text, 'p_document_id', null,
            jsonb_build_object('use', 'reopen_document')
        );
    end if;

    -- Resolve the decided version: explicit id (must belong to the document),
    -- else the row at current_version, else the latest version row.
    if p_version_id is not null then
        select * into v_version
        from public.document_versions dv
        where dv.id = p_version_id
          and dv.document_id = p_document_id;
        if not found then
            perform public.neap_raise(
                'VALIDATION', 'The version does not belong to this document.',
                'document', v_doc.document_status::text, 'p_version_id'
            );
        end if;
        v_version_id := v_version.id;
    else
        select * into v_version
        from public.document_versions dv
        where dv.document_id = p_document_id
          and dv.version_number = greatest(coalesce(v_doc.current_version, 1), 1)
        limit 1;
        if not found then
            select * into v_version
            from public.document_versions dv
            where dv.document_id = p_document_id
            order by dv.version_number desc
            limit 1;
        end if;
        if found then
            v_version_id := v_version.id;
        end if;
    end if;

    -- Decision -> document_status / version_status / flags.
    if v_decision = 'verified' then
        v_new_status := 'verified';
        v_is_verified := true;
        v_verif_state := 'verified';
        v_locked_at := now();
        v_version_status := 'verified';
    elsif v_decision = 'for_correction' then
        v_new_status := 'for_correction';
        v_is_verified := false;
        v_verif_state := 'pending';
        v_locked_at := null;
        v_version_status := 'for_correction';
    elsif v_decision = 'rejected' then
        v_new_status := 'rejected';
        v_is_verified := false;
        v_verif_state := 'pending';
        v_locked_at := null;
        v_version_status := 'rejected';
    else
        v_new_status := 'under_verification';
        v_is_verified := false;
        v_verif_state := 'pending';
        v_locked_at := null;
        v_version_status := 'submitted';
    end if;

    v_from_status := v_doc.document_status;

    perform set_config('neap.rpc_capability', 'document.verify', true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    update public.application_documents
       set document_status = v_new_status,
           verification_status = v_verif_state,
           is_verified = v_is_verified,
           verified_by = v_actor,
           verified_at = case when v_is_verified then now() else null end,
           locked_at = v_locked_at,
           remarks = v_remarks,
           last_assessed_at = now(),
           claimed_by = null,
           claimed_at = null
     where id = v_doc.id
    returning * into v_doc;

    insert into public.document_verifications (
        document_id, version_id, verified_by, verification_status,
        verification_remarks, checklist
    ) values (
        v_doc.id, v_version_id, v_actor, v_decision::public.verification_decision,
        v_remarks, p_checklist
    )
    returning * into v_verif;

    -- Version statuses: decided version + older versions superseded.
    if v_version_id is not null then
        update public.document_versions
           set version_status = v_version_status
         where id = v_version_id;

        if v_version.version_number is not null then
            update public.document_versions
               set version_status = 'superseded'
             where document_id = v_doc.id
               and version_number < v_version.version_number
               and version_status <> 'superseded';
        end if;
    end if;

    -- Verified resolves open document requests for this application + type.
    if v_decision = 'verified' then
        update public.document_requests
           set status = 'resolved',
               resolved_at = now(),
               resolved_by = v_actor,
               resolution_note = coalesce(resolution_note, 'Resolved by document verification.')
         where application_id = v_doc.application_id
           and document_type = v_doc.document_type::text
           and status in ('requested', 'submitted');
    end if;

    -- Staff review row in the advisory assessment table.
    insert into public.document_security_assessments (
        document_id, version_id, capture_session_id, camera_security_status,
        authenticity_assessment, manipulation_risk_level, image_quality_status,
        ocr_status, duplicate_status, detected_indicators, assessment_method
    ) values (
        v_doc.id, v_version_id, v_doc.capture_session_id, v_doc.camera_security_status,
        v_doc.authenticity_assessment, 'unknown', v_doc.image_quality_status,
        'not_run', v_doc.duplicate_status, p_checklist, 'staff_review'
    );

    v_period_id := coalesce(v_app.period_id, public.neap_default_period_id());
    v_label := public.neap_document_label(v_period_id, v_doc.document_type::text);

    if v_decision = 'verified' then
        v_notify_type := 'document.verified';
        v_title := v_label || ' verified';
        v_body := 'Your ' || lower(v_label) || ' has been verified.'
            || case when v_remarks is not null then ' Remarks: ' || v_remarks else '' end;
    elsif v_decision = 'for_correction' then
        v_notify_type := 'document.for_correction';
        v_title := v_label || ' needs correction';
        v_body := 'Your ' || lower(v_label) || ' was returned for correction. ' || coalesce(v_remarks, '');
    elsif v_decision = 'rejected' then
        v_notify_type := 'document.rejected';
        v_title := v_label || ' rejected';
        v_body := 'Your ' || lower(v_label) || ' was rejected. ' || coalesce(v_remarks, '');
    else
        v_notify_type := 'document.under_investigation';
        v_title := v_label || ' under review';
        v_body := 'NEAP is reviewing your ' || lower(v_label) || '. ' || coalesce(v_remarks, '');
    end if;

    perform public.neap_notify(
        v_app.user_id,
        v_notify_type,
        v_title,
        v_body,
        '/student/requirements',
        'document',
        v_doc.id,
        jsonb_build_object(
            'document_id', v_doc.id,
            'application_id', v_app.id,
            'document_type', v_doc.document_type::text,
            'decision', v_decision,
            'verification_id', v_verif.id
        ),
        'docver:' || v_verif.id::text
    );

    perform public.log_activity(
        'document.decision_recorded', 'document',
        v_label || ' decision: ' || v_decision || '.',
        'application_document', v_doc.id,
        jsonb_build_object(
            'document_id', v_doc.id,
            'application_id', v_app.id,
            'document_type', v_doc.document_type::text,
            'from_status', v_from_status::text,
            'decision', v_decision,
            'to_status', v_doc.document_status::text,
            'verification_id', v_verif.id,
            'version_id', v_version_id,
            'remarks', v_remarks
        )
    );

    return v_verif;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. reopen_document (D6)
-- -----------------------------------------------------------------------------
create or replace function public.reopen_document(
    p_document_id bigint,
    p_reason      text,
    p_target      text default 'under_verification'
) returns public.application_documents
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor          uuid := auth.uid();
    v_profile        public.profiles;
    v_doc            public.application_documents;
    v_app            public.applications;
    v_target         text;
    v_reason         text;
    v_from_status    public.document_status;
    v_period_id      bigint;
    v_period_config  jsonb;
    v_label          text;
begin
    if v_actor is null then
        perform public.neap_raise(
            'UNAUTHENTICATED', 'You must be signed in to reopen a document.', 'document'
        );
    end if;

    select * into v_profile from public.profiles p where p.id = v_actor;
    if not found or not v_profile.is_active or v_profile.is_archived then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot reopen documents.', 'document'
        );
    end if;

    if not public.has_capability('document.reopen') then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot reopen documents.', 'document'
        );
    end if;

    v_target := lower(btrim(coalesce(p_target, 'under_verification')));
    if v_target not in ('under_verification', 'for_correction') then
        perform public.neap_raise(
            'VALIDATION', 'Reopen target must be under_verification or for_correction.',
            'document', null, 'p_target'
        );
    end if;

    v_reason := nullif(btrim(coalesce(p_reason, '')), '');
    if v_reason is null then
        perform public.neap_raise(
            'REMARKS_REQUIRED', 'A reason is required to reopen a document.',
            'document', null, 'p_reason'
        );
    end if;

    select * into v_doc from public.application_documents d where d.id = p_document_id for update;
    if not found then
        perform public.neap_raise(
            'NOT_FOUND', 'Document not found.', 'document', null, 'p_document_id'
        );
    end if;

    if v_doc.document_status <> 'verified' and v_doc.locked_at is null then
        perform public.neap_raise(
            'INVALID_STATE', 'Only a verified or locked document can be reopened.',
            'document', v_doc.document_status::text, 'p_document_id'
        );
    end if;

    select * into v_app from public.applications a where a.id = v_doc.application_id for update;
    if not found then
        perform public.neap_raise(
            'NOT_FOUND', 'Application not found.', 'application', null, 'p_document_id'
        );
    end if;

    if v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is archived; its documents cannot be reopened.',
            'application', v_app.status::text
        );
    end if;

    -- D6: after a final decision only an approver (application.decide) may
    -- reopen, and only when the period allows reopen-after-decision.
    if v_app.status not in ('submitted', 'incomplete', 'under_review') then
        if not public.has_capability('application.decide') then
            perform public.neap_raise(
                'INVALID_STATE',
                'This application has a final decision; only an approver can reopen its documents.',
                'document', v_doc.document_status::text, 'p_document_id'
            );
        end if;

        select p.config into v_period_config
        from public.program_periods p
        where p.id = v_app.period_id;

        if not (
            public.neap_config_flag(v_period_config, 'allow_document_reopen_after_decision', false)
            or public.neap_setting_flag('documents.reopen_after_decision', false)
        ) then
            perform public.neap_raise(
                'INVALID_STATE',
                'Reopening documents after a final decision is disabled for this period.',
                'document', v_doc.document_status::text, 'p_document_id'
            );
        end if;
    end if;

    v_from_status := v_doc.document_status;

    perform set_config('neap.rpc_capability', 'document.reopen', true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    -- enforce_document_transition() records the history row (verified /
    -- locked -> target, remarks = reason) because the status is changing.
    update public.application_documents
       set document_status = v_target::public.document_status,
           locked_at = null,
           is_verified = false,
           verification_status = 'pending',
           verified_by = null,
           verified_at = null,
           remarks = v_reason,
           last_assessed_at = now(),
           claimed_by = null,
           claimed_at = null
     where id = v_doc.id
    returning * into v_doc;

    -- For 'under_verification' the reason is audit-only: clear the student-
    -- visible remarks without changing status (trigger early-returns).
    if v_target = 'under_verification' then
        update public.application_documents
           set remarks = null
         where id = v_doc.id
        returning * into v_doc;
    end if;

    v_period_id := coalesce(v_app.period_id, public.neap_default_period_id());
    v_label := public.neap_document_label(v_period_id, v_doc.document_type::text);

    if v_target = 'for_correction' then
        perform public.neap_notify(
            v_app.user_id,
            'document.reopened',
            v_label || ' needs correction',
            'NEAP reopened your ' || lower(v_label) || ' for correction. ' || v_reason,
            '/student/requirements',
            'document',
            v_doc.id,
            jsonb_build_object(
                'document_id', v_doc.id,
                'application_id', v_app.id,
                'document_type', v_doc.document_type::text,
                'target', v_target
            ),
            'document:' || v_doc.id::text || ':reopened:'
                || to_char(now(), 'YYYYMMDDHH24MISS')
        );
    end if;

    perform public.log_activity(
        'document.reopened', 'document',
        v_label || ' reopened for ' || v_target || '.',
        'application_document', v_doc.id,
        jsonb_build_object(
            'document_id', v_doc.id,
            'application_id', v_app.id,
            'document_type', v_doc.document_type::text,
            'from_status', v_from_status::text,
            'to_status', v_target,
            'reason', v_reason
        )
    );

    return v_doc;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. receive_f2f_document
-- -----------------------------------------------------------------------------
create or replace function public.receive_f2f_document(
    p_application_id bigint,
    p_document_type  text,
    p_remarks        text default null
) returns public.application_documents
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor        uuid := auth.uid();
    v_profile      public.profiles;
    v_app          public.applications;
    v_period_id    bigint;
    v_requirement  public.program_period_requirements;
    v_existing     public.application_documents;
    v_doc          public.application_documents;
    v_doc_type     public.document_type;
    v_remarks      text;
    v_old_status   public.document_status;
    v_label        text;
begin
    if v_actor is null then
        perform public.neap_raise(
            'UNAUTHENTICATED', 'You must be signed in to record received documents.', 'document'
        );
    end if;

    select * into v_profile from public.profiles p where p.id = v_actor;
    if not found or not v_profile.is_active or v_profile.is_archived then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot record received documents.', 'document'
        );
    end if;

    if not public.has_capability('document.receive_f2f') then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot record received documents.', 'document'
        );
    end if;

    if not public.neap_is_document_type(p_document_type) then
        perform public.neap_raise(
            'VALIDATION', 'Unknown document type.', 'document', null, 'p_document_type'
        );
    end if;
    v_doc_type := p_document_type::public.document_type;

    v_remarks := nullif(btrim(coalesce(p_remarks, '')), '');

    select * into v_app from public.applications a where a.id = p_application_id for update;
    if not found then
        perform public.neap_raise(
            'NOT_FOUND', 'Application not found.', 'application', null, 'p_application_id'
        );
    end if;

    if v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is archived and cannot accept documents.',
            'application', v_app.status::text
        );
    end if;

    if v_app.status not in ('submitted', 'incomplete', 'under_review') then
        perform public.neap_raise(
            'INVALID_STATE', 'Documents cannot be received for an application in its current state.',
            'application', v_app.status::text
        );
    end if;

    v_period_id := coalesce(v_app.period_id, public.neap_default_period_id());
    if v_period_id is null then
        perform public.neap_raise(
            'PREREQUISITE', 'No application period is configured.',
            'application', v_app.status::text, 'p_document_type', 'CONFIG'
        );
    end if;

    select * into v_requirement
    from public.program_period_requirements r
    where r.period_id = v_period_id
      and r.requirement_key = p_document_type
      and r.is_active
    limit 1;

    if not found then
        perform public.neap_raise(
            'VALIDATION', 'This document is not an active requirement for the application period.',
            'document', null, 'p_document_type'
        );
    end if;

    if v_requirement.submission_mode <> 'f2f' then
        perform public.neap_raise(
            'VALIDATION', 'This requirement is submitted online, not in person.',
            'document', null, 'p_document_type'
        );
    end if;

    v_label := v_requirement.label;

    select * into v_existing
    from public.application_documents d
    where d.application_id = p_application_id
      and d.document_type = v_doc_type
    order by d.id desc
    limit 1
    for update;

    perform set_config('neap.rpc_capability', 'document.receive_f2f', true);
    perform set_config('neap.rpc_actor', v_actor::text, true);

    if v_existing.id is not null then
        if v_existing.document_status = 'verified' or v_existing.locked_at is not null then
            perform public.neap_raise(
                'CONFLICT', 'This document has already been verified.',
                'document', v_existing.document_status::text, 'p_document_type'
            );
        end if;

        if v_existing.file_path is not null
           or v_existing.sha256_hash is not null
           or v_existing.capture_session_id is not null
           or v_existing.submission_type in ('camera', 'upload') then
            perform public.neap_raise(
                'CONFLICT', 'An online submission already exists for this requirement.',
                'document', v_existing.document_status::text, 'p_document_type'
            );
        end if;

        if v_existing.document_status not in ('for_correction', 'rejected')
           and v_existing.received_at is not null then
            perform public.neap_raise(
                'CONFLICT', 'This document has already been recorded as received.',
                'document', v_existing.document_status::text, 'p_document_type'
            );
        end if;

        v_old_status := v_existing.document_status;

        update public.application_documents
           set submission_type = 'f2f',
               received_at = coalesce(received_at, now()),
               received_by = v_actor,
               submitted_at = now(),
               document_status = 'submitted',
               verification_status = 'pending',
               is_verified = false,
               verified_by = null,
               verified_at = null,
               locked_at = null,
               remarks = v_remarks,
               last_assessed_at = now(),
               claimed_by = null,
               claimed_at = null
         where id = v_existing.id
        returning * into v_doc;

        -- Same-status receipt (submitted -> submitted): the trigger early-returns.
        if v_old_status = 'submitted' then
            insert into public.document_status_history (
                document_id, version_id, from_status, to_status, changed_by,
                changed_by_capability, remarks, metadata, is_backfilled
            ) values (
                v_doc.id,
                (
                    select dv.id
                    from public.document_versions dv
                    where dv.document_id = v_doc.id
                    order by dv.version_number desc
                    limit 1
                ),
                'submitted', 'submitted', v_actor, 'document.receive_f2f', v_remarks,
                jsonb_build_object('submission_type', 'f2f', 'reason', 'f2f_received'),
                false
            );
        end if;
    else
        insert into public.application_documents (
            application_id, document_type, submission_type, document_status,
            verification_status, is_verified, current_version, received_at,
            received_by, submitted_at, remarks, last_assessed_at
        ) values (
            p_application_id, v_doc_type, 'f2f', 'submitted',
            'pending', false, 1, now(),
            v_actor, now(), v_remarks, now()
        )
        returning * into v_doc;

        insert into public.document_status_history (
            document_id, version_id, from_status, to_status, changed_by,
            changed_by_capability, remarks, metadata, is_backfilled
        ) values (
            v_doc.id, null, null, 'submitted', v_actor, 'document.receive_f2f', v_remarks,
            jsonb_build_object('submission_type', 'f2f', 'reason', 'f2f_received'),
            false
        );
    end if;

    update public.document_requests
       set status = 'resolved',
           resolved_at = now(),
           resolved_by = v_actor,
           resolution_note = coalesce(resolution_note, v_remarks, 'Received at the NEAP office.')
     where application_id = p_application_id
       and document_type = p_document_type
       and status in ('requested', 'submitted');

    perform public.neap_notify(
        v_app.user_id,
        'document.received_f2f',
        v_label || ' received',
        'NEAP recorded your ' || lower(v_label) || ' as received. It is now awaiting verification.',
        '/student/requirements',
        'document',
        v_doc.id,
        jsonb_build_object(
            'document_id', v_doc.id,
            'application_id', p_application_id,
            'document_type', p_document_type
        ),
        'document:' || v_doc.id::text || ':received_f2f:'
            || to_char(now(), 'YYYYMMDDHH24MISS')
    );

    perform public.log_activity(
        'document.received_f2f', 'document',
        v_label || ' recorded as received in person.',
        'application_document', v_doc.id,
        jsonb_build_object(
            'document_id', v_doc.id,
            'application_id', p_application_id,
            'document_type', p_document_type,
            'received', true,
            'remarks', v_remarks
        )
    );

    return v_doc;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. request_document
-- -----------------------------------------------------------------------------
create or replace function public.request_document(
    p_application_id bigint,
    p_document_type  text,
    p_message        text
) returns public.document_requests
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor        uuid := auth.uid();
    v_profile      public.profiles;
    v_app          public.applications;
    v_period_id    bigint;
    v_requirement  public.program_period_requirements;
    v_message      text;
    v_open_id      bigint;
    v_request      public.document_requests;
    v_label        text;
begin
    if v_actor is null then
        perform public.neap_raise(
            'UNAUTHENTICATED', 'You must be signed in to request documents.', 'document'
        );
    end if;

    select * into v_profile from public.profiles p where p.id = v_actor;
    if not found or not v_profile.is_active or v_profile.is_archived then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot request documents.', 'document'
        );
    end if;

    if not public.has_capability('document.request') then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot request documents.', 'document'
        );
    end if;

    if not public.neap_is_document_type(p_document_type) then
        perform public.neap_raise(
            'VALIDATION', 'Unknown document type.', 'document', null, 'p_document_type'
        );
    end if;

    v_message := nullif(btrim(coalesce(p_message, '')), '');
    if v_message is null then
        perform public.neap_raise(
            'REMARKS_REQUIRED', 'A message is required when requesting a document.',
            'document', null, 'p_message'
        );
    end if;

    select * into v_app from public.applications a where a.id = p_application_id for update;
    if not found then
        perform public.neap_raise(
            'NOT_FOUND', 'Application not found.', 'application', null, 'p_application_id'
        );
    end if;

    if v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is archived.',
            'application', v_app.status::text
        );
    end if;

    if v_app.status not in ('submitted', 'under_review', 'incomplete') then
        perform public.neap_raise(
            'INVALID_STATE', 'Documents can only be requested for an active application.',
            'application', v_app.status::text
        );
    end if;

    v_period_id := coalesce(v_app.period_id, public.neap_default_period_id());
    if v_period_id is not null then
        select * into v_requirement
        from public.program_period_requirements r
        where r.period_id = v_period_id
          and r.requirement_key = p_document_type
          and r.is_active
        limit 1;

        if not found then
            perform public.neap_raise(
                'VALIDATION', 'This document is not an active requirement for the application period.',
                'document', null, 'p_document_type'
            );
        end if;
    end if;

    select r.id into v_open_id
    from public.document_requests r
    where r.application_id = p_application_id
      and r.document_type = p_document_type
      and r.status = 'requested'
    order by r.id
    limit 1;

    if v_open_id is not null then
        perform public.neap_raise(
            'CONFLICT', 'A request for this document is already open.',
            'document', null, 'p_document_type', null,
            jsonb_build_object('request_id', v_open_id)
        );
    end if;

    insert into public.document_requests (
        application_id, document_type, message, status, requested_by
    ) values (
        p_application_id, p_document_type, v_message, 'requested', v_actor
    )
    returning * into v_request;

    v_label := public.neap_document_label(v_period_id, p_document_type);

    perform public.neap_notify(
        v_app.user_id,
        'document.requested',
        v_label || ' requested',
        v_message,
        '/student/requirements',
        'document_request',
        v_request.id,
        jsonb_build_object(
            'request_id', v_request.id,
            'application_id', p_application_id,
            'document_type', p_document_type
        ),
        'docreq:' || v_request.id::text || ':requested'
    );

    perform public.log_activity(
        'document.requested', 'document',
        v_label || ' requested from the applicant.',
        'document_request', v_request.id,
        jsonb_build_object(
            'request_id', v_request.id,
            'application_id', p_application_id,
            'document_type', p_document_type,
            'message', v_message
        )
    );

    return v_request;
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. resolve_document_request
-- -----------------------------------------------------------------------------
create or replace function public.resolve_document_request(
    p_request_id      bigint,
    p_resolution_note text default null
) returns public.document_requests
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor    uuid := auth.uid();
    v_profile  public.profiles;
    v_request  public.document_requests;
    v_note     text;
begin
    if v_actor is null then
        perform public.neap_raise(
            'UNAUTHENTICATED', 'You must be signed in to resolve document requests.', 'document'
        );
    end if;

    select * into v_profile from public.profiles p where p.id = v_actor;
    if not found or not v_profile.is_active or v_profile.is_archived then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot resolve document requests.', 'document'
        );
    end if;

    if not (
        public.has_capability('document.request')
        or public.has_capability('document.verify')
    ) then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot resolve document requests.', 'document'
        );
    end if;

    select * into v_request
    from public.document_requests r
    where r.id = p_request_id
    for update;

    if not found then
        perform public.neap_raise(
            'NOT_FOUND', 'Document request not found.', 'document', null, 'p_request_id'
        );
    end if;

    if v_request.status not in ('requested', 'submitted') then
        perform public.neap_raise(
            'INVALID_STATE', 'This document request is already resolved.',
            'document', v_request.status::text, 'p_request_id'
        );
    end if;

    v_note := nullif(btrim(coalesce(p_resolution_note, '')), '');

    update public.document_requests
       set status = 'resolved',
           resolved_at = now(),
           resolved_by = v_actor,
           resolution_note = coalesce(v_note, resolution_note)
     where id = v_request.id
    returning * into v_request;

    perform public.log_activity(
        'document.request_resolved', 'document',
        'Document request #' || v_request.id::text || ' resolved.',
        'document_request', v_request.id,
        jsonb_build_object(
            'request_id', v_request.id,
            'application_id', v_request.application_id,
            'document_type', v_request.document_type,
            'resolution_note', v_request.resolution_note
        )
    );

    return v_request;
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. grant_document_waiver (D3 — approver capability, mandatory reason, OFF by default)
-- -----------------------------------------------------------------------------
create or replace function public.grant_document_waiver(
    p_application_id  bigint,
    p_requirement_key text,
    p_reason          text
) returns public.document_requirement_waivers
language plpgsql
security definer
set search_path = public
as $$
declare
    v_actor          uuid := auth.uid();
    v_profile        public.profiles;
    v_app            public.applications;
    v_period_id      bigint;
    v_period_config  jsonb;
    v_enabled        boolean := false;
    v_req_key        text;
    v_reason         text;
    v_requirement    public.program_period_requirements;
    v_open_id        bigint;
    v_waiver         public.document_requirement_waivers;
begin
    if v_actor is null then
        perform public.neap_raise(
            'UNAUTHENTICATED', 'You must be signed in to grant document waivers.', 'document'
        );
    end if;

    select * into v_profile from public.profiles p where p.id = v_actor;
    if not found or not v_profile.is_active or v_profile.is_archived then
        perform public.neap_raise(
            'FORBIDDEN', 'Your account cannot grant document waivers.', 'document'
        );
    end if;

    -- D3: approver capability only.
    if not public.has_capability('application.decide') then
        perform public.neap_raise(
            'FORBIDDEN', 'Only an approver can grant document requirement waivers.', 'document'
        );
    end if;

    v_req_key := nullif(btrim(coalesce(p_requirement_key, '')), '');
    if v_req_key is null then
        perform public.neap_raise(
            'VALIDATION', 'A requirement key is required.', 'document', null, 'p_requirement_key'
        );
    end if;

    v_reason := nullif(btrim(coalesce(p_reason, '')), '');
    if v_reason is null then
        perform public.neap_raise(
            'REMARKS_REQUIRED', 'A reason is required to waive a document requirement.',
            'document', null, 'p_reason'
        );
    end if;

    select * into v_app from public.applications a where a.id = p_application_id for update;
    if not found then
        perform public.neap_raise(
            'NOT_FOUND', 'Application not found.', 'application', null, 'p_application_id'
        );
    end if;

    if v_app.is_archived then
        perform public.neap_raise(
            'INVALID_STATE', 'This application is archived.',
            'application', v_app.status::text
        );
    end if;

    v_period_id := coalesce(v_app.period_id, public.neap_default_period_id());
    if v_period_id is null then
        perform public.neap_raise(
            'PREREQUISITE', 'No application period is configured.',
            'application', v_app.status::text, 'p_requirement_key', 'CONFIG'
        );
    end if;

    -- D3 default: waivers are disabled unless the admin turned them on.
    v_enabled := public.neap_setting_flag('documents.allow_waivers', false);
    if not v_enabled then
        select p.config into v_period_config
        from public.program_periods p
        where p.id = v_period_id;
        v_enabled := public.neap_config_flag(v_period_config, 'allow_document_waivers', false);
    end if;

    if not v_enabled then
        perform public.neap_raise(
            'DISABLED',
            'Document requirement waivers are disabled. Enable the waiver setting before granting a waiver.',
            'document', null, 'p_requirement_key'
        );
    end if;

    select * into v_requirement
    from public.program_period_requirements r
    where r.period_id = v_period_id
      and r.requirement_key = v_req_key
      and r.is_active
    limit 1;

    if not found then
        perform public.neap_raise(
            'VALIDATION', 'This document is not an active requirement for the application period.',
            'document', null, 'p_requirement_key'
        );
    end if;

    if not v_requirement.is_required then
        perform public.neap_raise(
            'VALIDATION', 'Only required document requirements can be waived.',
            'document', null, 'p_requirement_key'
        );
    end if;

    select w.id into v_open_id
    from public.document_requirement_waivers w
    where w.application_id = p_application_id
      and w.requirement_key = v_req_key
      and w.revoked_at is null
    limit 1;

    if v_open_id is not null then
        perform public.neap_raise(
            'CONFLICT', 'An active waiver already exists for this requirement.',
            'document', null, 'p_requirement_key', null,
            jsonb_build_object('waiver_id', v_open_id)
        );
    end if;

    insert into public.document_requirement_waivers (
        application_id, period_id, requirement_key, reason, granted_by, granted_at
    ) values (
        p_application_id, v_period_id, v_req_key, v_reason, v_actor, now()
    )
    returning * into v_waiver;

    perform public.log_activity(
        'document.requirement_waived', 'document',
        v_requirement.label || ' requirement waived.',
        'application', v_app.id,
        jsonb_build_object(
            'waiver_id', v_waiver.id,
            'application_id', v_app.id,
            'period_id', v_period_id,
            'requirement_key', v_req_key,
            'reason', v_reason
        )
    );

    return v_waiver;
end;
$$;

-- -----------------------------------------------------------------------------
-- 10. Grants
-- -----------------------------------------------------------------------------
-- Internal helpers: not callable by clients.
revoke all on function public.neap_setting_flag(text, boolean) from public, anon, authenticated;
revoke all on function public.neap_is_document_type(text) from public, anon, authenticated;
revoke all on function public.neap_document_label(bigint, text) from public, anon, authenticated;
revoke all on function public.neap_missing_required_documents(bigint) from public, anon, authenticated;

grant execute on function public.neap_setting_flag(text, boolean) to service_role;
grant execute on function public.neap_is_document_type(text) to service_role;
grant execute on function public.neap_document_label(bigint, text) to service_role;

-- Trigger function: fired by the application_documents trigger only; keep its
-- existing execute grants untouched (same policy as M5).

-- Public RPCs: signed-in users only (definer functions do their own checks).
revoke all on function public.start_capture_session(bigint, text, jsonb) from public, anon;
grant execute on function public.start_capture_session(bigint, text, jsonb) to authenticated;

revoke all on function public.submit_document_version(
    text, bigint, text, text, text, text, bigint, text, public.submission_type, uuid, jsonb
) from public, anon;
grant execute on function public.submit_document_version(
    text, bigint, text, text, text, text, bigint, text, public.submission_type, uuid, jsonb
) to authenticated;

revoke all on function public.record_document_decision(bigint, text, text, bigint, jsonb) from public, anon;
grant execute on function public.record_document_decision(bigint, text, text, bigint, jsonb) to authenticated;

revoke all on function public.reopen_document(bigint, text, text) from public, anon;
grant execute on function public.reopen_document(bigint, text, text) to authenticated;

revoke all on function public.receive_f2f_document(bigint, text, text) from public, anon;
grant execute on function public.receive_f2f_document(bigint, text, text) to authenticated;

revoke all on function public.request_document(bigint, text, text) from public, anon;
grant execute on function public.request_document(bigint, text, text) to authenticated;

revoke all on function public.resolve_document_request(bigint, text) from public, anon;
grant execute on function public.resolve_document_request(bigint, text) to authenticated;

revoke all on function public.grant_document_waiver(bigint, text, text) from public, anon;
grant execute on function public.grant_document_waiver(bigint, text, text) to authenticated;

-- =============================================================================
-- End of migration 20261219150000_phase3_document_rpcs.sql
-- =============================================================================
