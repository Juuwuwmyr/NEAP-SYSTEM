-- =============================================================================
-- E-NEAP · Phase 3 · M13 — Queue, timeline and report indexes
--
-- Purpose (§9.2 of docs/phase3-technical-architecture.md):
--   Adds the composite / partial indexes used by the Phase 3 staff queues,
--   applicant lists, reports and audit timeline. Additive only: no table or
--   column changes, no data changes. `create index if not exists` is used so
--   the file is safe to re-run; plain (non-CONCURRENT) builds take a brief
--   SHARE lock on each table — run in a low-traffic window (manual backup
--   before M12/M13 per §3.6).
--
-- Indexes from §9.2 that already exist (intentionally NOT duplicated):
--   * application_status_history_app_created_idx (application_id, created_at desc, id desc) — M4
--   * application_decisions_app_created_idx      (application_id, created_at desc)           — M4
--   * application_waitlist_period_rank_idx       unique (period_id, rank) where waiting      — M4
--   * document_screening_results_document_dimension_idx (document_id, version_id, dimension) — M6
--       (same columns as the §9.2 name document_screening_results_document_version_idx)
--   * notifications_user_created_idx             (user_id, created_at desc, id desc)         — M8
--   * notifications_user_unread_idx              (user_id) where read_at is null             — M8
--       (same definition as the §9.2 name notifications_unread_idx)
--
-- Pre-checks (read-only):
--   * Run after M12 (last step of the §3.7 order). All target tables/columns
--     exist from init + M4 (applications period/workflow columns),
--     M8 (notifications), M9 (beneficiaries.period_id, scholarship_releases.
--     period_id).
--
-- Rollback (§3.6):
--   drop index if exists public.service_participations_activity_status_idx;
--   drop index if exists public.activity_logs_subject_idx;
--   drop index if exists public.scholarship_releases_period_status_idx;
--   drop index if exists public.beneficiaries_period_status_idx;
--   drop index if exists public.document_verifications_document_date_desc_idx;
--   drop index if exists public.document_versions_document_version_desc_idx;
--   drop index if exists public.application_documents_queue_idx;
--   drop index if exists public.applications_user_period_idx;
--   drop index if exists public.applications_period_assigned_status_idx;
--   drop index if exists public.applications_period_status_created_idx;
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Applications: period work queues and applicant history
-- -----------------------------------------------------------------------------
-- Staff application queue for a period, newest first, active rows only.
create index if not exists applications_period_status_created_idx
    on public.applications (period_id, status, created_at desc, id desc)
    where not is_archived;

-- "Assigned to me" queue per period/status, active rows only.
create index if not exists applications_period_assigned_status_idx
    on public.applications (period_id, assigned_to, status)
    where not is_archived;

-- Applicant's applications for a period (one-active guard, re-application).
create index if not exists applications_user_period_idx
    on public.applications (user_id, period_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 2. Documents: verification queue and version / verification history
-- -----------------------------------------------------------------------------
-- Staff document queue ordered by document status and submission time.
create index if not exists application_documents_queue_idx
    on public.application_documents (document_status, submitted_at desc, id desc);

-- Latest version of a document.
create index if not exists document_versions_document_version_desc_idx
    on public.document_versions (document_id, version_number desc);

-- Latest verification of a document.
create index if not exists document_verifications_document_date_desc_idx
    on public.document_verifications (document_id, verification_date desc);

-- -----------------------------------------------------------------------------
-- 3. Grants: beneficiary and release registers by period/status
-- -----------------------------------------------------------------------------
create index if not exists beneficiaries_period_status_idx
    on public.beneficiaries (period_id, status);

create index if not exists scholarship_releases_period_status_idx
    on public.scholarship_releases (period_id, status);

-- -----------------------------------------------------------------------------
-- 4. Audit timeline and service obligation reports
-- -----------------------------------------------------------------------------
-- Entity timeline (get_entity_timeline / activity log drill-down).
create index if not exists activity_logs_subject_idx
    on public.activity_logs (subject_type, subject_id, created_at desc);

-- Participation status per service activity (reports, completion counts).
create index if not exists service_participations_activity_status_idx
    on public.service_participations (service_activity_id, status);

-- =============================================================================
-- End of migration 20261219210000_phase3_queue_indexes.sql
-- =============================================================================
