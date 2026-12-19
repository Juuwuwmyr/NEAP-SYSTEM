-- =============================================================================
-- E-NEAP · Phase 3 · M6 — Document capture, screening & waivers schema (P1)
--
-- Purpose:
--   Additive schema for the guarded document pipeline approved in D3/D6/D11:
--     * document_capture_sessions  ✎ expires_at, consumed_at,
--                                    issued_via (default 'legacy_client');
--                                    'rpc' marks server-issued sessions (D11)
--     * document_screening_results ✦ advisory per-dimension, per-source rows
--                                    (written by submit_document_version and the
--                                    document-vision Edge Function via
--                                    service_role; never official)
--     * vision_usage_daily         ✦ atomic daily vision quota (service_role)
--     * document_requirement_waivers ✦ D3 waivers (approver capability only,
--                                    mandatory reason, disabled by default)
--     * document_verifications     ✎ checklist jsonb
--     * document_requests          ✎ resolved_by, resolution_note
--     * application_documents      ✎ claimed_by, claimed_at (optional queue claim)
--     * program_period_requirements ✎ min_state text default 'verified'
--                                    ('verified' | 'received' | 'submitted', D3)
--     * settings seeds (idempotent, on conflict do nothing):
--         capture_session_minutes             '30'
--         capture.require_server_session      'true'   (D11 default; admin rollback)
--         notify.staff_on_document_submission 'true'
--         documents.allow_waivers             'false'  (D3 default)
--
-- Compatibility / deploy order (D11):
--   * The current SPA still writes application_documents, document_versions,
--     document_capture_sessions, document_verifications and document_requests
--     directly. This file only ADDS columns/tables; no existing table grant or
--     RLS policy is revoked or changed. New `issued_via` defaults to
--     'legacy_client' and `expires_at`/`consumed_at` stay nullable so legacy
--     inserts keep working unchanged. The owner insert/update policies on
--     document_capture_sessions stay in place; revoking them is deferred to
--     M12 (after the SPA release that calls start_capture_session /
--     submit_document_version is live).
--   * Deploy order: migrations M1–M8 first, then the SPA release. The backstop
--     for D11 is M7's submit_document_version: while
--     settings['capture.require_server_session'] = 'true' (seeded default) it
--     refuses sessions with issued_via <> 'rpc' or null expires_at. Set the
--     setting to 'false' for an immediate rollback to dual-run.
--   * `program_period_requirements.min_state` defaults to 'verified', so the
--     D3 default (every applicable required document verified) is preserved.
--
-- Pre-checks (read-only):
--   * Run after M1–M5. M3 (program_periods, program_period_requirements,
--     settings.is_public) and M4 (document_status_history) must exist.
--   * No existing row is modified or deleted by this file.
--
-- Idempotent: add column if not exists, create table/index if not exists,
--   guarded check constraints, create or replace function, drop policy/trigger
--   if exists before create, `on conflict do nothing` seeds.
--
-- Rollback (only if the feature must be withdrawn; never after data exists
--   without a backup):
--   drop table if exists public.document_requirement_waivers;
--   drop table if exists public.vision_usage_daily;
--   drop table if exists public.document_screening_results;
--   alter table public.document_capture_sessions drop column if exists issued_via;
--   alter table public.document_capture_sessions drop column if exists consumed_at;
--   alter table public.document_capture_sessions drop column if exists expires_at;
--   alter table public.document_verifications drop column if exists checklist;
--   alter table public.document_requests drop column if exists resolution_note;
--   alter table public.document_requests drop column if exists resolved_by;
--   alter table public.application_documents drop column if exists claimed_at;
--   alter table public.application_documents drop column if exists claimed_by;
--   alter table public.program_period_requirements drop column if exists min_state;
--   delete from public.settings where key in (
--     'capture_session_minutes', 'capture.require_server_session',
--     'notify.staff_on_document_submission', 'documents.allow_waivers');
--   revoke all on public.document_screening_results from service_role;
--   revoke all on public.vision_usage_daily from service_role;
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Added columns on existing tables (additive only)
-- -----------------------------------------------------------------------------
alter table public.document_capture_sessions
    add column if not exists expires_at  timestamptz,
    add column if not exists consumed_at timestamptz,
    add column if not exists issued_via  text not null default 'legacy_client';

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'document_capture_sessions_issued_via_check'
          and conrelid = 'public.document_capture_sessions'::regclass
    ) then
        alter table public.document_capture_sessions
            add constraint document_capture_sessions_issued_via_check
            check (issued_via in ('legacy_client', 'rpc'));
    end if;
end;
$$;

alter table public.document_verifications
    add column if not exists checklist jsonb;

alter table public.document_requests
    add column if not exists resolved_by     uuid references public.profiles (id) on delete set null,
    add column if not exists resolution_note text;

alter table public.application_documents
    add column if not exists claimed_by uuid references public.profiles (id) on delete set null,
    add column if not exists claimed_at timestamptz;

-- D3: per-requirement minimum document state for the document rule.
alter table public.program_period_requirements
    add column if not exists min_state text not null default 'verified';

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'program_period_requirements_min_state_check'
          and conrelid = 'public.program_period_requirements'::regclass
    ) then
        alter table public.program_period_requirements
            add constraint program_period_requirements_min_state_check
            check (min_state in ('verified', 'received', 'submitted'));
    end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. New tables
-- -----------------------------------------------------------------------------
-- Advisory screening rows. `screening_ref` uniquely identifies the screening
-- evidence submitted to submit_document_version(p_screening_ref) (document
-- §2.3 catalogue).
create table if not exists public.document_screening_results (
    id                  bigint generated by default as identity primary key,
    screening_ref       uuid not null default gen_random_uuid(),
    user_id             uuid not null references public.profiles (id) on delete cascade,
    application_id      bigint references public.applications (id) on delete set null,
    document_id         bigint references public.application_documents (id) on delete cascade,
    version_id          bigint references public.document_versions (id) on delete cascade,
    capture_session_id  bigint references public.document_capture_sessions (id) on delete set null,
    sha256              text,
    dimension           text not null,
    source              text not null,
    outcome             text not null,
    score               numeric(5, 4),
    indicators          jsonb,
    summary             text,
    model               text,
    raw                 jsonb,
    created_at          timestamptz not null default now(),
    constraint document_screening_results_screening_ref_key
        unique (screening_ref),
    constraint document_screening_results_dimension_check
        check (dimension in ('capture_quality', 'identification', 'duplicate', 'ocr', 'risk')),
    constraint document_screening_results_source_check
        check (source in ('client_metrics', 'vision', 'staff_review')),
    constraint document_screening_results_outcome_check
        check (length(btrim(coalesce(outcome, ''))) > 0)
);

-- Guarded constraint adds for a table created by an earlier partial run.
do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'document_screening_results_screening_ref_key'
          and conrelid = 'public.document_screening_results'::regclass
    ) then
        alter table public.document_screening_results
            add constraint document_screening_results_screening_ref_key
            unique (screening_ref);
    end if;

    if not exists (
        select 1 from pg_constraint
        where conname = 'document_screening_results_outcome_check'
          and conrelid = 'public.document_screening_results'::regclass
    ) then
        alter table public.document_screening_results
            add constraint document_screening_results_outcome_check
            check (length(btrim(coalesce(outcome, ''))) > 0);
    end if;
end;
$$;

-- Daily vision quota counter (atomic increment in document-vision).
create table if not exists public.vision_usage_daily (
    user_id     uuid not null references public.profiles (id) on delete cascade,
    usage_date  date not null default current_date,
    calls       integer not null default 0,
    bytes       bigint not null default 0,
    created_at  timestamptz not null default now(),
    updated_at  timestamptz not null default now(),
    primary key (user_id, usage_date),
    constraint vision_usage_daily_calls_check check (calls >= 0),
    constraint vision_usage_daily_bytes_check check (bytes >= 0)
);

-- D3 requirement waivers (approver-granted, mandatory reason, off by default).
create table if not exists public.document_requirement_waivers (
    id               bigint generated by default as identity primary key,
    application_id   bigint not null references public.applications (id) on delete cascade,
    period_id        bigint references public.program_periods (id) on delete set null,
    requirement_key  text not null,
    reason           text not null,
    granted_by       uuid references public.profiles (id) on delete set null,
    granted_at       timestamptz not null default now(),
    revoked_by       uuid references public.profiles (id) on delete set null,
    revoked_at       timestamptz,
    created_at       timestamptz not null default now(),
    updated_at       timestamptz not null default now(),
    constraint document_requirement_waivers_reason_check
        check (length(btrim(coalesce(reason, ''))) > 0)
);

-- One active waiver per application + requirement; revoked rows stay as history.
create unique index if not exists document_requirement_waivers_active_unique
    on public.document_requirement_waivers (application_id, requirement_key)
    where revoked_at is null;

-- -----------------------------------------------------------------------------
-- 3. Indexes
-- -----------------------------------------------------------------------------
create index if not exists document_capture_sessions_status_expires_idx
    on public.document_capture_sessions (status, expires_at);

create index if not exists document_screening_results_user_sha_idx
    on public.document_screening_results (user_id, sha256);
create index if not exists document_screening_results_document_dimension_idx
    on public.document_screening_results (document_id, version_id, dimension);
-- screening_ref is indexed by its unique constraint
-- (document_screening_results_screening_ref_key).
create index if not exists document_screening_results_application_idx
    on public.document_screening_results (application_id);

create index if not exists vision_usage_daily_usage_date_idx
    on public.vision_usage_daily (usage_date);

create index if not exists document_requirement_waivers_application_idx
    on public.document_requirement_waivers (application_id);
create index if not exists document_requirement_waivers_period_idx
    on public.document_requirement_waivers (period_id);

create index if not exists document_requests_application_type_status_idx
    on public.document_requests (application_id, document_type, status);

create index if not exists application_documents_claim_idx
    on public.application_documents (claimed_by)
    where claimed_at is not null;

-- -----------------------------------------------------------------------------
-- 4. updated_at triggers for new tables that carry updated_at
-- -----------------------------------------------------------------------------
do $$
declare
    t text;
begin
    foreach t in array array[
        'vision_usage_daily',
        'document_requirement_waivers'
    ] loop
        execute format('drop trigger if exists set_updated_at on public.%I', t);
        execute format(
            'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()',
            t
        );
    end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Row Level Security
-- -----------------------------------------------------------------------------
alter table public.document_screening_results   enable row level security;
alter table public.vision_usage_daily           enable row level security;
alter table public.document_requirement_waivers enable row level security;

-- document_screening_results: owner + staff read only; writes come from
-- definer RPCs (submit_document_version) and service_role (document-vision).
drop policy if exists document_screening_results_owner_read on public.document_screening_results;
create policy document_screening_results_owner_read on public.document_screening_results
    for select to authenticated
    using (
        user_id = auth.uid()
        or (document_id is not null and public.owns_document(document_id))
    );

drop policy if exists document_screening_results_staff_read on public.document_screening_results;
create policy document_screening_results_staff_read on public.document_screening_results
    for select to authenticated
    using (public.is_staff());

-- vision_usage_daily: no policies for anon/authenticated (service_role only).

-- document_requirement_waivers: owner + staff read; writes only via RPC.
drop policy if exists document_requirement_waivers_owner_read on public.document_requirement_waivers;
create policy document_requirement_waivers_owner_read on public.document_requirement_waivers
    for select to authenticated
    using (public.owns_application(application_id));

drop policy if exists document_requirement_waivers_staff_read on public.document_requirement_waivers;
create policy document_requirement_waivers_staff_read on public.document_requirement_waivers
    for select to authenticated
    using (public.is_staff());

-- -----------------------------------------------------------------------------
-- 6. Grants
-- -----------------------------------------------------------------------------
-- New tables are not covered by the init `grant ... on all tables` statement.
-- Read-only for authenticated (RLS-scoped); all writes go through definer
-- RPCs (submit_document_version, grant_document_waiver) or service_role.
revoke all on public.document_screening_results   from public, anon, authenticated;
revoke all on public.document_requirement_waivers from public, anon, authenticated;
grant select on public.document_screening_results   to authenticated;
grant select on public.document_requirement_waivers to authenticated;

-- No authenticated access to vision_usage_daily (quota is service-role only).
revoke all on public.vision_usage_daily from public, anon, authenticated;

-- service_role (Edge Functions: document-vision, push context reads).
grant select, insert, update on public.document_screening_results to service_role;
grant select, insert, update on public.vision_usage_daily         to service_role;
grant select on public.document_requirement_waivers               to service_role;
grant usage, select on all sequences in schema public            to service_role;
grant usage, select on all sequences in schema public            to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Settings seeds (idempotent; existing admin-edited values are preserved)
-- -----------------------------------------------------------------------------
insert into public.settings (key, value, is_public) values
    ('capture_session_minutes',             '30',    false),
    ('capture.require_server_session',      'true',  false),
    ('notify.staff_on_document_submission', 'true',  false),
    ('documents.allow_waivers',             'false', false)
on conflict (key) do nothing;

-- =============================================================================
-- End of migration 20261219140000_phase3_document_capture.sql
-- =============================================================================
