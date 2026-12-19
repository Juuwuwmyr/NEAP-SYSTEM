# E-NEAP · Phase 5 — Implementation & QA Report (Phase 3 architecture, M1–M13)

Date: 2026-12-18
Prepared for: Jumyr M. Moreno (NEAP)
Status: **implementation complete, static QA green; no database migration has been executed and no live three-role browser QA has been performed yet.**

Open decisions D1–D13 were all answered (`docs/decision-register.md`). The master prompt's Phase 5 requires, per module: identifying dependencies/tables/APIs/roles/regressions before modifying, testing the affected module before proceeding, and reporting modified files, explanations, migrations, API changes, testing results, known limitations and remaining tasks. This report is that consolidated record for the Phase 5 implementation pass.

---

## 1. What was delivered

| Layer | Delivered | Verified |
|---|---|---|
| Database migrations | 13 new SQL files (M1–M13) in `supabase/migrations/20261219*.sql` — 12,223 lines, 74 functions | Static only: dollar-quote balance, RPC-existence cross-check. **Not executed.** |
| Edge Functions | `document-vision` (vision quota + screening persistence), `push` (`notification` kind); empty `vision-probe` removed | TypeScript parse via esbuild |
| SPA data layer | `src/lib/rpc.js` (NeapError/callRpc), `src/lib/data.js` cut over to RPCs with legacy fallback on `NEAP_RPC_UNAVAILABLE`, `src/lib/notifications.js` server-backed | Production build |
| Student panel | Waitlisted state across Application/Dashboard/Tracking/Requirements/Notifications; server capture sessions in `CameraCaptureModal` | Production build + QA script |
| Staff panel | Status-gated application lifecycle actions, evaluation + decision records, waitlist promote/close, document RPC decisions/reopen/requests/waivers, capability gating, 4 new modules (Beneficiaries, Releases, Service, Reports) | Production build + QA script |
| Admin panel | Safe Users actions (capabilities editor, role promote, archive/restore, delete with typed reason, last-admin guard), Settings via `set_setting`, 5 new config pages (Periods, Requirements, Criteria, Grants, Retention) | Production build + QA script |
| UI | More bottom sheet swipe-to-dismiss (student + staff + admin mobile), nav updates, dead admin links removed | Static code review only |
| Docs | Decision register updated (all answered), audit/proposal marked resolved, this report | — |

No commits were made. The Laravel app was not modified (D8: reference/maintenance mode after data check).

---

## 2. Manual SQL run order (Jumyr runs these in the Supabase SQL Editor)

> No DDL was executed by the assistant. Take a fresh backup (Dashboard → Database → Backups, or `pg_dump`) before starting. Run each file as its own editor execution, top to bottom, in this order.

### M0 — Pre-existing pending migrations (run first if not already applied)

These files pre-date Phase 3 and are still untracked in git, so confirm they are applied before M1:

| File | Creates | Quick check |
|---|---|---|
| `20261213170000_edge_function_service_role_grants.sql` | `grant ... to service_role` on profiles, applications, documents, versions, announcements, requests, push_subscriptions | `select has_table_privilege('service_role','public.profiles','select');` → `true` |
| `20261213180000_profile_avatars.sql` | `profiles.avatar_url` column + `avatars` bucket policies | `select column_name from information_schema.columns where table_name='profiles' and column_name='avatar_url';` |
| `20261218120000_document_version_staff.sql` | policy `document_versions_staff_update` + `mark_previous_document_versions_superseded()` | `select proname from pg_proc where proname='mark_previous_document_versions_superseded';` |
| `20261218150000_message_archive_delete.sql` | `archive_conversation_for_me`, `unarchive_conversation_for_me`, `delete_conversation_for_me`, `get_conversation_messages`, `get_messaging_inbox` | `select proname from pg_proc where proname='get_messaging_inbox';` |

### M1 — Phase 3 migrations

| Step | File | Notes |
|---|---|---|
| 1 | `20261219090000_phase3_capabilities.sql` (M1) | `profile_capabilities`, `has_capability`, `profile_has_capability`, `known_capabilities`. Additive. |
| 2 | `20261219100000_phase3_application_status_waitlisted.sql` (M2) | **Run ALONE** (single `alter type ... add value 'waitlisted'`). Commit it entirely before M4/M5. Do not bundle with other statements. |
| 3 | `20261219110000_phase3_program_config.sql` (M3) | Tables `program_periods`, `program_period_requirements`, `eligibility_criteria`, `grant_programs`, `grant_levels`; `settings.is_public`; seeds one period (config flags for D3/D12), 6 eligibility criteria (income/academic thresholds intentionally blank), 10 requirements, grant programs/levels mirrored from existing settings. |
| 4 | `20261219120000_phase3_application_workflow.sql` (M4) | Additive columns on `applications` (`period_id`, `assigned_to`, `assigned_at`, `status_changed_at`, `resubmitted_at`, `applicant_snapshot`, `waitlist_rank`); tables `application_status_history`, `application_evaluations`, `application_endorsements`, `application_decisions`, `application_waitlist`, `document_status_history`; backfill from existing rows; append-only RLS. |
| 5 | `20261219130000_phase3_application_rpcs.sql` (M5) | Helpers, transition triggers (`enforce_application_transition`, extended `protect_application_fields`), 20+ lifecycle RPCs (`create_application` … `unarchive_application`), `neap_notify*`, `neap_missing_required_documents`. **After this step, direct legacy status writes that skip transitions raise `NEAP_INVALID_STATE` — deploy the SPA release in §3 immediately after M11.** |
| 6 | `20261219140000_phase3_document_capture.sql` (M6) | Capture-session columns (`expires_at`, `consumed_at`, `issued_via`), `document_screening_results`, `vision_usage_daily`, `document_requirement_waivers`, `min_state` on requirements, checklist/request/claim columns, RLS/grants incl. service_role, setting seeds. |
| 7 | `20261219150000_phase3_document_rpcs.sql` (M7) | `start_capture_session`, `submit_document_version`, `record_document_decision`, `reopen_document`, `receive_f2f_document`, `request_document`, `resolve_document_request`, `grant_document_waiver`; D3-aware redefinition of `neap_missing_required_documents`; GUC-aware `protect_document_fields`. Legacy owner policies on capture sessions kept until M12. |
| 8 | `20261219160000_phase3_notifications.sql` (M8) | `notifications`, `notification_deliveries`, `profiles.email_opt_in`; `notify`, `notify_capability`, `mark_notification_read`; `guard_notification_fields` trigger; grants incl. service_role. |
| 9 | `20261219170000_phase3_beneficiaries_grants.sql` (M9) | `beneficiaries`, `grant_allocations`, additive release columns (`beneficiary_id`, `grant_allocation_id`, `grant_level_id`, `period_id`, `claimed_at`, `cancelled_at`, `cancel_reason`), backfill from approved applications, `create_beneficiary`, `allocate_grant`, `record_grant_release`. |
| 10 | `20261219180000_phase3_service_reports.sql` (M10) | `service_activities.period_id`, `upsert_service_activity`, `assign_service_participants`, `record_service_participation`; view `v_report_applications` (security_invoker); 8 report RPCs + `get_entity_timeline`. |
| 11 | `20261219190000_phase3_admin_config_rpcs.sql` (M11) | `admin_set_capabilities`, `admin_promote_account`, `admin_archive_account`, `admin_delete_account` (2-arg delegate kept), `set_setting`, `upsert_program_period`, `upsert_period_requirement`, `upsert_eligibility_criterion`, `upsert_grant_program`, `upsert_grant_level`, `protect_last_admin` trigger; `retention_policies` table + D13 seed + `admin_update_retention_policy`. |

### 3 — Deploy Edge Functions and SPA (between M11 and M12)

```sh
# from repo root — service_role grants from M0 must be applied first
supabase functions deploy document-vision
supabase functions deploy push

# SPA (Vercel builds from supabase-app/dist)
cd supabase-app && npm ci && npm run build
```

Optional env for `document-vision`: `VISION_DAILY_QUOTA` (default 30 calls/UTC day; over limit returns HTTP 429 `NEAP_QUOTA_EXCEEDED`). `GEMINI_API_KEY` unchanged.

Because of the service worker, confirm test devices have picked up the new SPA build (hard reload / close all tabs) before running M12.

### 4 — M12 hardening (ONLY after the RPC-based SPA release is live)

| Step | File | Notes |
|---|---|---|
| 12 | `20261219200000_phase3_rls_hardening.sql` (M12) | Column-level UPDATE grants on `applications`; revokes table-level writes on workflow/document/release/service/config/history/notification tables; RPC-only writes for `profile_capabilities`, `settings`, program config, `retention_policies`, `beneficiaries`, `grant_allocations`, `scholarship_releases`. **Running this before the new SPA is live breaks the old SPA's direct writes with 42501.** No RLS policy dropped or weakened; profile/applicant/education/family/guardian writes, applications INSERT/DELETE, capture-session inserts/updates, document_verifications inserts, announcements, activity_logs inserts and messaging stay as-is. |
| 13 | `20261219210000_phase3_queue_indexes.sql` (M13) | 10 queue/composite indexes not already present. Safe anytime after M4/M6/M9/M10. |

### Post-run checks (read-only)

```sql
-- all 13 phase-3 migrations' key objects present
select count(*) as capabilities from public.profile_capabilities;                       -- table exists
select enumlabel from pg_enum e join pg_type t on t.oid=e.enumtypid
 where t.typname='application_status' order by enumsortorder;                          -- includes waitlisted (M2)
select count(*) from public.program_period_requirements;                                -- seeded requirements (M3)
select count(*) from public.eligibility_criteria;                                       -- 6 seeded criteria (M3)
select count(*) from public.retention_policies;                                         -- D13 seed (M11)
select proname from pg_proc where proname in
 ('create_application','submit_application','record_application_decision',
  'start_capture_session','submit_document_version','record_document_decision',
  'notify','notify_capability','record_grant_release','report_program_overview')
 order by 1;                                                                            -- 10 rows
```

If any step fails, stop and capture the error message before continuing; the files are additive and idempotent where possible (`if not exists`, `create or replace`), so a corrected re-run is safe except M2 (already done once it succeeds — re-running is a no-op because of `if not exists`).

---

## 3. Database changes (M1–M13)

| File | Lines | Functions | Summary |
|---|---:|---:|---|
| `20261219090000_phase3_capabilities.sql` | 249 | 3 | `profile_capabilities` + `has_capability` / `profile_has_capability` / `known_capabilities`. Admins implicitly hold all capabilities. Capabilities are gate checks inside RPCs and the SPA. |
| `20261219100000_phase3_application_status_waitlisted.sql` | 27 | 0 | Adds `waitlisted` to `public.application_status` (D1). Must run alone. |
| `20261219110000_phase3_program_config.sql` | 439 | 0 | Configurable periods, requirements, eligibility criteria, grant programs/levels. Seeds period from settings with config flags: `require_documents_verified_before_evaluation=true`, `require_documents_verified_before_decision=true`, `sod.decider_not_evaluator=true`, `sod.endorser_not_evaluator=false`, `sod.decider_not_endorser=false`, `allow_correction_after_close=false`, `allow_new_application_after_rejection=false`. Seeds 6 criteria (residency, enrollment, income, academic_standing, completeness, declaration). |
| `20261219120000_phase3_application_workflow.sql` | 558 | 0 | Separate status domains and history: application status history, evaluations, endorsements, decisions, waitlist table with rank, document status history. Backfills existing applications. Append-only RLS. |
| `20261219130000_phase3_application_rpcs.sql` | 2935 | 26 | Workflow RPCs and transition triggers. See §5 for signature list. |
| `20261219140000_phase3_document_capture.sql` | 338 | 0 | Server capture sessions (D11), screening results, daily vision quota, requirement waivers (D3), document request/checklist/claim columns. |
| `20261219150000_phase3_document_rpcs.sql` | 2143 | 13 | Document RPCs; D3-aware missing-required-documents rule (verified default, `received` allowed per requirement, waivers). |
| `20261219160000_phase3_notifications.sql` | 512 | 4 | Centralized notifications (D9): recipient rows, delivery log, read markers, capability broadcast. Dedupe keys are recipient-prefixed. |
| `20261219170000_phase3_beneficiaries_grants.sql` | 1014 | 3 | Beneficiary registry and grant allocation/release records (D7); backfill from approved applications. |
| `20261219180000_phase3_service_reports.sql` | 1529 | 11 | Service activities/participation RPCs and real-data report RPCs + reporting view (D7). |
| `20261219190000_phase3_admin_config_rpcs.sql` | 2200 | 14 | Admin account/config RPCs, `protect_last_admin` trigger, D13 `retention_policies` catalogue (no auto-purge). |
| `20261219200000_phase3_rls_hardening.sql` | 184 | 0 | Column-level grants + write revokes. Apply only after the SPA release is live. |
| `20261219210000_phase3_queue_indexes.sql` | 95 | 0 | 10 queue/composite indexes. |

---

## 4. Edge Functions

### `supabase/functions/document-vision/index.ts`
- New `reserveVisionQuota()` against `vision_usage_daily` (UTC date; `VISION_DAILY_QUOTA` env, default 30; over limit → HTTP 429 `{ error, code: 'NEAP_QUOTA_EXCEEDED' }`; fails open when the table/grants are missing; quota only consumed when `GEMINI_API_KEY` is configured).
- New `persistScreening()` inserts `document_screening_results` rows (`source: 'vision'`, dimensions `identification` / `duplicate` / `risk` / `capture_quality`) and returns `screening_ref` (UUID) when the insert succeeds.
- 9 MB `Content-Length` guard.
- Unchanged: auth, request contract, duplicate lookup, image limits, advisory-only behaviour (never writes `application_documents`, never approves/rejects; findings are never described as proof of fraud).

### `supabase/functions/push/index.ts`
- New `notification` kind: `{ kind: 'notification', notification_id }` or `{ notification_id }`. Caller must be the recipient (`user_id === auth.uid()`) or active staff/admin; otherwise 403.
- Sends to the recipient's `push_subscriptions`; best-effort updates `notifications.push_status` / `push_attempted_at` / `delivered_at` and upserts `notification_deliveries` (`onConflict: notification_id,channel`).
- Channel gate `settings['notifications.channels']`, default `in_app,push` (D9; email-ready schema only).
- Legacy call kinds and `{sent,failed,expired}` / `{skipped}` response shapes preserved.

`supabase/functions/vision-probe/` (empty directory) removed.

---

## 5. SPA changes

### 5.1 Core
- **`src/lib/rpc.js` (new)** — `NeapError` (`.code`, `.details`, `.raw`), `parseRpcError(error, context)` (strips `NEAP_<CODE>: `, parses JSON `details`, maps PostgREST `PGRST202`/`42883`/"could not find the function" to `NEAP_RPC_UNAVAILABLE`), `callRpc(fn, args)`.
- **`src/lib/data.js`** — all existing exports kept; `publicDocumentUrl` removed; application, document, notification and admin actions route through the new RPCs (legacy direct-write fallback only on `NEAP_RPC_UNAVAILABLE`). New wrappers: `acceptApplication`, `returnApplicationForCorrection`, `saveApplicationEvaluation`, `endorseApplication`, `recordApplicationDecision`, `promoteWaitlistedApplication`, `closeWaitlistedApplication`, `assignApplication`, `startCaptureSession`, `submitCapturedDocument`/`submitGalleryUpload` (private `documents` bucket upload → `submit_document_version` with token, sha256, mime, size, submission_type, screening_ref, client_metrics), `recordDocumentDecision`, `recordDocumentReceived`, `requestDocument`, `resolveDocumentRequest`, `reopenDocument(id, reason, target)`, `grantDocumentWaiver`, `setApplicationArchived`, `adminSetCapabilities`, `adminPromoteAccount`, `adminArchiveAccount`, `deleteAccountAsAdmin(profile, reason)`, `saveSetting(key, value, isPublic)`, `fetchMyNotifications`, `fetchUnreadNotificationCount`, `markNotificationRead`/`markAllNotificationsRead`, plus program-config, beneficiary, release, service, report and retention wrappers. `updateApplicationStaff` dispatches to the right lifecycle RPC; `rpcErrorMessage(error, fallback)` for UI text.
- **`src/lib/notifications.js`** — prefers server `notifications` rows (mapped to feed items `id: notification-<id>`, read markers forwarded to `mark_notification_read`); derived feed remains the fallback when the table is absent.

### 5.2 Student panel
- `Application.jsx` — waitlisted state locked with rank text.
- `Dashboard.jsx` — waitlisted labels/tone/hint/card; waitlisted counts as locked.
- `Tracking.jsx` — waitlisted step/decision.
- `Requirements.jsx` — waitlisted handled.
- `Notifications.jsx` — server notifications + mark-read.
- `CameraCaptureModal.jsx` — server-issued capture session flow (D11) with the rollback toggle `capture.require_server_session`.
- `documentVision.js`, `format.js` — screening ref plumbing and status labels.

### 5.3 Staff panel
- `useCapabilities.js` (new) — loads active `profile_capabilities` rows; admins bypass.
- `ApplicationDetail.jsx` — status-gated actions:
  - `submitted` → Accept / Return for correction (remarks required; optional requested document types)
  - `under_review` → Save evaluation (criteria checklist from `eligibility_criteria` + recommendation + findings), Endorse (latest approving evaluation), Record decision Approved / Rejected / Waitlisted (rank prefilled from `get_next_waitlist_rank`)
  - `waitlisted` → Promote / Close as rejected (mandatory remarks)
  - decisions list is read-only; capability gating `application.review`, `application.endorse`, `application.decide`, `application.assign`, `application.archive`; NEAP error codes mapped to inline messages.
- `Applications.jsx` — accept, archive/unarchive with reason modal, waitlisted badge/filter, capability-gated actions.
- `Dashboard.jsx` — waitlisted metric; no arbitrary progress percentages (status-domain counts).
- `Documents.jsx` — `record_document_decision` with version id + checklist; one-click Verified preserved; reopen flow via `reopenDocument(id, reason, 'under_verification')` gated by `document.reopen`; error mapping + refetch.
- **New modules:** `Beneficiaries.jsx` (list/filter/search; register from approved application via `create_beneficiary` gated by `beneficiary.manage`; status read-only), `Releases.jsx` (`allocate_grant`; `record_grant_release` for record/released/claimed/cancel; gated by `release.manage`), `Service.jsx` (`upsert_service_activity`, `assign_service_participants`, `record_service_participation`; gated by `service.manage`), `Reports.jsx` (overview + applications/documents/beneficiaries/releases/service/staff-performance tabs, period/filter selects, CSV export gated by `report.export`, page gated by `report.view`).

### 5.4 Admin panel
- `Users.jsx` — last-admin client guard (`isSoleActiveAdmin`, backed by the `protect_last_admin` trigger); role changes via `admin_promote_account` with required reason; archive/restore via `admin_archive_account` with reason modal; delete via `deleteAccountAsAdmin(profile, reason)` typed-reason modal; staff capability editor modal using `known_capabilities()` + `profile_capabilities` + `admin_set_capabilities`; server `NEAP_INVARIANT` surfaced.
- `Dashboard.jsx` — dead `/staff/*` links removed/replaced; waitlisted badge/card.
- `Settings.jsx` — six keys saved via `saveSetting` (`set_setting`), `config.manage` notice.
- `ConfigControls.jsx` (new) — shared tri-state / JSON controls.
- **New pages:** `Periods.jsx` (`upsert_program_period`; 15 tri-state config flags preserving unknown keys; archived periods immutable; warnings), `Requirements.jsx` (`upsert_period_requirement`; `min_state` shown read-only), `Criteria.jsx` (`upsert_eligibility_criterion`; friendly `rule.threshold` + JSON editor; blank-threshold notice), `Grants.jsx` (`upsert_grant_program` / `upsert_grant_level`), `Retention.jsx` (catalogue + `admin_update_retention_policy` for months/active/note only; "No automatic purge runs" notice).

### 5.5 Layout, routing, mobile
- `src/App.jsx` — new routes `/staff/beneficiaries`, `/staff/releases`, `/staff/service`, `/staff/reports`, `/admin/periods`, `/admin/requirements`, `/admin/criteria`, `/admin/grants`, `/admin/retention` inside existing `ProtectedRoute` shells (role routing invariant unchanged: one panel per role).
- `StaffLayout.jsx` — Beneficiaries in primary nav; Releases/Service/Reports in More.
- `AdminLayout.jsx` — primary Dashboard, Periods, Users, Announcements; More: Requirements, Criteria, Grants, Retention, Activity Logs, Settings. No `overflow-x-auto` wrapper (More dropdown not clipped).
- `MobileBottomNav.jsx` — swipe-down-to-dismiss on the More sheet: header/handle drag always; list drag only at `scrollTop === 0` downward; translation clamped ≥ 0; backdrop fades; dismiss at >25% sheet height or >0.5 px/ms flick, else 200 ms snap-back; click suppressed after >8 px drag; reduced-motion respected; Escape/backdrop/close/route-change retained. 5 student bottom items incl. More bottom sheet preserved.

### 5.6 RPC contract (called by the SPA)
35 distinct RPCs are referenced in `src/` and all resolve to `create or replace function public.<name>` in migrations (QA check A).

Application: `create_application`, `submit_application`, `accept_application`, `return_application_for_correction`, `resubmit_application`, `save_application_evaluation`, `endorse_application`, `record_application_decision`, `promote_waitlisted_application`, `close_waitlisted_application`, `assign_application`, `archive_application`, `unarchive_application`, `get_next_waitlist_rank`.

Documents: `start_capture_session`, `submit_document_version`, `record_document_decision`, `reopen_document`, `receive_f2f_document`, `request_document`, `resolve_document_request`, `grant_document_waiver`.

Notifications: `notify`, `notify_capability`, `mark_notification_read`, `neap_notify`, `neap_notify_capability`.

Beneficiaries/releases/service/reports: `create_beneficiary`, `allocate_grant`, `record_grant_release`, `upsert_service_activity`, `assign_service_participants`, `record_service_participation`, `report_applications`, `report_program_overview`, `report_document_verification`, `report_beneficiaries`, `report_releases`, `report_service`, `report_staff_performance`, `get_entity_timeline`.

Admin/config: `admin_set_capabilities`, `admin_promote_account`, `admin_archive_account`, `admin_delete_account`, `set_setting`, `upsert_program_period`, `upsert_period_requirement`, `upsert_eligibility_criterion`, `upsert_grant_program`, `upsert_grant_level`, `admin_update_retention_policy`.

Error contract: `raise exception` → `errcode P0001`, message `NEAP_<CODE>: <message>`, JSON `detail`. Codes: `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION`, `INVALID_STATE`, `PREREQUISITE`, `REMARKS_REQUIRED`, `CONFLICT`, `INVARIANT`, `DISABLED`, `QUOTA_EXCEEDED`, `INTERNAL`; client maps unavailable RPCs to `NEAP_RPC_UNAVAILABLE`.

---

## 6. Decisions D1–D13 mapping

| # | Decision | Implemented in |
|---|---|---|
| D1 | Waitlist with rank per period | M2 enum, M4 `application_waitlist` + `waitlist_rank`, M5 `record_application_decision` waitlist branch / `promote_waitlisted_application` / `close_waitlisted_application` / `get_next_waitlist_rank`; SPA staff ApplicationDetail/Applications/Dashboard + student Application/Dashboard/Tracking |
| D2 | NEAP Head = staff account with `application.decide`; admin emergency override audited | M1 capability, M5 RPC capability checks + `log_activity`, M11 admin RPCs; SPA `useCapabilities` + ApplicationDetail gating |
| D3 | Configurable document gate, default all verified; `received` option for physical; waivers off by default via approver capability + mandatory reason | M3 period flags + requirement `min_state`, M7 `neap_missing_required_documents` / `record_document_decision` / `receive_f2f_document` / `grant_document_waiver`; SPA Documents/Requirements |
| D4 | Configurable criteria seeded with six editable criteria; income/academic thresholds blank | M3 seed; M11 `upsert_eligibility_criterion`; SPA admin Criteria + staff evaluation checklist (ApplicationDetail) |
| D5 | Rejected applicants gated by open period; one active application per user per period | M5 `create_application` / `neap_period_accepting` / `allow_new_application_after_rejection` flag; SPA `createApplication`/`ensureApplication` |
| D6 | Reopen verified doc only before final decision (`document.reopen`); after decision only via approver-led reopen | M5 triggers, M7 `reopen_document`; SPA Documents reopen flow |
| D7 | Beneficiaries/Releases, then Service/Reports into SPA | M9/M10 RPCs; SPA `Beneficiaries.jsx`, `Releases.jsx`, `Service.jsx`, `Reports.jsx`; routes and nav |
| D8 | Laravel reference/maintenance mode after data check | No Laravel changes; still working; separate activity |
| D9 | In-app + push only; email-ready schema | M8 `notifications` / `notification_deliveries` / `profiles.email_opt_in`; `push` Edge Function channel gate |
| D10 | OCR dormant | `document_ocr_results` untouched; vision results stored in `document_screening_results` (advisory, quota'd) |
| D11 | Server capture sessions mandatory with rollback toggle | M6 `capture.require_server_session`; M7 `start_capture_session` / `submit_document_version`; SPA CameraCaptureModal + `documentVision.js` |
| D12 | Configurable SoD defaulting to evaluator ≠ final approver | M3 `sod.*` flags; M5 `neap_sod_enabled`; enforced in `endorse_application` / `record_application_decision`; configurable in admin Periods |
| D13 | Configurable retention policies, no auto purge | M11 `retention_policies` seeded (docs/versions 5y, verification metadata 10y, capture 24m, screening 24m, audit 5y, notifications 12m, application records 10y) + `admin_update_retention_policy`; SPA admin Retention |

---

## 7. Verification performed

| Check | Command | Result |
|---|---|---|
| SPA production build | `cd supabase-app && npm run build` | **PASS** — 351 modules transformed; `dist/assets/index-NZ9fnDNG.js` 1,714.15 kB (gzip 507.86 kB), `index-CH1Gbxca.css` 105.20 kB. Only the pre-existing chunk-size warning (>500 kB) remains; not introduced by Phase 3. |
| Static Phase 3 QA (8 checks) | `cd supabase-app && node scripts/qa-phase3.mjs` | **PASS 8/8** (details below) |
| Edge Function TypeScript parse | esbuild `transformSync(loader:'ts')` on both index.ts | **PASS** for `document-vision/index.ts` and `push/index.ts` |
| RPC call cross-check | `comm` of RPC names used in `supabase-app/src` vs functions declared in migrations | Zero missing |

`scripts/qa-phase3.mjs` checks (runnable, exits non-zero on any failure):
- **A** every `callRpc('x')` / `safeRpc('x')` / `rpc('x')` in `src` exists as `create or replace function public.x` in `supabase/migrations` — 35 distinct RPCs
- **B** `$`/`$$` dollar-quote balance per migration file — 24 files
- **C** no admin page links to `/staff/*` — 10 admin files
- **D** named imports from `lib/data` resolve to exports in `data.js` — 115 exports
- **E** `publicDocumentUrl` absent from `src`
- **F** `supabase.from('table')` targets exist in migrations — 46 tables catalogued (ignores `avatars`, `documents`, `buckets`, `profiles`, `users` storage/auth objects)
- **G** nine new routes registered in `App.jsx`
- **H** required new SPA files exist (4 staff modules, 5 admin pages, `ConfigControls`, `rpc.js`, `useCapabilities`)

### What was NOT verified (be explicit)
- **No SQL was executed.** Migrations were reviewed statically (syntax structure, function counts, dollar-quote balance) but never run against the live database. Runtime issues such as enum-transaction requirements (mitigated by M2 alone), RLS policy interactions, seed `on conflict` behaviour against existing rows, or trigger interactions with existing data are unproven until Jumyr runs them.
- **No live browser QA of the three roles.** No student/staff/admin session was exercised against the new SPA build; UI flows are verified by build + static checks only.
- **Edge Functions were not deployed and not executed.** Quota and screening persistence paths were parsed, not run.
- **Laravel app was not built or run** in this pass (no Laravel files were modified; per D8 it remains untouched).

---

## 8. Known limitations

- **M12 breaks legacy direct writes** — apply only after the RPC-based SPA is live (including service-worker refresh).
- **M5 triggers reject legacy direct status jumps** (`submitted → approved/rejected`, `incomplete → approved/rejected`, direct `verified → rejected` via old paths) with `NEAP_INVALID_STATE`; the SPA handles the new paths but any old cached SPA bundle or Laravel page still doing direct updates will get an error until it refreshes / stays in maintenance mode.
- **`min_state` is read-only in SPA** — no RPC exposes editing a requirement's `min_state` (the effective default is derived from `require_documents_verified_before_*` flags). Changing a requirement's minimum accepted state currently requires SQL.
- **No separate beneficiary-status or release claim/cancel RPCs** — beneficiaries are created via `create_beneficiary` and status is read-only in the SPA; release lifecycle transitions are done via `record_grant_release` actions (record/released/claimed/cancel). Status changes outside those actions are not exposed.
- **`report.export` is client-side CSV only** — the gate exists in the SPA; no server-side export job/audit of exported files beyond the action log.
- **Legacy release rows without `beneficiary_id`** cannot transition through `record_grant_release` (they were backfilled where an approved application matched; unmatched legacy rows need manual data check).
- **No retention purge job** — D13 catalogue and admin controls only; nothing deletes data automatically.
- **Income and academic-standing thresholds are blank** in the seeded criteria — evaluation treats threshold criteria honestly (blank = not automatically pass/fail; staff must decide with a recorded finding); NEAP must fill official thresholds in admin Criteria.
- **Staff admin desktop inline nav with 10 items** after adding config pages was not visually tested at desktop widths (no `overflow-x-auto` wrapper per UI rule).
- **Sole staff capability loading** uses `profile_capabilities` direct select (allowed by RLS); if M12 lands before SPA deploy, capability checks fail closed to non-admin = no capabilities (admins still bypass), reinforcing the deploy order.
- **Pre-existing build warning** chunk >500 kB remains.
- **Push notifications** still require the pending VAPID secrets / service_role grants (from earlier project memory) before real delivery works.

---

## 9. Remaining tasks

Phase 5 complete for the Phase 3 migration + SPA cutover. Next (P3/P4):

1. **Run the SQL in §2** (M0 checks, M1, M2 alone, M3–M11; deploy Edge + SPA; then M12, M13) and record results/post-checks.
2. **Live three-role browser QA** (P4 test matrix): student submission/doc states incl. capture-session flow, waitlisted display; staff review/evaluation/endorsement/decision/waitlist/document verification/reopen/requests/waivers/beneficiary/release/service/reports + capability gating; admin accounts/capabilities/config pages/retention; RLS negative tests; transaction failure tests; mobile viewport checks (More sheet swipe), push delivery, Laravel parity smoke.
3. **Staff notifications parity** — staff panel currently consumes server notifications via bell; verify capability broadcasts land in staff UI and push.
4. **Tracking from real history** — switch student Tracking entirely to `application_status_history`/`document_status_history` once M4 data is populated.
5. **DSAR/consent** (D13-related) and consent text on application submission.
6. **Deploy Edge Functions** with `VISION_DAILY_QUOTA` and existing VAPID/service_role prerequisites.
7. **Fill official thresholds** for income and academic standing in admin Criteria; confirm requirement `min_state` values match office policy.
8. **Laravel reference/maintenance mode** (D8) after data check: either freeze or route legacy pages to read-only per decision register.

Every phase must ship with build verification and a pass/fail report; no claim of completion without checks. No destructive migrations, no data deletion, no commits made.

---

## 10. Files created / modified in this pass

Migrations (new, 13): `supabase/migrations/20261219090000_phase3_capabilities.sql` … `20261219210000_phase3_queue_indexes.sql`.

Edge Functions (modified): `supabase/functions/document-vision/index.ts`, `supabase/functions/push/index.ts`; removed empty `supabase/functions/vision-probe/`.

SPA (new): `supabase-app/src/lib/rpc.js`, `supabase-app/src/pages/staff/useCapabilities.js`, `supabase-app/src/pages/staff/Beneficiaries.jsx`, `Releases.jsx`, `Reports.jsx`, `Service.jsx`, `supabase-app/src/components/ConfigControls.jsx`, `supabase-app/src/pages/admin/Periods.jsx`, `Requirements.jsx`, `Criteria.jsx`, `Grants.jsx`, `Retention.jsx`, `supabase-app/scripts/qa-phase3.mjs`.

SPA (modified): `src/App.jsx`, `src/components/CameraCaptureModal.jsx`, `src/components/MobileBottomNav.jsx`, `src/layouts/AdminLayout.jsx`, `src/layouts/StaffLayout.jsx`, `src/lib/data.js`, `src/lib/documentVision.js`, `src/lib/format.js`, `src/lib/notifications.js`, `src/pages/admin/Dashboard.jsx`, `Settings.jsx`, `Users.jsx`, `src/pages/staff/ApplicationDetail.jsx`, `Applications.jsx`, `Dashboard.jsx`, `Documents.jsx`, `src/pages/student/Application.jsx`, `Dashboard.jsx`, `Notifications.jsx`, `Requirements.jsx`, `Tracking.jsx`. (Other working-tree modifications visible in `git status` pre-date this Phase 3 implementation pass.)

Docs (new/modified): `docs/phase5-implementation-qa-report.md` (this file), `docs/decision-register.md` (all D1–D13 answered), `docs/system-audit-phase1.md`, `docs/workflow-reengineering-proposal.md`.
