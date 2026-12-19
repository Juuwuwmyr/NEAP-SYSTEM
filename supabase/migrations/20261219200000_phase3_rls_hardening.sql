-- =============================================================================
-- E-NEAP · Phase 3 · M12 — RLS / privilege hardening (column-level grants)
--
-- !!! APPLY ONLY AFTER THE NEW SPA CALLING THE RPCs IS LIVE !!!
--   Per docs/phase3-technical-architecture.md §3.7 / §10.2 the order is:
--     M1..M11 -> deploy the SPA release that calls the RPCs -> M12 -> M13.
--   This file revokes direct table writes that the OLD SPA still performs
--   (applications workflow columns, application_documents updates, settings
--   upsert, document_verifications inserts are kept, ...). Running it before
--   the RPC-based SPA build and its service-worker cache are live makes those
--   legacy direct writes fail with 42501 (permission denied).
--   Take a manual backup before M12/M13 (§3.6).
--
-- Purpose (§5 / §5.6, option C "hybrid": triggers stay as semantic backstop):
--   * Column-level UPDATE grants: `applications` keeps UPDATE only on the
--     applicant-editable columns; workflow columns become RPC-only.
--   * Table-level UPDATE revoked on the workflow / document / release /
--     service tables.
--   * INSERT revoked on document_screening_results, notifications, the
--     workflow history tables and vision_usage_daily.
--   * RPC-only writes for profile_capabilities, settings, the program config
--     tables (M3), retention_policies (M11), scholarship_releases,
--     beneficiaries and grant_allocations (students keep SELECT on
--     beneficiaries / their own rows through RLS).
--   * No RLS policy is dropped or weakened. Where a policy allowed column
--     writes (e.g. settings_admin_all, profile_capabilities_admin_all), the
--     policy stays but the table/column grants now limit which columns can be
--     written; admin writes go through the SECURITY DEFINER RPCs.
--
-- Intentionally LEFT INTACT (still writable directly by authenticated):
--   * applications INSERT (owner draft rows) and DELETE (admin only via
--     applications_admin_all) — note §10.1 residual risk for direct DELETE.
--   * application_documents INSERT, document_versions INSERT,
--     document_security_assessments INSERT, document_requests INSERT,
--     document_capture_sessions INSERT/UPDATE (D11 pending; capture.require_
--     server_session is seeded 'true' by M6, so the server session RPCs are
--     the enforced path, but the legacy direct-capture grants stay until the
--     SPA capture flow is confirmed fully on RPCs in a later migration).
--   * profiles (own editable columns + admin all; protect_profile_fields() and
--     M11 protect_last_admin() remain the guard), applicant_profiles,
--     educational_backgrounds, family_backgrounds, parents_guardians.
--   * announcements (admin writes), activity_logs INSERT (own rows; update /
--     delete already revoked), messaging tables, push_subscriptions,
--     user_sessions, document_ocr_results, document_requirement_waivers
--     (already select-only from M6).
--   * notifications UPDATE (read_at) — the only column granted for update.
--
-- Pre-checks (read-only):
--   * Run after M11. Confirm the SPA release using lib/rpc.js is deployed and
--     the old service worker cache is gone.
--   * Functions are SECURITY DEFINER (owned by postgres); revoking grants from
--     `authenticated` does not affect RPC writes.
--
-- Idempotent: GRANT/REVOKE statements are idempotent; safe to re-run.
--
-- Rollback (§3.6):
--   grant select, insert, update, delete on all tables in schema public to authenticated;
--   revoke update, delete on public.activity_logs from anon, authenticated;
--   -- optional catalog cleanup (not required; the table-level grant above wins):
--   revoke update (school_year, semester, service_obligation_willing,
--       service_obligation_choice, declaration_name, declaration_accepted,
--       declaration_signed_at) on public.applications from authenticated;
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. applications — column-level UPDATE (wizard / declaration on own drafts)
-- -----------------------------------------------------------------------------
revoke update on public.applications from authenticated;

grant update (
    school_year,
    semester,
    service_obligation_willing,
    service_obligation_choice,
    declaration_name,
    declaration_accepted,
    declaration_signed_at
) on public.applications to authenticated;

-- Everything else on applications (status, eligibility, evaluation_remarks,
-- recommended_for_approval, forwarded_to_head, evaluated_by/at, forwarded_at,
-- remarks, reviewed_by/at, submitted_at, period_id, assigned_to/at,
-- status_changed_at, resubmitted_at, applicant_snapshot, waitlist_rank,
-- is_archived, archived_at, user_id, reference_no, application_type, essay,
-- created_at, updated_at) is now RPC-only.

-- -----------------------------------------------------------------------------
-- 2. Document workflow tables — UPDATE columns are RPC-only
-- -----------------------------------------------------------------------------
-- application_documents: all columns (students use submit_document_version;
-- staff use record_document_decision / reopen_document / receive_f2f_document).
revoke update on public.application_documents from authenticated;

-- document_versions: version_status is RPC-only (the staff update policy from
-- 20261218120000 becomes redundant; RPCs write as definer).
revoke update on public.document_versions from authenticated;

-- Verification / assessments / screening / requests: UPDATE is RPC-only.
revoke update on public.document_verifications         from authenticated;
revoke update on public.document_security_assessments  from authenticated;
revoke update on public.document_screening_results     from authenticated;
revoke update on public.document_requests              from authenticated;

-- Screening results: select-only for authenticated (re-assert M6).
revoke insert, delete on public.document_screening_results from authenticated;

-- -----------------------------------------------------------------------------
-- 3. Scholarship releases, beneficiaries, grant allocations — RPC only
--    (students keep SELECT on beneficiaries / releases through RLS)
-- -----------------------------------------------------------------------------
revoke insert, update, delete on public.scholarship_releases from authenticated;
revoke insert, update, delete on public.beneficiaries        from authenticated;
revoke insert, update, delete on public.grant_allocations    from authenticated;

-- -----------------------------------------------------------------------------
-- 4. Service obligation tables — RPC only
--    (upsert_service_activity / assign_service_participants /
--     record_service_participation)
-- -----------------------------------------------------------------------------
revoke insert, update, delete on public.service_activities    from authenticated;
revoke insert, update, delete on public.service_participations from authenticated;

-- -----------------------------------------------------------------------------
-- 5. profile_capabilities — writes only through admin_set_capabilities /
--    admin_promote_account (staff keep SELECT through profile_capabilities_staff_read)
-- -----------------------------------------------------------------------------
revoke insert, update, delete on public.profile_capabilities from authenticated;

-- -----------------------------------------------------------------------------
-- 6. settings + program config + retention register — writes only through
--    set_setting / config CRUD RPCs / admin_update_retention_policy
-- -----------------------------------------------------------------------------
revoke insert, update, delete on public.settings                    from authenticated;
revoke insert, update, delete on public.program_periods             from authenticated;
revoke insert, update, delete on public.program_period_requirements from authenticated;
revoke insert, update, delete on public.eligibility_criteria        from authenticated;
revoke insert, update, delete on public.grant_programs              from authenticated;
revoke insert, update, delete on public.grant_levels                from authenticated;
revoke insert, update, delete on public.retention_policies          from authenticated;

-- -----------------------------------------------------------------------------
-- 7. notifications — owner read + read_at only (mark_notification_read RPC or
--    direct column update); INSERT/DELETE are service-role/RPC only
-- -----------------------------------------------------------------------------
revoke insert, update, delete on public.notifications            from authenticated;
grant update (read_at) on public.notifications to authenticated;
revoke insert, update, delete on public.notification_deliveries from authenticated;

-- -----------------------------------------------------------------------------
-- 8. Workflow history tables — SELECT only
-- -----------------------------------------------------------------------------
revoke insert, update, delete on public.application_status_history from authenticated;
revoke insert, update, delete on public.application_evaluations    from authenticated;
revoke insert, update, delete on public.application_endorsements   from authenticated;
revoke insert, update, delete on public.application_decisions      from authenticated;
revoke insert, update, delete on public.application_waitlist       from authenticated;
revoke insert, update, delete on public.document_status_history    from authenticated;

-- -----------------------------------------------------------------------------
-- 9. vision_usage_daily — quota rows are service_role / Edge Function only
-- -----------------------------------------------------------------------------
revoke all on public.vision_usage_daily from anon, authenticated;

-- =============================================================================
-- Optional post-apply verification (read-only; run manually in SQL Editor):
--
--   -- column-level UPDATE privileges left for authenticated:
--   select table_name, column_name
--   from information_schema.column_privileges
--   where grantee = 'authenticated'
--     and privilege_type = 'UPDATE'
--     and table_schema = 'public'
--   order by table_name, column_name;
--
--   -- table-level write privileges left for authenticated:
--   select table_name, privilege_type
--   from information_schema.role_table_grants
--   where grantee = 'authenticated'
--     and table_schema = 'public'
--     and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
--   order by table_name, privilege_type;
-- =============================================================================
-- End of migration 20261219200000_phase3_rls_hardening.sql
-- =============================================================================
