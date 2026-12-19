# E-NEAP — Phase 3: Technical Architecture

**Date:** 2026-12-19
**Status:** Design specification for approval. Nothing in this document has been implemented, executed or deployed.
**Scope:** `supabase-app/` (React + Supabase SPA, production product), `supabase/migrations` + `supabase/functions` (PostgreSQL, RLS, triggers, RPCs, Edge Functions), Laravel/Inertia mirror at the repo root.
**Inputs:** `docs/system-audit-phase1.md` (approved findings, sections 7–8), `docs/workflow-reengineering-proposal.md` (sections 4–8), existing migrations `20261213000000_init_neap.sql` … `20261218150000_message_archive_delete.sql`, `supabase/functions/document-vision/index.ts`, `supabase/functions/push/index.ts`, `supabase-app/src/lib/{data,messaging,notifications}.js`, `app/Services/DocumentAssessmentService.php`, `app/Http/Controllers/StudentDocumentController.php`.
**Constraints honoured:** stack preserved; Laravel mirror kept working; exactly three roles (`student`, `staff`, `admin`); production DDL delivered as SQL files for manual run by Jumyr in the Supabase SQL Editor; all migrations additive/non-destructive with backfill + rollback notes; no records deleted; no mock data.

**Notation:** ✦ = new object introduced in Phase 3 · ✎ = existing object altered (additively) · `[Dn pending]` = behaviour depends on an unanswered decision and is exposed as a configuration parameter, never hard-coded.

### Decision register used in this document

The IDs follow the order of the open decisions in `docs/system-audit-phase1.md` ("Open decisions") appended to the 7 decisions of `docs/workflow-reengineering-proposal.md`.

| ID | Topic | State | Where parametrised |
|---|---|---|---|
| D1 | Waitlist | **Answered: waitlist WITH ranking** | `applications.waitlist_rank`, `application_waitlist`, `record_application_decision`, `promote_waitlisted_application`, `close_waitlisted_application` |
| D2 | Approver / capability model | pending | `profile_capabilities` backfill = today's effective powers; `settings` key `default_staff_capabilities`; period config `require_endorsement_before_decision`, `decision_remarks_required`, `auto_create_beneficiary_on_approval` |
| D3 | All-required-documents-verified rule | pending | period config `require_documents_verified_before_evaluation`, `require_documents_verified_before_decision` (defaults `false` = today's behaviour) |
| D4 | Official evaluation criteria | pending | `eligibility_criteria` (admin-configured; empty set = free-text evaluation only) |
| D5 | Rejected applicant re-apply timing | pending | `settings.reapplication_open` retained; period config `allow_new_application_after_rejection` |
| D6 | Re-verification rules | pending | `reopen_document` target parameter; period config `allow_document_reopen_after_decision` (default `false`) |
| D7 | Laravel parity scope | pending | section 10.3 |
| D8 | Laravel database (live vs reference) | pending | section 1.5 |
| D9 | Notification channels (email?) | pending | `notification_deliveries.channel`; settings `notifications.channels` (default `in_app,push`) |
| D10 | OCR scope | pending | `document_ocr_results` + `document_screening_results.dimension = 'ocr'` stay dormant |
| D11 | Capture evidence policy (server sessions mandatory now vs dual-run) | pending | settings `capture.require_server_session` (default `false` = dual-run) |
| D12 | Separation of duties | pending | period config `sod.decider_not_evaluator`, `sod.decider_not_endorser`, `sod.endorser_not_evaluator` (default `false`) |
| D13 | Retention period | pending | settings `retention.*_months` documented only; no purge job in Phase 3 |

---

## 1. Existing vs Proposed Architecture

### 1.1 As-is (verified in migrations, SPA and Edge Functions)

```mermaid
flowchart LR
    subgraph BROWSER["Browser: React 18 SPA + PWA (anon key + user JWT)"]
        SPA["Pages / lib/data.js / lib/messaging.js / lib/notifications.js"]
    end

    subgraph SUPABASE["Supabase project"]
        AUTH["Auth (GoTrue)"]
        PG["PostgREST: tables + RLS + guard triggers (is_staff, is_admin, protect_*)"]
        DB[("PostgreSQL: applications, application_documents, document_versions, document_capture_sessions, settings, activity_logs, messaging ...")]
        ST["Storage: private documents bucket, public avatars bucket"]
        RT["Realtime (messages)"]
        EF1["Edge Function document-vision (Gemini, advisory, no quota)"]
        EF2["Edge Function push (VAPID, recipients derived in function)"]
    end

    subgraph LARAVEL["Laravel 13 + Inertia mirror (separate app, DB_CONNECTION default sqlite)"]
        LAR["Controllers + DocumentAssessmentService (GD image analysis)"]
    end

    SPA -->|"reads: select * (unbounded), filters client-side"| PG
    SPA -->|"writes: sequential PostgREST update/insert calls, multi-table without transaction"| PG
    SPA -->|"rpc: next_reference_no, student_id_available, admin_delete_account, messaging_*"| PG
    SPA --> AUTH
    SPA --> ST
    SPA --> RT
    SPA -->|"invoke"| EF1
    SPA -->|"invoke after write"| EF2
    PG --> DB
    EF1 -->|"service_role reads (blocked until 20261213170000 applied)"| DB
    EF2 -->|"service_role reads + push_subscriptions"| DB
    LAR -->|"own database, own rules"| LAR
```

Confirmed in code:

- Multi-table operations are client-orchestrated: `submitCapturedDocument`/`submitGalleryUpload` insert `document_capture_sessions` directly, upload to Storage, upsert `application_documents`, insert `document_versions`, then update the session; `recordDocumentDecision` performs up to six sequential calls (document update, `document_security_assessments`, `document_verifications`, `document_versions`, `document_requests`, `activity_logs`); `recordDocumentReceived` and `updateApplicationStaff` follow the same pattern.
- Capture sessions are client-asserted (`capture_sessions_owner_insert` lets the owner insert `status='started'`); the Laravel path validates token ownership and `config('documents.capture_session_minutes')` (30 min) server-side, the SPA path does not.
- `applications.status` is a free write for `is_staff()` (`applications_staff_update`), only `protect_application_fields` restricts students.
- Grants: `grant select, insert, update, delete on all tables in schema public to authenticated` (init §9) with `revoke update, delete on public.activity_logs`. Every table-level write is stopped only by RLS.
- Vision results live inside `document_capture_sessions.integrity_check_results` JSON and never reach a structured table; `document_security_assessments` is only written by the staff path.
- Notifications are derived in the browser (`lib/notifications.js`, `localStorage` read markers).

### 1.2 Target (incremental, stack-preserving)

```mermaid
flowchart LR
    SPA["React SPA (unchanged stack): pages -> lib/data.js -> NEW lib/rpc.js"]

    subgraph POSTGREST["PostgREST"]
        READ["READS: SELECT on tables + NEW security_invoker views, RLS unchanged, keyset pagination"]
        RPC["WRITES: NEW SECURITY DEFINER RPCs (/rest/v1/rpc/*): capability check -> transition guard -> atomic writes"]
    end

    subgraph PGDB["PostgreSQL"]
        T["Existing tables (applications, application_documents, document_versions, scholarship_releases ...)"]
        N["NEW tables: program_periods, program_period_requirements, eligibility_criteria, grant_programs, grant_levels, profile_capabilities, application_status_history, application_evaluations, application_endorsements, application_decisions, application_waitlist, document_status_history, document_screening_results, vision_usage_daily, beneficiaries, grant_allocations, notifications, notification_deliveries"]
        G["Guard triggers: enforce_application_transition, protect_* (existing), guard_notification_fields, sync_archived_at"]
        AUD["activity_logs (append-only, written inside RPC transactions)"]
    end

    EFV["document-vision Edge Function: advisory, quota-limited, writes document_screening_results + vision_usage_daily via service_role"]
    EFP["push Edge Function: takes notification_id, derives recipient from notifications row, updates push_status"]
    ST["Storage: private documents bucket (unchanged path convention)"]
    LAR["Laravel mirror: unchanged for now, status depends on D8"]

    SPA -->|"SELECT / views"| READ --> T
    SPA -->|"supabase.rpc(name, args)"| RPC --> G --> T
    RPC --> N
    RPC --> AUD
    SPA -->|"upload blob"| ST
    SPA -->|"POST {application_id, document_type, sha256, image_base64}"| EFV
    EFV -->|"service_role insert (advisory only)"| N
    SPA -->|"POST {notification_id}"| EFP
    EFP -->|"service_role select/update"| N
    LAR -.->|"own DB unless D8 says single store"| LAR
```

Narrative:

1. **Where RPCs sit.** RPCs are PostgreSQL functions exposed by PostgREST at `/rest/v1/rpc/<name>`; the SPA calls them with `supabase.rpc()` using the user's JWT. They are the only write path for workflow state. A thin new client module `supabase-app/src/lib/rpc.js` wraps `supabase.rpc`, normalises errors (§4.4) and is called from `lib/data.js`, so existing exported helpers keep their signatures and pages keep working.
2. **Writes.** Each RPC is `SECURITY DEFINER`, `set search_path = public`, owned by `postgres` (created in the Supabase SQL Editor, which has `bypassrls`), starts by resolving `auth.uid()` and checking capability/ownership, validates the transition against the current row with a row lock (`select ... for update`), and writes all related rows (business table, history, audit log, notifications) in the single statement transaction PostgREST opens per request. Any raised exception rolls everything back.
3. **Reads.** Unchanged PostgREST selects with existing RLS. New reporting reads use `security_invoker` views or RPCs that re-check capability, and all large lists move to keyset pagination (§9).
4. **RLS stays as defence in depth.** Direct table updates for workflow columns are progressively removed from the `authenticated` role (§5.6) after the SPA switches to RPCs.
5. **Edge Functions keep their jobs.** `document-vision` stays advisory and gains quota/payload caps and structured persistence; `push` stays server-derived and switches from `{kind, id}` lookups to `{notification_id}`.
6. **Laravel mirror** stays running against its own database and code paths; no Laravel file is changed by Phase 3. Whether it stays dual-run or enters maintenance mode is `[D8 pending]` (see §1.5).

### 1.3 Request path matrix

| Operation class | Path | Enforcement point |
|---|---|---|
| Own profile, drafts, wizard step saves | direct PostgREST insert/update on `profiles`, `applicant_profiles`, `educational_backgrounds`, `family_backgrounds`, `parents_guardians`, `applications` (draft columns only) | existing RLS + `protect_profile_fields`, `protect_application_fields` |
| Messaging | existing RPCs (`get_or_create_direct_conversation`, `get_conversation_messages`, `mark_conversation_read`, `delete_*_for_me`, `archive_*_for_me`) | unchanged |
| Application workflow | RPCs (§4.3 A) | capability + `enforce_application_transition()` trigger |
| Document capture/decision | RPCs (§4.3 B) + Storage upload + vision Edge Function | session ownership/expiry, capability, `protect_document_fields` |
| Beneficiary / grant / service | RPCs (§4.3 C, D) | capability + check constraints |
| Admin / configuration | RPCs (§4.3 E, F) | `is_admin()` + `has_capability()` + invariants |
| Lists and reports | PostgREST views/selects and report RPCs (§9) | RLS (`is_staff()`), `report.view` |
| Vision screening call | Edge Function `document-vision` | caller JWT, ownership, quota, payload caps |

### 1.4 Edge Function integration contracts (as they exist today)

| Function | Request | Response | Notes for Phase 3 |
|---|---|---|---|
| `document-vision` (`POST`) | Bearer caller JWT; JSON `{application_id, document_type, document_label?, mime_type, image_base64, back_mime_type?, back_image_base64?, sha256, id_type_declared?}` | 200 advisory verdict `{status, source, model, confidence, checks, indicators, summary, duplicate, duplicate_count, checked_at}`; 400/401/403/404/413/500 `{error}` | Keep request/response shape. Add: quota check first (429 `{error, code:'NEAP_QUOTA_EXCEEDED'}`), insert `document_screening_results` row (service_role) and return `screening_ref` (uuid) alongside the verdict; `MAX_IMAGE_BYTES` (3,000,000) and 2-image limit unchanged; never writes `application_documents` |
| `push` (`POST`) | Bearer caller JWT (active staff/admin); JSON `{kind, id}` where kind ∈ `announcement, application, document, document_request` | `{sent, failed, expired}` or `{skipped}` | Keep legacy kinds while SPA still calls them. Add `{notification_id}` kind: load `notifications` row with service_role, recipient = `notifications.user_id` (never from request), send, then set `push_status`, `push_attempted_at`, `delivered_at` on the row. Requires `grant select, update on public.notifications` to `service_role` |

### 1.5 Laravel mirror status

`[D8 pending]` — the Laravel app defaults to its own connection (`config/database.php` default `sqlite`; `DB_CONNECTION=sqlite` in `.env.example`). Phase 3 assumes:

- **Assumption A (no schema coupling):** Laravel keeps its own database and its own controllers; Supabase migrations do not touch Laravel tables. The mirror keeps working exactly as today, unchanged.
- **Assumption B (shared database, only if D8 says so):** Laravel would be pointed at the Supabase Postgres. Then (i) `StaffController::updateStatus` (accepts any status) and `updateDocument` (F2F path) would be subject to `enforce_application_transition()` / capability checks and must be routed through the same RPCs or mirror them in Laravel services; (ii) Laravel `User` maps `users`, not `profiles`/`auth.users`, so a shared-DB deployment is a larger migration outside this document.
- RPCs never read Laravel tables; nothing in this document assumes the Laravel database is reachable.

---

## 2. Improved Database ERD

### 2.1 ER diagram (existing core tables + Phase 3 additions)

Core columns only; full column catalogue for new objects in §2.3. ✦ marks new tables, ✎ marks altered tables.

```mermaid
erDiagram
    profiles {
        uuid id PK
        text email
        text student_id_no
        user_role role
        boolean is_active
        boolean is_archived
    }
    profile_capabilities {
        bigint id PK
        uuid profile_id FK
        text capability
        uuid granted_by FK
        timestamptz granted_at
        uuid revoked_by FK
        timestamptz revoked_at
    }
    program_periods {
        bigint id PK
        text academic_year
        text semester
        timestamptz opens_at
        timestamptz closes_at
        timestamptz reapplication_opens_at
        text status
        jsonb config
    }
    program_period_requirements {
        bigint id PK
        bigint period_id FK
        text requirement_key
        submission_type submission_mode
        boolean is_required
        integer sort_order
        jsonb applicability
        boolean is_active
    }
    eligibility_criteria {
        bigint id PK
        bigint period_id FK
        text code
        text label
        text criterion_type
        jsonb rule
        boolean is_active
    }
    grant_programs {
        bigint id PK
        bigint period_id FK
        text code
        text level
        boolean is_active
    }
    grant_levels {
        bigint id PK
        bigint program_id FK
        text code
        numeric amount
        integer slots
        boolean is_active
    }
    applications {
        bigint id PK
        uuid user_id FK
        bigint period_id FK
        text reference_no
        application_status status
        eligibility_status eligibility
        uuid assigned_to FK
        uuid reviewed_by FK
        integer waitlist_rank
        boolean is_archived
    }
    application_status_history {
        bigint id PK
        bigint application_id FK
        application_status from_status
        application_status to_status
        uuid changed_by FK
        text changed_by_capability
        text remarks
        boolean is_backfilled
    }
    application_evaluations {
        bigint id PK
        bigint application_id FK
        uuid evaluator_id FK
        eligibility_status eligibility
        text recommendation
        text findings
        jsonb criteria
    }
    application_endorsements {
        bigint id PK
        bigint application_id FK
        bigint evaluation_id FK
        uuid endorsed_by FK
        text remarks
    }
    application_decisions {
        bigint id PK
        bigint application_id FK
        uuid decided_by FK
        text decision
        text remarks
        integer waitlist_rank
        bigint evaluation_id FK
    }
    application_waitlist {
        bigint id PK
        bigint application_id FK
        bigint period_id FK
        integer rank
        text status
        bigint listed_decision_id FK
        bigint resolution_decision_id FK
    }
    application_documents {
        bigint id PK
        bigint application_id FK
        document_type document_type
        submission_type submission_type
        document_status document_status
        text sha256_hash
        bigint capture_session_id FK
        integer current_version
        timestamptz locked_at
    }
    document_status_history {
        bigint id PK
        bigint document_id FK
        bigint version_id FK
        document_status from_status
        document_status to_status
        uuid changed_by FK
        text changed_by_capability
        text remarks
    }
    document_versions {
        bigint id PK
        bigint document_id FK
        integer version_number
        text file_path
        text sha256_hash
        bigint capture_session_id FK
        document_version_status version_status
    }
    document_capture_sessions {
        bigint id PK
        text token
        uuid user_id FK
        bigint application_id FK
        bigint document_id FK
        text document_type
        capture_session_status status
        timestamptz expires_at
        timestamptz consumed_at
    }
    document_screening_results {
        bigint id PK
        uuid screening_ref
        uuid user_id FK
        bigint application_id FK
        bigint document_id FK
        bigint version_id FK
        text sha256
        text dimension
        text source
        text outcome
        jsonb indicators
    }
    document_verifications {
        bigint id PK
        bigint document_id FK
        bigint version_id FK
        uuid verified_by FK
        verification_decision verification_status
        text verification_remarks
        jsonb checklist
    }
    document_requests {
        bigint id PK
        bigint application_id FK
        text document_type
        request_status status
        uuid resolved_by FK
    }
    beneficiaries {
        bigint id PK
        uuid user_id FK
        bigint application_id FK
        bigint period_id FK
        text level
        text status
        timestamptz approved_at
    }
    grant_allocations {
        bigint id PK
        bigint period_id FK
        bigint grant_level_id FK
        numeric total_amount
        text status
    }
    scholarship_releases {
        bigint id PK
        uuid user_id FK
        bigint application_id FK
        bigint beneficiary_id FK
        bigint grant_allocation_id FK
        bigint period_id FK
        text school_year
        text semester
        numeric amount
        release_status status
    }
    service_activities {
        bigint id PK
        bigint period_id FK
        text title
        date activity_date
        service_activity_status status
    }
    service_participations {
        bigint id PK
        bigint service_activity_id FK
        uuid user_id FK
        bigint application_id FK
        participation_status status
    }
    notifications {
        bigint id PK
        uuid user_id FK
        text type
        text title
        text entity_type
        bigint entity_id
        text dedupe_key
        timestamptz read_at
        text push_status
    }
    notification_deliveries {
        bigint id PK
        bigint notification_id FK
        text channel
        text status
    }

    profiles ||--o{ applications : "owns"
    profiles ||--o{ profile_capabilities : "granted"
    profiles ||--o{ notifications : "receives"
    profiles ||--o{ beneficiaries : "is"
    profiles ||--o{ service_participations : "participates"
    program_periods ||--o{ program_period_requirements : "configures"
    program_periods ||--o{ eligibility_criteria : "defines"
    program_periods ||--o{ grant_programs : "offers"
    grant_programs ||--o{ grant_levels : "tiers"
    program_periods ||--o{ applications : "enrolls"
    program_periods ||--o{ application_waitlist : "ranks"
    program_periods ||--o{ beneficiaries : "awards"
    program_periods ||--o{ grant_allocations : "funds"
    grant_levels ||--o{ grant_allocations : "priced_by"
    applications ||--o{ application_status_history : "transitions"
    applications ||--o{ application_evaluations : "evaluated_in"
    applications ||--o{ application_endorsements : "endorsed_in"
    applications ||--o{ application_decisions : "decided_in"
    applications ||--o| application_waitlist : "waitlisted_as"
    application_evaluations ||--o{ application_decisions : "relied_on"
    application_waitlist ||--o| application_decisions : "resolution"
    applications ||--o{ application_documents : "requires"
    applications ||--o{ document_requests : "requested"
    application_documents ||--o{ document_versions : "has"
    application_documents ||--o{ document_verifications : "decided_by"
    application_documents ||--o{ document_status_history : "transitions"
    application_documents ||--o{ document_screening_results : "screens"
    document_capture_sessions ||--o{ document_versions : "captures"
    applications ||--o| beneficiaries : "yields"
    beneficiaries ||--o{ scholarship_releases : "paid_to"
    grant_allocations ||--o{ scholarship_releases : "budgeted_by"
    service_activities ||--o{ service_participations : "attended"
    notifications ||--o{ notification_deliveries : "delivered_as"
```

Not shown for brevity (unchanged): `applicant_profiles`, `educational_backgrounds`, `family_backgrounds`, `parents_guardians`, `document_security_assessments`, `document_ocr_results`, `announcements`, `settings`, `activity_logs`, `push_subscriptions`, `user_sessions`, `conversations`, `conversation_participants`, `messages`, `message_reads`, `message_deletions`.

New auxiliary tables not drawn: `vision_usage_daily` ✦ (Edge Function quota counter), `settings.is_public` ✎.

### 2.2 Which table owns each stage status

| Stage / status vocabulary | Owning table & column | Written only by |
|---|---|---|
| Application lifecycle status (`draft, submitted, under_review, approved, rejected, incomplete` + new `waitlisted`) | `applications.status` (current value cache) | RPCs §4.3 A; legacy student submit via trigger during transition |
| Application status history (append-only) | `application_status_history` ✦ | `enforce_application_transition()` trigger (after every status change, RPC or not) |
| Assignment / ownership | `applications.assigned_to`, `assigned_at` ✎ | `accept_application`, `assign_application` |
| Evaluation outcome (append-only) | `application_evaluations` ✦; `applications.eligibility`, `evaluation_remarks`, `recommended_for_approval`, `evaluated_by/at` are latest-value caches | `save_application_evaluation` |
| Endorsement (append-only) | `application_endorsements` ✦; `applications.forwarded_to_head`, `forwarded_at` are legacy cache | `endorse_application` |
| Final decision (append-only) | `application_decisions` ✦; `applications.remarks`, `reviewed_by/at` are latest-decision caches | `record_application_decision`, `promote_waitlisted_application`, `close_waitlisted_application` |
| Waitlist position and lifecycle | `application_waitlist` ✦ (authoritative) + `applications.waitlist_rank` ✎ (sort cache) | same three decision RPCs |
| Document status (`submitted, under_verification, verified, for_correction, rejected`) | `application_documents.document_status` | `submit_document_version`, `record_document_decision`, `reopen_document`, `receive_f2f_document` |
| Document decision history | `document_verifications` (decision rows) + `document_status_history` ✦ (every status change incl. reopens) | `record_document_decision`, `reopen_document`, `submit_document_version` |
| Document version state | `document_versions.version_status` | `submit_document_version`, `record_document_decision`, existing `mark_previous_document_versions_superseded` trigger |
| Document request lifecycle (`requested, submitted, resolved`) | `document_requests.status` | `request_document`, `submit_document_version` (→ submitted), `resolve_document_request`, `record_document_decision` (→ resolved on verified), `receive_f2f_document` (→ resolved) |
| Advisory screening dimensions | `document_screening_results` ✦ (per-dimension, per-source) | `document-vision` Edge Function (service_role), `submit_document_version` (links + client metrics) |
| Capture session lifecycle (`started, submitted, expired, invalid`) | `document_capture_sessions.status` (+ `expires_at`, `consumed_at`) | `start_capture_session`, `submit_document_version` |
| Beneficiary lifecycle | `beneficiaries.status` | `create_beneficiary`; (withdrawal on decision reopen — Phase 4, see §10) |
| Grant release lifecycle (`scheduled, released, claimed, cancelled`) | `scholarship_releases.status` | `record_grant_release` |
| Service activity / participation status | `service_activities.status`, `service_participations.status` | §4.3 D RPCs |
| Notifications | `notifications` ✦ + `notification_deliveries` ✦ | notification helper inside RPCs/triggers; `mark_notification_read` (read only); `push` Edge Function (delivery fields) |
| Audit | `activity_logs` (append-only) | RPCs and existing client `logActivity` |

Consistency rule: cache columns on `applications` and `application_documents` remain so existing SPA screens, exports and Laravel read them unchanged; the append-only tables are the source of truth for history and reports. A nightly/on-demand verification query (documented in the migration checklist) compares caches to latest rows.

### 2.3 New object catalogue (key columns and constraints)

| Object | Key columns | Constraints / indexes |
|---|---|---|
| `profile_capabilities` ✦ | `id bigint identity pk`, `profile_id uuid not null → profiles(id) on delete cascade`, `capability text not null`, `granted_by uuid → profiles(id) on delete set null`, `granted_at timestamptz not null default now()`, `revoked_by uuid → profiles(id)`, `revoked_at timestamptz` | `unique (profile_id, capability) where revoked_at is null`; `check (capability in (…catalogue, §5.2))`; index `(profile_id) where revoked_at is null` |
| `program_periods` ✦ | `id`, `academic_year text not null`, `semester text not null`, `opens_at timestamptz`, `closes_at timestamptz`, `reapplication_opens_at timestamptz`, `status text not null default 'draft'`, `config jsonb not null default '{}'`, `created_by uuid`, `created_at`, `updated_at` | `check (status in ('draft','open','closed','archived'))`; `check (closes_at is null or opens_at is null or closes_at > opens_at)`; `unique (academic_year, semester)`; `unique index program_periods_single_open on program_periods ((true)) where status = 'open'` |
| `program_period_requirements` ✦ | `id`, `period_id → program_periods on delete cascade`, `requirement_key text not null`, `label text not null`, `submission_mode public.submission_type not null`, `is_required boolean not null default true`, `sort_order integer not null default 0`, `applicability jsonb not null default '{}'`, `instructions text`, `is_active boolean not null default true`, timestamps | `unique (period_id, requirement_key)`; `check (applicability ?& array[]::text[] or jsonb_typeof(applicability) = 'object')` simplified to `check (jsonb_typeof(applicability) = 'object')`; mode values are the existing `submission_type` enum (`camera, upload, f2f`) |
| `eligibility_criteria` ✦ | `id`, `period_id → program_periods on delete cascade`, `code text not null`, `label text not null`, `description text`, `criterion_type text not null default 'manual'`, `rule jsonb not null default '{}'`, `is_required boolean not null default false`, `sort_order integer not null default 0`, `is_active boolean not null default true`, timestamps | `unique (period_id, code)`; `check (criterion_type in ('boolean','threshold','manual'))` |
| `grant_programs` ✦ | `id`, `period_id → program_periods on delete cascade`, `code text not null`, `name text not null`, `level text not null`, `is_active boolean not null default true`, timestamps | `unique (period_id, code)`; `check (level in ('college','shs'))` |
| `grant_levels` ✦ | `id`, `program_id → grant_programs on delete cascade`, `code text not null`, `label text not null`, `amount numeric(12,2) not null`, `currency char(3) not null default 'PHP'`, `slots integer`, `sort_order integer not null default 0`, `is_active boolean not null default true`, timestamps | `unique (program_id, code)`; `check (amount >= 0)`; `check (slots is null or slots >= 0)` |
| `application_status_history` ✦ | `id`, `application_id → applications on delete cascade`, `from_status application_status`, `to_status application_status not null`, `changed_by uuid → profiles(id) on delete set null`, `changed_by_capability text`, `remarks text`, `metadata jsonb`, `is_backfilled boolean not null default false`, `created_at timestamptz not null default now()` | index `(application_id, created_at desc, id desc)`; `(to_status, created_at desc)` |
| `application_evaluations` ✦ | `id`, `application_id → applications on delete cascade`, `evaluator_id uuid`, `eligibility public.eligibility_status not null`, `recommendation text not null`, `findings text`, `criteria jsonb not null default '{}'`, `is_backfilled boolean not null default false`, `created_at` | `check (eligibility in ('eligible','ineligible'))`; `check (recommendation in ('recommend_approval','recommend_disapproval'))`; index `(application_id, created_at desc)` |
| `application_endorsements` ✦ | `id`, `application_id → applications on delete cascade`, `evaluation_id → application_evaluations on delete set null`, `endorsed_by uuid`, `remarks text`, `is_backfilled boolean not null default false`, `created_at` | index `(application_id, created_at desc)` |
| `application_decisions` ✦ | `id`, `application_id → applications on delete cascade`, `decided_by uuid`, `decision text not null`, `remarks text`, `waitlist_rank integer`, `evaluation_id → application_evaluations on delete set null`, `is_backfilled boolean not null default false`, `created_at` | `check (decision in ('approved','rejected','waitlisted'))`; `check (decision <> 'rejected' or length(btrim(coalesce(remarks,''))) > 0)`; `check (decision <> 'waitlisted' or (waitlist_rank is not null and waitlist_rank > 0))`; index `(application_id, created_at desc)` |
| `application_waitlist` ✦ | `id`, `application_id → applications on delete cascade`, `period_id → program_periods on delete set null`, `rank integer not null`, `status text not null default 'waiting'`, `listed_decision_id → application_decisions on delete set null`, `listed_at timestamptz not null default now()`, `resolved_at timestamptz`, `resolved_by uuid`, `resolution_decision_id → application_decisions on delete set null`, `resolution_reason text`, timestamps | `check (rank > 0)`; `check (status in ('waiting','promoted','closed'))`; `check (resolution_reason is null or resolution_reason in ('promoted','rejected','period_closed','withdrawn'))`; `unique (application_id) where status = 'waiting'`; `unique (period_id, rank) where status = 'waiting'` |
| `document_status_history` ✦ | `id`, `document_id → application_documents on delete cascade`, `version_id → document_versions on delete set null`, `from_status public.document_status`, `to_status public.document_status not null`, `changed_by uuid`, `changed_by_capability text`, `remarks text`, `metadata jsonb`, `is_backfilled boolean not null default false`, `created_at` | index `(document_id, created_at desc, id desc)` |
| `document_screening_results` ✦ | `id bigint identity pk`, `screening_ref uuid not null default gen_random_uuid() unique`, `user_id uuid not null`, `application_id bigint`, `document_id bigint → application_documents on delete cascade`, `version_id bigint → document_versions on delete cascade`, `capture_session_id bigint`, `sha256 text`, `dimension text not null`, `source text not null`, `outcome text not null`, `score numeric(5,4)`, `indicators jsonb`, `summary text`, `model text`, `raw jsonb`, `created_at` | `check (dimension in ('capture_quality','identification','duplicate','ocr','risk'))`; `check (source in ('client_metrics','vision','staff_review'))`; index `(user_id, sha256)`, `(document_id, version_id, dimension)`, `(screening_ref)` |
| `vision_usage_daily` ✦ | `user_id uuid`, `usage_date date`, `calls integer not null default 0`, `bytes bigint not null default 0`, `primary key (user_id, usage_date)` | written only by `document-vision` (service_role) |
| `beneficiaries` ✦ | `id`, `user_id uuid not null → profiles(id) on delete restrict`, `application_id bigint not null unique → applications(id) on delete restrict`, `period_id bigint → program_periods(id) on delete set null`, `school_year text`, `semester text`, `level text`, `status text not null default 'active'`, `approved_at timestamptz`, `created_by uuid`, `remarks text`, timestamps | `check (status in ('active','inactive','withdrawn','graduated','completed'))`; `check (level is null or level in ('college','shs'))`; `unique (user_id, period_id)`; index `(period_id, status)` |
| `grant_allocations` ✦ | `id`, `period_id → program_periods on delete restrict`, `grant_level_id → grant_levels on delete restrict`, `total_amount numeric(12,2) not null`, `currency char(3) default 'PHP'`, `status text not null default 'draft'`, `notes text`, `created_by uuid`, timestamps | `check (status in ('draft','open','closed','cancelled'))`; `check (total_amount >= 0)`; unique partial `(period_id, grant_level_id) where status in ('draft','open')` |
| `notifications` ✦ | `id bigint generated always as identity pk`, `user_id uuid not null → profiles(id) on delete cascade`, `type text not null`, `title text not null`, `body text`, `link text`, `entity_type text`, `entity_id bigint`, `data jsonb`, `dedupe_key text`, `created_by uuid`, `created_at timestamptz not null default now()`, `read_at timestamptz`, `push_status text not null default 'pending'`, `push_attempted_at timestamptz`, `delivered_at timestamptz`, `in_app boolean not null default true` | `check (push_status in ('pending','sent','skipped','failed','not_applicable'))`; `unique (user_id, dedupe_key) where dedupe_key is not null`; index `(user_id, created_at desc, id desc)`; `(user_id) where read_at is null` |
| `notification_deliveries` ✦ | `id`, `notification_id → notifications on delete cascade`, `channel text not null`, `status text not null default 'pending'`, `attempted_at timestamptz`, `delivered_at timestamptz`, `error text` | `check (channel in ('in_app','push','email'))`; `unique (notification_id, channel)`; email rows are only created when `[D9 pending]` enables channel `email` |
| `settings.is_public` ✎ | `is_public boolean not null default true` | `settings_public_read` policy changed to `using (is_public)`; all existing rows default `true`, so no behaviour change |

### 2.4 Altered existing tables (additive columns only)

| Table | Added columns ✎ | Notes |
|---|---|---|
| `applications` | `period_id bigint → program_periods(id) on delete set null`; `assigned_to uuid → profiles(id) on delete set null`; `assigned_at timestamptz`; `status_changed_at timestamptz`; `resubmitted_at timestamptz`; `applicant_snapshot jsonb`; `waitlist_rank integer` | `applicant_snapshot` written at submission: applicant/education/family/guardian blocks + requirement set and criteria version; legacy/`draft` rows fall back to live tables and get a backfilled snapshot for non-draft rows |
| `application_documents` | `claimed_by uuid`, `claimed_at timestamptz` (optional queue claim) | existing status columns unchanged |
| `document_capture_sessions` | `expires_at timestamptz`, `consumed_at timestamptz`, `issued_via text not null default 'legacy_client'` (`'rpc'` for server-issued) | legacy rows keep `expires_at null` and are never treated as server-valid |
| `document_verifications` | `checklist jsonb` | stores the staff inspection checklist from `record_document_decision(p_checklist)` |
| `document_requests` | `resolved_by uuid`, `resolution_note text` | |
| `scholarship_releases` | `beneficiary_id bigint → beneficiaries(id) on delete set null`, `grant_allocation_id bigint → grant_allocations(id) on delete set null`, `grant_level_id bigint → grant_levels(id) on delete set null`, `period_id bigint → program_periods(id) on delete set null`, `claimed_at timestamptz`, `cancelled_at timestamptz`, `cancel_reason text` | `school_year`, `semester`, `amount`, `status`, `release_date`, `notes`, `recorded_by`, `is_archived` stay as-is for Laravel and existing SPA reads |
| `service_activities` | `period_id bigint → program_periods(id) on delete set null` | backfilled from `activity_date` only when unambiguous; null allowed |
| `document_capture_sessions` RLS | no policy change in Phase 3 while `capture.require_server_session = false` `[D11 pending]` | §5.6 / §6.2 |

### 2.5 Waitlist placement — decision and justification

**Chosen: dedicated `application_waitlist` ✦ table (authoritative) + `applications.waitlist_rank` cache column + `application_decisions.waitlist_rank` snapshot.**

| Criterion | Columns on `applications` only | Separate `application_waitlist` |
|---|---|---|
| Rank uniqueness per period among *active* entries | Needs `unique (period_id, waitlist_rank) where status='waitlisted'` — works, but cannot express "rank freed once promoted/closed" without clearing the column (loses the list-time rank) | `unique (period_id, rank) where status='waiting'`; history keeps list-time rank in `application_decisions`/`application_waitlist` |
| Lifecycle (listed → promoted / closed, who, when, which decision) | Needs 4–5 extra columns on `applications` mixing workflow with waitlist metadata | Native columns: `status`, `listed_at`, `resolved_at/by`, `resolution_decision_id`, `resolution_reason` |
| Re-listing in a later period | Ambiguous on a single column set | New row; previous row stays `closed` |
| Queue query `order by rank` | Works via cache column | Works via `applications.waitlist_rank` cache, kept in sync by the decision RPCs |
| Reporting of time-to-promotion | Must be derived from audit log text | `listed_at`, `resolved_at` are structured |

No existing waitlist rows exist (invalid enum value today), so nothing to backfill; the `applications.waitlist_rank` cache starts `null` for every legacy row.

---

## 3. Database Migration Strategy

### 3.1 Naming, ordering and roadmap mapping

File naming follows existing `supabase/migrations/YYYYMMDDHHMMSS_<snake_case>.sql` (latest existing: `20261218150000_message_archive_delete.sql`). Every file is written to be re-runnable (`if not exists`, `create or replace`, `drop … if exists` before `create`), additive, and executed manually by Jumyr in the Supabase SQL Editor in the order below. Each file has a header block: purpose, pre-checks, rollback notes (mirroring the style of `20261213000000_init_neap.sql`).

| # | File | Contents | Roadmap phase |
|---|---|---|---|
| M0 | *(no file — prerequisite verification)* | Confirm `20261213170000_edge_function_service_role_grants.sql` and `20261213180000_profile_avatars.sql` are applied (read-only queries in §3.7); if not, run those two existing files first | P0 |
| M1 | `20261219090000_phase3_capabilities.sql` | `profile_capabilities` ✦, `has_capability(text)`, `profile_has_capability(uuid, text)`, `known_capabilities()`, backfill existing staff with today's full staff capability set, RLS + grants | P0 |
| M2 | `20261219100000_phase3_application_status_waitlisted.sql` | `alter type public.application_status add value if not exists 'waitlisted';` — this file and nothing else; run as its own execution (no surrounding `begin … commit`; see §3.4) | P1 |
| M3 | `20261219110000_phase3_program_config.sql` | `program_periods` ✦, `program_period_requirements` ✦, `eligibility_criteria` ✦, `grant_programs` ✦, `grant_levels` ✦, `settings.is_public` ✎ + policy update, seed default period/requirements/criteria(none)/grant levels from existing `settings` and constants, RLS + grants | P2 |
| M4 | `20261219120000_phase3_application_workflow.sql` | `applications` ✎ columns, `application_status_history` ✦, `application_evaluations` ✦, `application_endorsements` ✦, `application_decisions` ✦, `application_waitlist` ✦, `document_status_history` ✦, backfills (§3.5), indexes, RLS + grants | P1 |
| M5 | `20261219130000_phase3_application_rpcs.sql` | `log_activity()` helper, `enforce_application_transition()` + trigger, `enforce_document_transition()` + trigger (status-history writer), application RPCs (§4.3 A), grants | P0 (trigger + existing-status RPCs), P1 (waitlist RPCs) |
| M6 | `20261219140000_phase3_document_capture.sql` | `document_capture_sessions` ✎ columns, `document_screening_results` ✦, `vision_usage_daily` ✦, `document_verifications.checklist` ✎, `document_requests` ✎ columns, `application_documents` ✎ claim columns, indexes, grants (`authenticated`, `service_role`) | P1 |
| M7 | `20261219150000_phase3_document_rpcs.sql` | Document RPCs (§4.3 B), grants | P0 (`record_document_decision`, `receive_f2f_document`, `request_document`, `resolve_document_request`), P1 (capture session RPCs, `reopen_document`) |
| M8 | `20261219160000_phase3_notifications.sql` | `notifications` ✦, `notification_deliveries` ✦, `notify()` + `notify_capability()` helpers (not granted to `authenticated`), `mark_notification_read`, `guard_notification_fields()` trigger, RLS + grants, `service_role` grants for `push` | P1 |
| M9 | `20261219170000_phase3_beneficiaries_grants.sql` | `beneficiaries` ✦, `grant_allocations` ✦, `scholarship_releases` ✎ columns, backfills (§3.5), RPCs (§4.3 C), RLS + grants | P2 |
| M10 | `20261219180000_phase3_service_reports.sql` | `service_activities.period_id` ✎, service RPCs (§4.3 D), report views and aggregate RPCs (§9.3), grants | P2 |
| M11 | `20261219190000_phase3_admin_config_rpcs.sql` | `admin_set_capabilities`, `admin_promote_account`, `admin_archive_account`, guarded `admin_delete_account` (replaces existing body; same signature kept), `set_setting`, config CRUD RPCs (§4.3 E, F), `get_next_waitlist_rank`, grants | P0 (account invariants), P2 (config CRUD) |
| M12 | `20261219200000_phase3_rls_hardening.sql` | Column-level `update` grants on `applications` / `application_documents` / `document_verifications` / `document_requests` / `scholarship_releases` / `service_*` / `settings`; revoke table-level `update` on workflow tables from `authenticated`; `revoke insert` on `document_screening_results`, `notifications`, history tables, `vision_usage_daily`; tighten `settings` admin writes through `set_setting` (policy retained, grant-driven) | P2 (run only after SPA release calling RPCs is live) |
| M13 | `20261219210000_phase3_queue_indexes.sql` | Composite/queue indexes (§9.2); `document_versions (document_id, version_number desc)`; `document_verifications (document_id, verification_date desc)` | P2 |

Not in Phase 3 (explicitly deferred, separate files later): dropping or renaming any existing column/enum value (`essay`, `verification_status`, `is_verified`, `recommended_for_approval`, `forwarded_to_head`, `under_review`, `incomplete`, `renewal`, `document_ocr_results`, `verification_state`); automatic purge jobs `[D13 pending]`; removing client capture-session insert `[D11 pending]`.

### 3.2 Global rules for all Phase 3 files

- No `drop table`, `drop column`, `delete from`, `truncate`, `alter type … rename`, no type recreation. Enum changes are additions only.
- Every `create table` uses `if not exists`; every `create index` uses `if not exists`; every function is `create or replace`; every trigger is `drop trigger if exists` then `create trigger`.
- All new functions: `security definer set search_path = public`; end with `revoke all on function public.<name>(<args>) from public, anon; grant execute on function public.<name>(<args>) to authenticated;` (helpers intended only for internal/service use: `grant execute … to service_role` and `revoke … from public, anon, authenticated`). Note PostgreSQL grants `EXECUTE` to `PUBLIC` by default, so the revoke is mandatory.
- New tables get `enable row level security`, explicit policies, and explicit grants to `authenticated` (the init grant `on all tables` only covered tables existing at that time), plus `service_role` grants where an Edge Function reads/writes: `document_screening_results` (insert, select, update), `vision_usage_daily` (insert, update, select), `notifications` (select, update), `notification_deliveries` (insert, update, select), `application_documents` (select — existing), `document_versions` (existing select), `application_documents`/`document_capture_sessions` select for push context as needed.
- Backfills are idempotent: guarded with `where not exists (…)` on natural keys, or `on conflict do nothing`.
- `set_updated_at` trigger is attached to every new table that has `updated_at`.

### 3.3 Enum extension caution (M2)

- `ALTER TYPE … ADD VALUE` cannot be used in the same transaction that adds the value (the new value becomes usable only after the transaction commits). The Supabase SQL Editor executes a script in one implicit transaction in some versions, so M2 contains **only** `alter type public.application_status add value if not exists 'waitlisted';` and must be run and committed on its own before M4/M5.
- If the SQL Editor reports `unsafe use of new value "waitlisted" of enum type application_status`, commit/close M2 and verify with `select enumlabel from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'application_status';` — then run M4/M5.
- No table default, index predicate, check constraint or backfill in M3–M4 references `'waitlisted'`; only PL/pgSQL function bodies in M5/M10/M11 use it as a literal, and those are parsed at execution time, after commit.
- `submission_type` enum is reused unchanged for `program_period_requirements.submission_mode`; no new enum is created in Phase 3 (new statuses are `text` + `check` to stay extendable).

### 3.4 Backfill approach per object (inside M1, M3, M4, M9)

| Target | Source | Rule | Idempotency guard |
|---|---|---|---|
| `profile_capabilities` | `profiles where role = 'staff'` (all, including inactive/archived — history preserved) | Insert the full staff-grantable catalogue: `application.review, application.endorse, application.decide, application.assign, application.archive, document.verify, document.reopen, document.receive_f2f, document.request, beneficiary.manage, release.manage, service.manage, report.view, report.export, audit.view` with `granted_by = null`, `granted_at = now()`. This preserves today's effective powers (every staff can do everything) and invents no restriction. Admin accounts need no rows (`has_capability` returns `true` for `is_admin()`). The default set for *newly promoted* staff is `[D2 pending]` → `settings.default_staff_capabilities`. | `where not exists (select 1 from profile_capabilities pc where pc.profile_id = p.id and pc.capability = c.cap and pc.revoked_at is null)` |
| `program_periods` (default period) | `settings` keys `academic_year`, `semester`, `application_deadline` | One row: `academic_year = settings.academic_year` (note: stored value uses a non-ASCII dash `2026–2027`, copied verbatim), `semester = settings.semester`, `status = 'open'`, `opens_at = null`, `closes_at = (settings.application_deadline::date + time '23:59:59') at time zone 'Asia/Manila'` when the value parses as a date (guarded `where value ~ '^\d{4}-\d{2}-\d{2}$'`), `reapplication_opens_at = null`, `config = '{}'`. `settings.reapplication_open` remains authoritative until dates are configured. | `where not exists (select 1 from program_periods)` |
| `program_period_requirements` | Current constants in `supabase-app/src/constants/scholarship.js` (`ONLINE_REQUIREMENTS`, `PHYSICAL_REQUIREMENTS`, key lists per college/SHS) | Seed rows for the default period: online (camera): `birth_certificate, residency_cert, enrollment_cert, good_moral, parent_id, guardian_selfie`; online (upload): `landbank` with `applicability = '{"level":["college"]}'`; physical (f2f): `application_form, affidavit, photo`. `is_required = true`, `sort_order` = source order. | `on conflict (period_id, requirement_key) do nothing` |
| `eligibility_criteria` | none | No rows seeded — `[D4 pending]`: admin defines the official criteria; empty set means evaluation records use `criteria = '{}'` | n/a |
| `grant_programs` / `grant_levels` | `settings.college_benefit` (2500), `settings.shs_benefit` (2000) | Two programs `college`, `shs` for the default period, each one level `standard` with `amount` from the setting when numeric, `slots = null` (slots `[D2 pending]` / admin input) | `on conflict do nothing` |
| `applications.period_id` | default period | `update applications set period_id = <default id> where period_id is null` (also covers archived rows) | `where period_id is null` |
| `applications.status_changed_at` | `coalesce(reviewed_at, forwarded_at, evaluated_at, submitted_at, updated_at, created_at)` | copy | `where status_changed_at is null` |
| `applications.applicant_snapshot` | live `applicant_profiles`, `educational_backgrounds`, `family_backgrounds`, `parents_guardians` | For `status <> 'draft'` and `applicant_snapshot is null`: `jsonb_build_object('applicant', to_jsonb(ap), 'education', to_jsonb(eb), 'family', to_jsonb(fb), 'guardian', to_jsonb(pg), 'backfilled', true)`. Missing blocks are `null`. | `where applicant_snapshot is null and status <> 'draft'` |
| `application_status_history` | `applications` timestamps | See reconstruction table below; `is_backfilled = true`, `metadata = '{"backfilled":true}'` | per-application `not exists` guard |
| `application_evaluations` | `applications` where `evaluated_at is not null` or `eligibility <> 'pending'` | One row: `evaluator_id = evaluated_by`, `eligibility = eligibility` (skip rows still `pending`), `recommendation = case when recommended_for_approval then 'recommend_approval' else 'recommend_disapproval' end`, `findings = evaluation_remarks`, `criteria = '{}'`, `created_at = coalesce(evaluated_at, updated_at)`, `is_backfilled = true` | `not exists` guard |
| `application_endorsements` | `applications where forwarded_to_head` | `endorsed_by = coalesce(reviewed_by, evaluated_by)`, `created_at = coalesce(forwarded_at, updated_at)`, `evaluation_id` = backfilled evaluation of the same application (if any), `is_backfilled = true` | `not exists` guard |
| `application_decisions` | `applications where status in ('approved','rejected')` | `decided_by = reviewed_by`, `decision = status`, `remarks = applications.remarks`, `evaluation_id` = backfilled evaluation, `created_at = coalesce(reviewed_at, updated_at)`, `is_backfilled = true` | `not exists` guard |
| `document_status_history` | `application_documents` | One `is_backfilled` row per document: `to_status = document_status`, `from_status = null`, `changed_by = verified_by`, `created_at = coalesce(verified_at, last_assessed_at, submitted_at, updated_at)`; for documents with `current_version > 1` optionally one row per `document_versions` row (`metadata = '{"backfilled":true,"version":n}'`). `document_verifications` rows are not duplicated into history. | `not exists` guard |
| `beneficiaries` | `applications where status = 'approved'` (including archived rows; archived applications still produced scholars) | `status = 'active'`, `approved_at = coalesce(reviewed_at, updated_at)`, `created_by = null`, `remarks = 'Backfilled from approved application'`, `level = null` (filled when a criterion mapping is configured, otherwise staff confirms), `school_year`, `semester` from the application. Duplicate `(user_id, period_id)` pairs: insert first by `created_at`, skip the rest and list them in a verification query (§3.7) — no record is changed or deleted. | `on conflict do nothing` |
| `scholarship_releases` | existing rows | `period_id` = period matching `(school_year, semester)` text when exactly one matches; `beneficiary_id` = beneficiary of `(user_id, period_id)` when exactly one exists; `grant_level_id` = null. Rows that do not match remain null and are listed for manual review. | `where period_id is null` / `where beneficiary_id is null` |
| `service_activities.period_id` | `(activity_date)` inside a period window | set only when the date falls inside exactly one period `[coalesce(opens_at, '-infinity'), coalesce(closes_at, 'infinity')]` | `where period_id is null` |

**`application_status_history` reconstruction per application** (all rows `changed_by_capability = 'backfill'` when actor unknown, `is_backfilled = true`, sorted by timestamp):

| # | Condition | `from_status` → `to_status` | `changed_by` | timestamp |
|---|---|---|---|---|
| 1 | always | `null` → `draft` | `applications.user_id` | `created_at` |
| 2 | `submitted_at is not null` or `status <> 'draft'` | `draft` → `submitted` | `applications.user_id` | `coalesce(submitted_at, updated_at)` |
| 3 | `status in ('under_review','approved','rejected')` or `evaluated_at/forwarded_at/reviewed_at` present | `submitted` → `under_review` | `coalesce(evaluated_by, reviewed_by)` | `coalesce(evaluated_at, forwarded_at, submitted_at, created_at)` |
| 4 | `status = 'incomplete'` | `under_review` (or `submitted` if step 3 did not apply) → `incomplete` | null | `coalesce(reviewed_at, updated_at)` |
| 5 | `status in ('approved','rejected')` | `under_review` → `status` | `reviewed_by` | `coalesce(reviewed_at, updated_at)` |

Rows whose timestamp ties with the previous row are kept (ordering uses `created_at, id`). `remarks` for the final row is copied from `applications.remarks`; other rows leave `remarks` null. Existing `applications` columns are not modified by this backfill.

### 3.5 Constraints, unique rules and indexes created by M4/M9/M12/M13

| Rule | Definition | Failure mode on existing data |
|---|---|---|
| One active application per user per period | `create unique index applications_one_active_per_user_period on applications (user_id, period_id) where status in ('draft','submitted','under_review','incomplete') and not is_archived and period_id is not null` | If legacy duplicate active applications exist the index creation fails. M4 pre-checks and, when duplicates exist, skips creation with `raise notice 'NEAP: duplicate active applications found; resolve then re-run M4'` (wrapped in a `do $$ … end $$` that tests `not exists (duplicate)`), so the migration never blocks and never mutates data. Resolution: archive or close the extra rows manually, re-run M4. |
| One pending waitlist entry per application; unique rank per period | `unique (application_id) where status = 'waiting'`; `unique (period_id, rank) where status = 'waiting'` | No existing rows. |
| One beneficiary per application and per scholar per period | `unique (application_id)`, `unique (user_id, period_id)` | Pre-checked; duplicates skipped by `on conflict do nothing` and reported. |
| Active capability unique | `unique (profile_id, capability) where revoked_at is null` | No existing rows. |
| Only one open period | `unique index program_periods_single_open on program_periods ((true)) where status = 'open'` | Default period inserted as `'open'` only when the table is empty. |
| Decision consistency | `rejected` requires remarks; `waitlisted` requires `waitlist_rank > 0` | No existing rows. |
| One document row per type per application | `unique (application_id, document_type)` on `application_documents` (proposal R6) | **Deferred** (`[D7 related]`, see §2.4): existing data may contain duplicates; M13 creates a non-unique index and a duplicate-report query is provided in §3.7. Creation of the unique index is a separate later migration after cleanup. |
| Queue indexes | §9.2 | Index creation is safe. |

### 3.6 Rollback strategy

Rollback notes are part of each file header. Summary:

| Migration | Rollback (only if the feature must be withdrawn; never run after data exists without a backup) |
|---|---|
| M1 | `drop function public.has_capability(text); drop function public.profile_has_capability(uuid,text); drop function public.known_capabilities(); drop table public.profile_capabilities;` — no existing object changed |
| M2 | Not reversible in place (PostgreSQL cannot drop an enum value). Safe to leave in place: an unused enum label has no effect until written. Never recreate the type on a live database without a backup. |
| M3 | `drop table public.grant_levels, public.grant_programs, public.eligibility_criteria, public.program_period_requirements, public.program_periods; alter table public.settings drop column is_public;` restore previous `settings_public_read` policy text (in header) |
| M4 | Drop the 5 new workflow tables + `document_status_history`; drop added columns from `applications`/`application_documents`/`document_verifications`/`document_requests` (all nullable or defaulted). Backfilled cache columns are dropped with them; no source table data was changed by backfill |
| M5, M7, M10, M11 | Restore previous function bodies: M11 header embeds the current `admin_delete_account(uuid)` body (verbatim from `20261213120000_archive_and_delete.sql`) so it can be re-applied with `create or replace`; M5/M7 drop the new functions and the `enforce_*` triggers |
| M6 | Drop `document_screening_results`, `vision_usage_daily`; drop added columns; revoke `service_role` grants added |
| M8 | Drop `notification_deliveries`, `notifications`, the helper functions and trigger; SPA falls back to the derived feed |
| M9 | Drop `grant_allocations`, `beneficiaries`; drop added `scholarship_releases` columns (existing release rows keep their original columns untouched) |
| M12 | Restore table-level grants: `grant select, insert, update, delete on all tables in schema public to authenticated; revoke update, delete on public.activity_logs from anon, authenticated;` (as in init §9) |
| M13 | `drop index if exists` for each index named in the file |

Operational rule: before M12/M13 and before any future cleanup migration, Jumyr takes a manual backup (Supabase dashboard backup or `pg_dump` of schema `public`) and records it in the migration log. Additive migrations M1–M11 are low risk but not zero-risk (locks); run outside peak hours.

### 3.7 Manual-run checklist (Supabase SQL Editor)

**Step 0 — prerequisite verification (read-only).** Run and paste results into the change log:

```sql
-- (a) pending 2026-12-13 migrations: expect 10 rows
select table_name, privilege_type
from information_schema.role_table_grants
where grantee = 'service_role'
  and table_schema = 'public'
  and table_name in ('profiles','applications','application_documents','document_versions',
                     'announcements','document_requests','push_subscriptions')
order by table_name, privilege_type;
-- (b) avatars migration: expect 1 row and column avatar_url
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'profiles' and column_name = 'avatar_url';
select id from storage.buckets where id = 'avatars';
```

If (a) returns no rows → run `20261213170000_edge_function_service_role_grants.sql`; if (b) returns nothing → run `20261213180000_profile_avatars.sql`. Both are additive and idempotent.

**Step 1 — pre-flight inventory (read-only, before M4/M9):**

```sql
-- duplicate active applications per user+period candidates (before period_id exists: per user)
select user_id, count(*) from public.applications
where status in ('draft','submitted','under_review','incomplete') and not is_archived
group by user_id having count(*) > 1;
-- duplicate document rows per application+type
select application_id, document_type, count(*) from public.application_documents
group by 1,2 having count(*) > 1;
-- approved applications per user+school_year+semester that would collide in beneficiaries
select user_id, school_year, semester, count(*) from public.applications
where status = 'approved' group by 1,2,3 having count(*) > 1;
-- releases without an unambiguous period/beneficiary after M9 (run after M9)
select r.id, r.school_year, r.semester, r.user_id from public.scholarship_releases r
where r.period_id is null or r.beneficiary_id is null;
```

Record any rows found; they are reported, not auto-fixed.

**Step 2 — execution order.** M1 → (verify `select proname from pg_proc where proname = 'has_capability';`) → M2 (own execution, separate from everything else) → (verify `enumlabel = 'waitlisted'` exists) → M3 → M4 → M5 → M6 → M7 → M8 → M9 → M10 → M11 → **deploy SPA release that calls the RPCs** → M12 → M13.

**Step 3 — post-run verification (read-only):**

```sql
select rolname, rolbypassrls from pg_roles where rolname in ('postgres','authenticated','service_role');
select count(*) as backfilled_history from public.application_status_history where is_backfilled;
select count(*) as apps_without_history from public.applications a
where not exists (select 1 from public.application_status_history h where h.application_id = a.id);
select count(*) as staff_without_caps from public.profiles p
where p.role = 'staff' and not exists (
  select 1 from public.profile_capabilities pc where pc.profile_id = p.id and pc.revoked_at is null);
select * from public.program_periods order by id;
select * from public.program_period_requirements order by period_id, sort_order;
-- cache vs latest-row consistency
select a.id from public.applications a
left join lateral (select decision from public.application_decisions d where d.application_id = a.id
                   order by d.created_at desc, d.id desc limit 1) d on true
where a.status in ('approved','rejected') and d.decision is distinct from a.status::text;
```

**Step 4 — smoke test per role** (after SPA release, before M12): student submits a draft through `submit_application`; staff with `application.review` accepts, evaluates, endorses; approver decides; a `waitlisted` decision appears in `application_waitlist` and promotes; a document capture runs through `start_capture_session` → vision → storage → `submit_document_version` → `record_document_decision`; admin toggles a capability; check `notifications` rows and push delivery; re-run Step 3 queries.

**Step 5 — change log entry:** files run, timestamps, operator (Jumyr), verification outputs, any skipped index (e.g. duplicate active applications), backup reference.

---

## 4. API Architecture

### 4.1 Conventions

- **Names:** `<verb>_<entity>` snake_case; parameters prefixed `p_`; optional parameters have defaults so the SPA can omit them; single-row returns are the table row type (or `jsonb` where a composite is needed); set-returning functions use `returns setof`/`returns table`.
- **Identity:** every RPC resolves `v_actor := auth.uid()`; if null → `NEAP_UNAUTHENTICATED`. `SECURITY DEFINER` functions run as `postgres` (bypass RLS) so every ownership/capability check must be written explicitly inside the function.
- **Capability helper:** `public.has_capability(p_capability text) returns boolean` (stable, security definer): true when caller is an active, non-archived `admin`; otherwise true when caller is active, non-archived `staff` and has an unrevoked row in `profile_capabilities`. Owner actions (student) use `v_actor = row.user_id` plus an explicit role/active check, not a capability row.
- **Concurrency:** state-changing RPCs `select … for update` the primary row first; unique-violation exceptions are translated to `NEAP_CONFLICT`; a second concurrent decision sees the new status and fails with `NEAP_INVALID_STATE`. Functions are `volatile` (default).
- **Atomic side effects (every workflow RPC):** the business row(s), history row(s), `log_activity(...)` insert into `activity_logs` (the existing `set_activity_identity` trigger fills `user_id/user_name/user_role` from `auth.uid()`), and `notify(...)` rows for `notifications` are written in the same function invocation. Push is fanned out afterwards by the SPA calling the `push` Edge Function with the returned `notification_id` (`record_*` RPCs return the primary row; where a notification was created the id is included in `activity_logs`/returned `jsonb` only if needed — the SPA bell also polls `notifications`).
- **Audit helper:** `log_activity(p_action text, p_category text, p_description text, p_subject_type text, p_subject_id bigint, p_properties jsonb default '{}')` — internal (not granted to `authenticated`); RPCs call it directly.
- **Notification helper:** `notify(p_user_id uuid, p_type text, p_title text, p_body text default null, p_link text default null, p_entity_type text default null, p_entity_id bigint default null, p_data jsonb default null, p_dedupe_key text default null) returns bigint`; `notify_capability(p_capability text, …)` inserts one row per active, non-archived staff profile holding the capability or being admin. Both are internal (`revoke … from public, anon, authenticated; grant execute … to service_role` plus callable from other definer functions). `on conflict (user_id, dedupe_key) do nothing` (dedupe key is prefixed by `v_` recipient id inside the helper to allow `null` coalescing: `coalesce(p_dedupe_key, p_type || ':' || p_entity_type || ':' || coalesce(p_entity_id,0) || ':' || to_char(now(),'YYYYMMDDHH24MISS'))` is only used when a key is provided; without a key rows are always inserted).
- **Error format:** all validation raises use the existing PL/pgSQL error class:

```sql
raise exception using
  errcode = 'P0001',
  message = 'NEAP_REMARKS_REQUIRED: A reason is required when rejecting an application.',
  detail  = json_build_object('field', 'p_remarks', 'prerequisite', null)::text;
```

### 4.2 Error-code convention

PostgREST returns `{ code: 'P0001', message, details, hint }`. `NEAP_<CODE>` is the message prefix; `details` is a JSON object of machine-readable fields (`field`, `prerequisite`, `current_status`, `entity`).

| Code | Meaning | Typical raises | SPA presentation |
|---|---|---|---|
| `NEAP_UNAUTHENTICATED` | no session | any RPC | redirect to sign-in |
| `NEAP_FORBIDDEN` | missing capability, not owner, separation-of-duties block | capability check; SoD `[D12 pending]` | toast/banner "Your account cannot perform this action."; hide/disable action from capability state |
| `NEAP_NOT_FOUND` | row missing or not owned | lookups | refresh view + banner |
| `NEAP_VALIDATION` | invalid parameter value | enums, rank ≤ 0, bad dates | inline field error on `details.field` |
| `NEAP_INVALID_STATE` | action not allowed in current status (incl. locked document, terminal state) | transition guard | refetch entity, show "This application is now `<status>`"; close modal |
| `NEAP_PREREQUISITE` | status is right but prerequisite unmet | `details.prerequisite` ∈ `PERIOD_CLOSED, DECLARATION_MISSING, PROFILE_INCOMPLETE, DOCUMENTS_NOT_VERIFIED, EVALUATION_MISSING, ENDORSEMENT_MISSING, NOT_ELIGIBLE, SESSION_EXPIRED, SESSION_USED, DOC_LOCKED, RANK_REQUIRED, ALLOCATION_EXHAUSTED, BENEFICIARY_INACTIVE, REASON_REQUIRED` | dialog listing the unmet items; the SPA already computes the same readiness to disable buttons proactively — this is the authoritative backstop |
| `NEAP_REMARKS_REQUIRED` | mandatory free-text missing/blank | rejected decision, correction, reopen, archive reason, admin reason | inline error on the remarks field |
| `NEAP_CONFLICT` | unique/concurrent conflict | active application exists, waitlist rank taken, duplicate open request, already received, concurrent decision | refetch and show the conflicting fact (e.g. "Rank 3 is already taken; next free rank is 4") |
| `NEAP_INVARIANT` | admin safety invariant | last active admin, self-demote/self-archive/self-delete, records exist on delete | blocking modal explaining the rule and offering archive |
| `NEAP_DISABLED` | feature switched off by configuration | e.g. client capture sessions disabled `[D11 pending]` | informational banner |
| `NEAP_QUOTA_EXCEEDED` | (Edge Function only) daily vision quota reached | `document-vision` 429 | amber notice "Automatic screening limit reached; staff will review manually." |
| `NEAP_INTERNAL` | unexpected database error (SQLSTATE other than `P0001`) | anything else | generic error + retry; log to console |

SPA mapping module `supabase-app/src/lib/rpc.js` (new, Phase 3 implementation):

```js
// shape only — not implemented
export function parseRpcError(error) { /* returns { code, message, details, raw } */ }
export async function callRpc(fn, args) { /* supabase.rpc -> data | throw NeapError */ }
```

`lib/data.js` functions (`submitCapturedDocument`, `recordDocumentDecision`, `recordDocumentReceived`, `updateApplicationStaff`, `ensureApplication`, …) keep their exported names and parameter objects so the pages need minimal changes; each is re-implemented internally to call the RPC and translate `Error.code` (`rneapError.code`) for UI-specific messages (e.g. the existing `REAPPLICATION_CLOSED` code path in `ensureApplication` is retained for `NEAP_PREREQUISITE` with `prerequisite = 'REAPPLICATION_CLOSED'`).

### 4.3 RPC contracts

Columns: **RPC (params → returns)** · **Capability** · **Preconditions / transition guard** · **Atomic writes** · **Audit action · Notification**.

#### A. Application lifecycle

| RPC | Capability | Preconditions / guard | Atomic writes | Audit · Notification |
|---|---|---|---|---|
| `submit_application(p_application_id bigint) → applications` | owner (`user_id = auth.uid()`, active, not archived) | status `draft`; `declaration_accepted` and `declaration_signed_at` present; `applicant_profiles` and `educational_backgrounds` rows exist; period resolved (current `open` period when `settings` says `require_period_window = true`; default `false`, dates checked only when set — `[D5 pending]` edge cases); no other active application in the period (unique index backs this) | `applications` (`status='submitted'`, `submitted_at`, `period_id`, `applicant_snapshot`, `status_changed_at`); `application_status_history`; `notifications` (staff with `application.review`, dedupe `application:{id}:submitted:{history_id}`); `activity_logs` | `application.submitted` · staff `application.submitted` |
| `accept_application(p_application_id bigint, p_assign_to uuid default null) → applications` | `application.review` (assigning to someone else requires `application.assign`) | status `submitted`; not archived; `p_assign_to` if given is active, non-archived staff holding `application.review`; if already assigned to another and caller lacks `application.assign` → `NEAP_CONFLICT` | `applications` (`status='under_review'`, `assigned_to`, `assigned_at`, `status_changed_at`); history; `notifications` (student `application.accepted`; assignee `application.assigned` if not self); `activity_logs` | `application.accepted` · student, assignee |
| `return_application_for_correction(p_application_id bigint, p_remarks text, p_requested_document_types text[] default null) → applications` | `application.review` | status ∈ (`submitted`,`under_review`); not archived; `p_remarks` non-blank (`NEAP_REMARKS_REQUIRED`); every requested type is an active requirement key for the period (else `NEAP_VALIDATION`) | `applications` (`status='incomplete'`, `remarks`, `status_changed_at`); history (remarks); `document_requests` inserts for types without an open request (skip duplicates); `notifications` (student `application.returned_for_correction`, one per call with dedupe `application:{id}:returned:{history_id}`); `activity_logs` | `application.returned_for_correction` · student |
| `resubmit_application(p_application_id bigint) → applications` | owner | status `incomplete`; period still open **or** `program_periods.config->>'allow_correction_after_close' = 'true'` `[D5 related]` | `applications` (`status='submitted'`, `resubmitted_at`, `status_changed_at`; `remarks` retained for history, cleared from the cache after copying into the history row); history; `notifications` (staff `application.review`); `activity_logs` | `application.resubmitted` · staff |
| `save_application_evaluation(p_application_id bigint, p_eligibility text, p_recommendation text, p_findings text default null, p_criteria jsonb default '{}') → application_evaluations` | `application.review` | status `under_review`; not archived; `p_eligibility` ∈ (`eligible`,`ineligible`); `p_recommendation` ∈ (`recommend_approval`,`recommend_disapproval`); if `eligible`+`ineligible` findings blank → `NEAP_REMARKS_REQUIRED`; document rule: when `period.config->>'require_documents_verified_before_evaluation' = 'true'` `[D3 pending]` every required active requirement must be `verified` (prerequisite `DOCUMENTS_NOT_VERIFIED` with list in `details`); `p_criteria` keys must exist in `eligibility_criteria` for the period when criteria are configured `[D4 pending]` (unknown key → `NEAP_VALIDATION`) | `application_evaluations` insert; `applications` caches (`eligibility`, `evaluation_remarks`, `recommended_for_approval`, `evaluated_by`, `evaluated_at`); `notifications` (holders of `application.decide`: `application.ready_for_decision` when recommendation = `recommend_approval`, dedupe `application:{id}:eval:{evaluation_id}`); `activity_logs` | `application.evaluated` · approvers |
| `endorse_application(p_application_id bigint, p_evaluation_id bigint, p_remarks text default null) → application_endorsements` | `application.endorse` | status `under_review`; evaluation belongs to application and `recommendation='recommend_approval'` (else `NEAP_PREREQUISITE` `EVALUATION_MISSING`); documents rule as above when enabled `[D3 pending]`; SoD `sod.endorser_not_evaluator` → `NEAP_FORBIDDEN` `[D12 pending]` | `application_endorsements` insert; `applications` (`forwarded_to_head=true`, `forwarded_at`); `notifications` (holders of `application.decide`); `activity_logs` | `application.endorsed` · approvers |
| `record_application_decision(p_application_id bigint, p_decision text, p_remarks text default null, p_waitlist_rank integer default null, p_evaluation_id bigint default null) → application_decisions` | `application.decide` | status `under_review`; not archived; `p_decision` ∈ (`approved`,`rejected`,`waitlisted`); rejected: remarks mandatory (check + `NEAP_REMARKS_REQUIRED`); approved/waitlisted: remarks mandatory iff `period.config->>'decision_remarks_required' = 'true'` `[D2 pending]`; approval requires latest evaluation `eligible` when an evaluation exists and always requires `eligibility <> 'ineligible'` (prerequisite `NOT_ELIGIBLE`); `require_evaluation_before_decision='true'` → an evaluation must exist `[D2/D4 pending]`; `require_endorsement_before_decision='true'` → an endorsement must exist `[D2 pending]`; `require_documents_verified_before_decision='true'` → doc rule `[D3 pending]`; SoD flags `sod.decider_not_evaluator`, `sod.decider_not_endorser` → `NEAP_FORBIDDEN` `[D12 pending]`; `waitlisted`: `p_waitlist_rank` required > 0 (`NEAP_VALIDATION`), rank free among `waiting` entries of the application's period (`NEAP_CONFLICT`, `details.next_rank` from `get_next_waitlist_rank`); approved/rejected: `waitlist_rank` forced null | `application_decisions` insert; `applications` (`status`, `remarks`, `reviewed_by`, `reviewed_at`, `waitlist_rank`, `status_changed_at`); for `waitlisted`: `application_waitlist` insert (`waiting`, rank, `listed_decision_id`); `application_status_history` (also written by trigger); `notifications` (student `application.decision.approved`/`.rejected`/`.waitlisted`, dedupe `application:{id}:decision:{decision_id}`); `activity_logs` | `application.decided` · student |
| `promote_waitlisted_application(p_application_id bigint, p_remarks text default null) → application_decisions` | `application.decide` | status `waitlisted`; `application_waitlist` row `waiting`; remarks rule as above `[D2 pending]`; SoD flags `[D12 pending]`; optional doc rule `[D3 pending]` | new `application_decisions` row (`approved`); `applications` (`status='approved'`, `reviewed_by/at`, `waitlist_rank=null`, `status_changed_at`); `application_waitlist` (`promoted`, `resolved_at/by`, `resolution_decision_id`, `resolution_reason='promoted'`); history; `notifications` (student `application.waitlist_promoted`); `activity_logs` | `application.waitlist_promoted` · student |
| `close_waitlisted_application(p_application_id bigint, p_remarks text, p_reason text default 'rejected') → application_decisions` | `application.decide` | status `waitlisted`; waitlist row `waiting`; `p_reason` ∈ (`rejected`,`period_closed`,`withdrawn`); remarks mandatory when reason = `rejected` | new decision row (`rejected`); `applications` (`status='rejected'`, `remarks`, `reviewed_by/at`, `waitlist_rank=null`); `application_waitlist` (`closed`, `resolution_reason=p_reason`); history; `notifications` (student `application.decision.rejected`); `activity_logs` | `application.waitlist_closed` · student |
| `assign_application(p_application_id bigint, p_assignee uuid, p_remarks text default null) → applications` | `application.assign` (or `application.review` when `p_assignee = auth.uid()`) | status ∈ (`submitted`,`under_review`); not archived; assignee active, non-archived staff holding `application.review` | `applications` (`assigned_to`, `assigned_at`, `status` → `under_review` if it was `submitted`, `status_changed_at`); history only if status changed; `notifications` (assignee `application.assigned`, dedupe per assignment); `activity_logs` | `application.assigned` · assignee |
| `archive_application(p_application_id bigint, p_reason text) → applications` and `unarchive_application(p_application_id bigint, p_reason text) → applications` | `application.archive` | reason non-blank; `archive` requires `is_archived = false`; `unarchive` requires `is_archived = true`; status is never changed | `applications.is_archived` (existing `sync_archived_at` trigger maintains `archived_at`); `activity_logs` (reason in `properties`) | `application.archived` / `application.restored` · none |
| `assign_application` / `archive_application` also apply to documents? | — | Documents are not archived individually; document hard-delete stays admin-only direct table grant (unchanged) | — | — |

#### B. Documents

| RPC | Capability | Preconditions / guard | Atomic writes | Audit · Notification |
|---|---|---|---|---|
| `start_capture_session(p_application_id bigint, p_document_type text, p_device jsonb default null) → jsonb` (`{session_id, token, expires_at}`) | owner | application owned by caller, not archived, status ∈ (`draft`,`submitted`,`incomplete`,`under_review`); document_type is a `document_type` enum label and an active requirement with `submission_mode ∈ ('camera','upload')` for the application's period (else `NEAP_VALIDATION`); existing document row not `verified`/locked (else `NEAP_PREREQUISITE` `DOC_LOCKED`); previous `started` sessions of the same user+type are marked `expired` | `document_capture_sessions` insert (`token = encode(gen_random_bytes(24),'hex')`, `status='started'`, `capture_started_at=now()`, `expires_at = now() + make_interval(mins => (select coalesce(nullif(value, ''), '30')::int from settings where key = 'capture_session_minutes'))` (see note), `issued_via='rpc'`); `activity_logs` | `document.capture_session_started` · none |
| `submit_document_version(p_session_token text, p_application_id bigint, p_document_type text, p_file_path text, p_sha256 text, p_file_type text, p_file_size bigint, p_original_filename text default null, p_submission_type public.submission_type default 'camera', p_screening_ref uuid default null, p_client_metrics jsonb default null) → application_documents` | owner | session row locked `for update`: `user_id = auth.uid()`, `status='started'` (else `NEAP_PREREQUISITE` `SESSION_USED`), `expires_at > now()` (else set `expired`, raise `SESSION_EXPIRED`), `issued_via='rpc'` when `settings['capture.require_server_session']='true'` `[D11 pending]`; application owned, not archived, status ∈ (`draft`,`submitted`,`incomplete`,`under_review`); existing document not `verified`/locked unless its status ∈ (`for_correction`,`rejected`) or application is `draft`; `p_file_path` starts with `auth.uid() || '/' || p_application_id || '/' || p_document_type || '/'`; `p_file_type` ∈ (`image/jpeg`,`image/png`,`image/webp`,`application/pdf`); `p_file_size` ≤ 15728640; `p_sha256` matches `^[a-f0-9]{64}$`; if `p_screening_ref` given: row exists with same `user_id` and `sha256` and not yet linked | `document_capture_sessions` (`status='submitted'`, `capture_submitted_at`, `consumed_at=now()`, `document_id`); `application_documents` insert or update (file fields, `sha256_hash`, `submission_type`, `capture_session_id`, `submitted_at`, `current_version`+1, `document_status='submitted'`, `verification_status='pending'`, `is_verified=false`, `locked_at=null`, `remarks=null`, `last_assessed_at=now()`); `document_versions` insert (existing trigger supersedes older versions); `document_screening_results` link (`document_id`, `version_id`, `capture_session_id`) + one `capture_quality` row from `p_client_metrics` (`source='client_metrics'`); `document_security_assessments` advisory row (`assessment_method='vision'` when linked screening present, else `'client_capture'`); `document_requests` open rows for the type → `submitted`; `document_status_history`; `activity_logs` | `document.version_submitted` · staff with `document.verify` when `settings['notify.staff_on_document_submission']='true'` (default `true`), dedupe `document:{id}:v{version}:submitted` |
| `record_document_decision(p_document_id bigint, p_decision text, p_remarks text default null, p_version_id bigint default null, p_checklist jsonb default null) → document_verifications` | `document.verify` | document locked `for update`, parent application not archived and status <> `draft` (prerequisite `DOC_IN_DRAFT`); `locked_at is null` and `document_status <> 'verified'` (else `NEAP_INVALID_STATE`, detail `use reopen_document`); `p_decision` ∈ (`verified`,`for_correction`,`rejected`,`investigation`); remarks mandatory for `for_correction`, `rejected`, `investigation`; `p_version_id` defaults to the version with `version_number = current_version`, must belong to the document | `application_documents` (`document_status` mapping verified→`verified`, for_correction→`for_correction`, rejected→`rejected`, investigation→`under_verification`; `verification_status`, `is_verified`, `verified_by`, `verified_at`, `locked_at = now()` iff verified, `remarks`, `last_assessed_at`); `document_verifications` insert (`version_id`, `verification_status`, `verification_remarks`, `verified_by`, `checklist`); `document_versions` (`version_status` for the decided version, older versions `superseded`); on `verified`: open `document_requests` for that application+type → `resolved`, `resolved_at`, `resolved_by`; `document_security_assessments` (`assessment_method='staff_review'`); `document_status_history`; `notifications` (student `document.verified` / `document.for_correction` / `document.rejected` / `document.under_investigation`, dedupe `docver:{verification_id}`); `activity_logs` | `document.decision_recorded` · student |
| `reopen_document(p_document_id bigint, p_reason text, p_target text default 'under_verification') → application_documents` | `document.reopen` | document `for update`; `document_status='verified'` or `locked_at is not null`; reason non-blank; parent application status ∈ (`submitted`,`incomplete`,`under_review`) **or** `period.config->>'allow_document_reopen_after_decision'='true'` `[D6 pending]` (else `NEAP_INVALID_STATE`); `p_target` ∈ (`under_verification`,`for_correction`) | `application_documents` (`document_status = p_target`, `locked_at=null`, `is_verified=false`, `verification_status='pending'`, `verified_by=null`, `verified_at=null`, `remarks = p_reason` when `for_correction`); `document_status_history` (from verified → target, remarks = reason); `notifications` (student `document.reopened` when target = `for_correction`); `activity_logs` | `document.reopened` · student (conditional) |
| `receive_f2f_document(p_application_id bigint, p_document_type text, p_remarks text default null) → application_documents` | `document.receive_f2f` | application exists, not archived, status ∈ (`submitted`,`incomplete`,`under_review`); requirement row for the type with `submission_mode='f2f'` in the period (else `NEAP_PREREQUISITE` `CONFIG` or `NEAP_VALIDATION`); existing row for type: none, or `submission_type='f2f'` with `received_at is null`, or `document_status ∈ ('for_correction','rejected')`; a row with `file_path` (online submission) → `NEAP_CONFLICT`; already received → `NEAP_CONFLICT` | `application_documents` insert/update (`submission_type='f2f'`, `received_at`, `received_by`, `submitted_at`, `document_status='submitted'`, `verification_status='pending'`); open `document_requests` for type → `resolved` (`resolved_by`, `resolution_note`); `document_status_history`; `notifications` (student `document.received_f2f`); `activity_logs` | `document.received_f2f` · student |
| `request_document(p_application_id bigint, p_document_type text, p_message text) → document_requests` | `document.request` | application not archived, status ∈ (`submitted`,`under_review`,`incomplete`); message non-blank; type is an active requirement key for the period; no open (`requested`) request for the same application+type (else `NEAP_CONFLICT`) | `document_requests` insert (`requested_by = auth.uid()`, `status='requested'`); `notifications` (student `document.requested`, dedupe `docreq:{id}:requested`); `activity_logs` | `document.requested` · student |
| `resolve_document_request(p_request_id bigint, p_resolution_note text default null) → document_requests` | `document.request` or `document.verify` | request `for update`; `status ∈ ('requested','submitted')` (else `NEAP_INVALID_STATE`) | `document_requests` (`status='resolved'`, `resolved_at`, `resolved_by`, `resolution_note`); `activity_logs` | `document.request_resolved` · none |

> Note on session lifetime: `expires_at` is computed from a setting row `capture_session_minutes` (seeded `'30'`, matching Laravel `config/documents.php` default). It is read by the RPC from `settings` (admin-editable through `set_setting`), not from the request.

#### C. Beneficiaries and grants

| RPC | Capability | Preconditions / guard | Atomic writes | Audit · Notification |
|---|---|---|---|---|
| `create_beneficiary(p_application_id bigint, p_level text default null, p_remarks text default null) → beneficiaries` | `beneficiary.manage` | application `for update`; `status='approved'` and not archived; no beneficiary for the application (`NEAP_CONFLICT`); `p_level` ∈ (`college`,`shs`) or null; if `unique (user_id, period_id)` collides → `NEAP_CONFLICT` with existing beneficiary id | `beneficiaries` insert (`user_id`, `application_id`, `period_id` from application, `school_year`, `semester`, `level`, `status='active'`, `approved_at = coalesce(reviewed_at, now())`, `created_by`); `notifications` (student `beneficiary.registered`); `activity_logs` | `beneficiary.created` · student |
| `allocate_grant(p_period_id bigint, p_grant_level_id bigint, p_total_amount numeric, p_status text default 'open', p_notes text default null, p_allocation_id bigint default null) → grant_allocations` | `release.manage` | period not `archived`; level belongs to a program of that period; `p_total_amount >= 0`; new row: no other `draft`/`open` allocation for the same period+level (`NEAP_CONFLICT`); update: allocation `for update`, status ∈ (`draft`,`open`), new status ∈ (`draft`,`open`,`closed`,`cancelled`) with only `draft→open`, `open→closed/cancelled`, `draft→cancelled`; `total_amount` cannot drop below the sum of non-cancelled releases charged to the allocation (`NEAP_PREREQUISITE` `ALLOCATION_BELOW_RELEASES`); closed/cancelled rows are immutable | `grant_allocations` insert/update; `activity_logs` | `grant.allocated` · none |
| `record_grant_release(p_beneficiary_id bigint, p_grant_allocation_id bigint default null, p_amount numeric default null, p_status text default 'scheduled', p_release_date date default null, p_notes text default null, p_release_id bigint default null) → scholarship_releases` | `release.manage` | beneficiary `for update`, `status='active'` (else `NEAP_PREREQUISITE` `BENEFICIARY_INACTIVE`); allocation, if given: same period, its `grant_level` matches beneficiary level, `status='open'`; `p_amount` defaults to the allocation's level `amount`, else `grant_levels.amount` for the beneficiary level/program, else `NEAP_VALIDATION`; new release: remaining allocation ≥ amount (`ALLOCATION_EXHAUSTED`); update: transition table `scheduled→released/cancelled`, `released→claimed/cancelled`, `claimed` terminal; `cancelled` requires `p_notes` (becomes `cancel_reason`); `p_status` must be a valid next status | `scholarship_releases` insert/update (`user_id`, `application_id`, `beneficiary_id`, `grant_allocation_id`, `grant_level_id`, `period_id`, `school_year`, `semester`, `amount`, `status`, `release_date`, `recorded_by`, `notes`, `claimed_at`, `cancelled_at`, `cancel_reason`); `notifications` (student `grant.release_scheduled` / `.released` / `.claimed`, dedupe `release:{id}:{status}`); `activity_logs` | `grant.release_recorded` · student |

#### D. Service obligations

| RPC | Capability | Preconditions / guard | Atomic writes | Audit · Notification |
|---|---|---|---|---|
| `upsert_service_activity(p_activity_id bigint default null, p_title text, p_description text default null, p_location text default null, p_activity_date date default null, p_obligation_type text default null, p_status text default 'planned', p_period_id bigint default null) → service_activities` | `service.manage` | title non-blank; status ∈ (`planned`,`ongoing`,`completed`,`cancelled`); transitions: `planned→ongoing/completed/cancelled`, `ongoing→completed/cancelled`, terminal `completed`/`cancelled` (edit only descriptive fields, not status); period, if given, not archived | `service_activities` insert/update; `activity_logs` | `service.activity_saved` · none |
| `assign_service_participants(p_activity_id bigint, p_user_ids uuid[], p_application_ids bigint[] default null) → setof service_participations` | `service.manage` | activity `for update`, status ∈ (`planned`,`ongoing`); each user is an active, non-archived `student` profile; if `period.config->>'service_require_approved_beneficiary'='true'` `[D2 pending]` the user must have an active beneficiary; existing `(service_activity_id, user_id)` rows are skipped (existing unique constraint) | `service_participations` inserts (`assigned`, `application_id` matched by parallel array or the user's latest approved application); `notifications` (each student `service.assigned`, dedupe `participation:{id}:assigned`); `activity_logs` | `service.participants_assigned` · students |
| `record_service_participation(p_participation_id bigint, p_status text, p_remarks text default null) → service_participations` | `service.manage` | row `for update`; transitions `assigned→attended/absent`, `attended→completed/absent`; `completed`/`absent` terminal; remarks mandatory for `absent` | `service_participations` (`status`, `remarks`, `verified_by`, `verified_at` on `completed`); `notifications` (student `service.participation_recorded`, dedupe `participation:{id}:{status}`); `activity_logs` | `service.participation_updated` · student |

#### E. Notifications

| RPC | Capability | Preconditions / guard | Atomic writes | Audit · Notification |
|---|---|---|---|---|
| `mark_notification_read(p_notification_id bigint default null, p_all boolean default false, p_through_id bigint default null) → integer` | any authenticated user, own rows only | rows filtered `user_id = auth.uid()` and `read_at is null`; `p_all=true` updates all own unread; `p_notification_id` updates one; returns affected count | `notifications.read_at = now()` (only column writable by owner; enforced by `guard_notification_fields()` and column grant) | none (avoids audit noise) |

#### F. Admin, accounts and configuration

| RPC | Capability | Preconditions / guard | Atomic writes | Audit · Notification |
|---|---|---|---|---|
| `admin_set_capabilities(p_profile_id uuid, p_capabilities text[], p_reason text) → setof profile_capabilities` | `account.manage` + `is_admin()` | profile exists, `role in ('staff','admin')` (student → `NEAP_VALIDATION`); every element in `known_capabilities()`; reason non-blank; admin accounts: storing rows is allowed but redundant (warning in docs; `has_capability` short-circuits) | `profile_capabilities`: missing rows `revoked_at=now(), revoked_by=auth.uid()`; new rows inserted/re-activated (`granted_by`, `granted_at`); `activity_logs`; `notifications` (target `account.capabilities_changed`) | `account.capabilities_updated` · target account |
| `admin_promote_account(p_profile_id uuid, p_role text, p_capabilities text[] default null, p_reason text) → profiles` | `account.manage` + `is_admin()` | target ≠ self (`NEAP_INVARIANT` `SELF_ACTION`); `p_role` ∈ (`student`,`staff`,`admin`); reason non-blank; demoting an `admin` when active non-archived admin count ≤ 1 → `NEAP_INVARIANT` `LAST_ADMIN`; promoting to `staff`: `p_capabilities` validated against catalogue, null → `settings.default_staff_capabilities` (comma list; seed value empty = no capabilities) `[D2 pending]`; demoting to `student`: all active capabilities revoked | `profiles.role`; `profile_capabilities` (insert/revoke as needed); `activity_logs`; `notifications` (target `account.role_changed`) | `account.promoted` / `account.demoted` · target |
| `admin_archive_account(p_profile_id uuid, p_archived boolean, p_reason text) → profiles` | `account.manage` + `is_admin()` | target ≠ self; reason non-blank; archiving an `admin` when it is the last active admin → `NEAP_INVARIANT` `LAST_ADMIN`; unarchiving requires profile currently archived | `profiles.is_archived` (`sync_archived_at` fills `archived_at`); `activity_logs` | `account.archived` / `account.restored` · target |
| `admin_delete_account(target uuid)` (replaces existing body, signature unchanged) + `admin_delete_account(target uuid, p_reason text)` | `account.manage` + `is_admin()` | target ≠ self; `target` not the last active admin (`NEAP_INVARIANT` `LAST_ADMIN`); **records-exist guard**: if any row exists in `applications`, `beneficiaries`, `scholarship_releases`, `service_participations` referencing the profile, refuse with `NEAP_INVARIANT` `RECORDS_EXIST` (detail lists counts; UI offers archive); the 1-arg overload delegates to the 2-arg one with `null` reason | `delete from auth.users where id = target` (existing cascade behaviour; `activity_logs.user_id` → null; `profiles` and child tables cascade); `activity_logs` (written after the guard, before delete; `subject_id` is bigint so the deleted uuid goes only into `properties`) | `account.deleted` · none |
| `set_setting(p_key text, p_value text, p_is_public boolean default null) → settings` | `config.manage` (admin) | key in `known_settings()` (existing 7 plus `reapplication_open`, `default_staff_capabilities`, `notify.staff_on_document_submission`, `capture.require_server_session`, `capture_session_minutes`, `notifications.channels`, `retention.*`); numeric keys (`college_benefit`, `shs_benefit`, `capture_session_minutes`) must parse numeric; `reapplication_open` ∈ (`0`,`1`); `notifications.channels` subset of (`in_app,push,email`) | `settings` upsert (`is_public` defaults true for existing keys except new internal flags); `activity_logs` (no values for keys flagged sensitive) | `config.setting_updated` · none |
| `upsert_program_period(p_id bigint default null, p_academic_year text, p_semester text, p_opens_at timestamptz default null, p_closes_at timestamptz default null, p_reapplication_opens_at timestamptz default null, p_status text default 'draft', p_config jsonb default '{}') → program_periods` | `config.manage` | unique `(academic_year, semester)` (`NEAP_CONFLICT`); `closes_at > opens_at` when both set; status transitions `draft→open→closed→archived`, `draft→archived`, `closed→archived`; `open` only when no other open period (unique index → `NEAP_CONFLICT`); `config` keys validated against the period-config key list (§8 of the data dictionary in M3 header); archived periods immutable | `program_periods` insert/update; `activity_logs` | `config.period_saved` · none |
| `upsert_period_requirement(p_id bigint default null, p_period_id bigint, p_requirement_key text, p_label text, p_submission_mode public.submission_type, p_is_required boolean default true, p_sort_order integer default 0, p_applicability jsonb default '{}', p_instructions text default null, p_is_active boolean default true) → program_period_requirements` | `config.manage` | period exists and not `archived`; `p_requirement_key` is an existing `document_type` enum label (checked against `pg_enum`); `unique (period_id, requirement_key)` (`NEAP_CONFLICT`); label non-blank | table row; `activity_logs` | `config.requirement_saved` · none |
| `upsert_eligibility_criterion(p_id bigint default null, p_period_id bigint, p_code text, p_label text, p_description text default null, p_criterion_type text default 'manual', p_rule jsonb default '{}', p_is_required boolean default false, p_sort_order integer default 0, p_is_active boolean default true) → eligibility_criteria` | `config.manage` | period not archived; `criterion_type` ∈ (`boolean`,`threshold`,`manual`); `unique (period_id, code)`; code matches `^[a-z0-9_]{2,64}$` | table row; `activity_logs` | `config.criterion_saved` · none |
| `upsert_grant_program(p_id bigint default null, p_period_id bigint, p_code text, p_name text, p_level text, p_is_active boolean default true) → grant_programs` | `config.manage` | period not archived; `level` ∈ (`college`,`shs`); `unique (period_id, code)` | table row; `activity_logs` | `config.grant_program_saved` · none |
| `upsert_grant_level(p_id bigint default null, p_program_id bigint, p_code text, p_label text, p_amount numeric, p_currency char(3) default 'PHP', p_slots integer default null, p_sort_order integer default 0, p_is_active boolean default true) → grant_levels` | `config.manage` | program exists (and its period not archived); amount ≥ 0; slots null or ≥ 0; `unique (program_id, code)` | table row; `activity_logs` | `config.grant_level_saved` · none |

Read-only helper used by the SPA and by error details: `get_next_waitlist_rank(p_period_id bigint) returns integer` (`coalesce(max(rank),0)+1` over `application_waitlist where period_id = p_period_id and status = 'waiting'`), executable by `authenticated`.

### 4.4 Compatibility wrappers in `lib/data.js`

| Existing SPA helper | New implementation | Return shape kept |
|---|---|---|
| `ensureApplication(userId)` | direct insert of `draft` remains allowed, but new drafts should be created by `create_application(p_period_id)` (a thin RPC added in M5 that wraps `next_reference_no` + insert with period and one-active guard); `ensureApplication` calls it and keeps throwing `code = 'REAPPLICATION_CLOSED'` mapped from `NEAP_PREREQUISITE` | `applications` row |
| `submitCapturedDocument(...)` | `start_capture_session` → Storage upload (unchanged path) → `submit_document_version(...)` | `application_documents` row |
| `submitGalleryUpload(...)` | `start_capture_session(submission_mode upload path)` or direct `submit_document_version` with a `start_capture_session` session of kind `upload` (same RPC; `p_submission_type='upload'`) | `application_documents` row |
| `recordDocumentDecision(...)` | single `record_document_decision(...)` call | object currently returned by the composed flow (`document`, `verification`) reconstructed from the RPC result + a fresh select |
| `recordDocumentReceived(...)` | `receive_f2f_document(...)` | `application_documents` row |
| `updateApplicationStaff(...)` | removed from generic use; call sites (`accept`, `forward`, `saveStatus`, `saveEvaluation`) switch to `accept_application`, `endorse_application`, `record_application_decision`, `save_application_evaluation`, `return_application_for_correction` | each returns `applications` (or evaluation row) |
| `setApplicationArchived(...)` | `archive_application` / `unarchive_application` | `applications` row |
| `deleteAccountAsAdmin(...)` | `admin_delete_account` (now guarded) | void; `NEAP_INVARIANT` handled by UI that offers archive |
| `logActivity(...)` | kept for non-workflow client events; workflow RPCs log server-side and call sites drop their duplicate `logActivity` | — |
| `fetchSettings()`, `fetchAnnouncements()`, `fetchDocuments()`, … | unchanged | — |

---

## 5. Authorization Architecture

### 5.1 Layers

1. **Route-level role guard (SPA):** `AuthContext` + `lib/roles.js`, unchanged (three roles only).
2. **RLS (defence in depth):** existing policies stay. New tables get owner-scoped or capability-scoped policies:
   - `profile_capabilities`: select for `is_staff()`; all for `is_admin()`; write only through RPC (M12 revokes insert/update from `authenticated`).
   - `program_periods`, `program_period_requirements`, `eligibility_criteria`, `grant_programs`, `grant_levels`: select `authenticated` (`true`); all for `is_admin()` during transition; M12 leaves admin write to RPCs only via grants.
   - `application_status_history`, `application_evaluations`, `application_endorsements`, `application_decisions`, `application_waitlist`, `document_status_history`: select for owner (`owns_application`/`owns_document`) and `is_staff()`; no insert/update/delete policy for `authenticated` (written only by definer RPCs/triggers).
   - `document_screening_results`: select for owner and `is_staff()`; insert only `service_role` (Edge Function) and definer RPCs; advisory rows are visible to the student as advisory status.
   - `beneficiaries`, `grant_allocations`: select own (`user_id = auth.uid()`) for students; `grant_allocations` select `is_staff()`; select/insert for staff via RPCs; admin all.
   - `notifications`: select `user_id = auth.uid()` or `is_admin()`; update own (only `read_at` via column grant + trigger); no insert/delete for `authenticated`.
   - `notification_deliveries`: select own via parent join (`is_staff()` for admin diagnostics); no client writes.
   - `vision_usage_daily`: no `authenticated` access; `service_role` only.
3. **RPC capability checks:** every RPC performs the explicit check first (`has_capability` or ownership).
4. **Guard triggers:** invariants hold even if a direct write path exists (legacy SPA during dual-run, Laravel shared DB if D8 says so, future code).

### 5.2 Capability helper and catalogue

```sql
-- M1, shape only
create or replace function public.has_capability(p_capability text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_active and not p.is_archived
      and (
        p.role = 'admin'
        or (p.role = 'staff' and exists (
              select 1 from public.profile_capabilities pc
              where pc.profile_id = p.id and pc.capability = p_capability and pc.revoked_at is null))
      )
  );
$$;

create or replace function public.profile_has_capability(p_profile_id uuid, p_capability text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_profile_id and p.is_active and not p.is_archived
      and (p.role = 'admin' or (p.role = 'staff' and exists (
            select 1 from public.profile_capabilities pc
            where pc.profile_id = p.id and pc.capability = p_capability and pc.revoked_at is null)))
  );
$$;
```

| Capability | Grants access to (RPCs / reads) |
|---|---|
| `application.review` | `accept_application`, `return_application_for_correction`, `save_application_evaluation`, `assign_application` (self-claim); staff queues |
| `application.endorse` | `endorse_application` |
| `application.decide` | `record_application_decision`, `promote_waitlisted_application`, `close_waitlisted_application` |
| `application.assign` | `assign_application` (any assignee), `accept_application(p_assign_to …)` |
| `application.archive` | `archive_application`, `unarchive_application` |
| `document.verify` | `record_document_decision`, `resolve_document_request`, document queue |
| `document.reopen` | `reopen_document` |
| `document.receive_f2f` | `receive_f2f_document` |
| `document.request` | `request_document`, `resolve_document_request` |
| `beneficiary.manage` | `create_beneficiary`, beneficiaries list/reports |
| `release.manage` | `allocate_grant`, `record_grant_release`, releases list/reports |
| `service.manage` | `upsert_service_activity`, `assign_service_participants`, `record_service_participation` |
| `report.view` / `report.export` | report RPCs (§9.3); export uses the same data |
| `audit.view` | `activity_logs` select (existing `is_staff()` policy is kept; this capability drives the SPA nav item) |
| `config.manage` | config CRUD RPCs, `set_setting` (admin only in practice: admins pass `has_capability` implicitly) |
| `account.manage` | `admin_*` RPCs (admin only in practice) |

Admin-only by construction: `config.manage`, `account.manage` are never in the staff backfill and `admin_set_capabilities` allows granting them to a staff account only if an admin explicitly does so (it is in `known_capabilities()` so it is expressible; `[D2 pending]` whether staff may ever hold them — the RPC does not forbid it, the admin UI hides them by default).

### 5.3 Guard triggers

| Trigger | Table | Behaviour |
|---|---|---|
| `protect_profile_fields()` (existing) | `profiles` | unchanged; still blocks self-archive and non-admin field changes |
| `protect_application_fields()` (existing, extended in M5) | `applications` | for non-staff callers, additionally forces `period_id`, `assigned_to`, `waitlist_rank`, `applicant_snapshot`, `status_changed_at` to their `OLD` values; students keep `draft`/`submitted`/`incomplete` transitions |
| `enforce_application_transition()` ✦ | `applications` BEFORE UPDATE OF `status` (and BEFORE INSERT for non-draft) | looks up the caller's capability transaction-locally: if `current_setting('neap.rpc_capability', true)` is set (set by the RPC with `set_config(..., true)`), uses it; otherwise derives from `auth.uid()` via `has_capability`. Validates `OLD.status → NEW.status` against the table below and raises `NEAP_INVALID_STATE` with `current_status` in `detail` on any unlisted pair; on every accepted status change inserts the `application_status_history` row (actor `coalesce(nullif(current_setting('neap.rpc_actor', true),'')::uuid, auth.uid())` — RPCs do not need to insert history themselves). Service-role/superuser sessions without JWT (`auth.uid() is null`) are trusted for backfills only when `current_setting('neap.backfill_mode', true) = 'on'`. |
| `enforce_document_transition()` ✦ | `application_documents` BEFORE UPDATE OF `document_status` | allowed pairs: any→`submitted` (student new version or F2F); `submitted`/`under_verification`/`for_correction`/`rejected`→`verified`/`for_correction`/`rejected`/`under_verification`; `verified`→`under_verification`/`for_correction` only when the caller holds `document.reopen` and `locked_at` is being cleared with a reason; inserts the `document_status_history` row |
| `guard_notification_fields()` ✦ | `notifications` BEFORE UPDATE | an owner (non-service) update may change only `read_at`; any other changed column raises `NEAP_FORBIDDEN`; `user_id`, `type`, `dedupe_key`, `entity_*` are immutable for everyone except `service_role` |
| `mark_previous_document_versions_superseded()` (existing) | `document_versions` | unchanged |
| `sync_archived_at()` (existing) | profiles, announcements, applications, scholarship_releases, service_activities | unchanged |

**Application status transition table enforced by `enforce_application_transition()`** (existing six values only, plus `waitlisted` added in M2):

| From | To | Required actor capability | Notes |
|---|---|---|---|
| (insert) | `draft` | owner | students only; staff-created rows need `neap.rpc_capability` |
| `draft` | `submitted` | owner (`auth.uid() = user_id`) | `submit_application` |
| `submitted` | `under_review` | `application.review`, `application.assign` | `accept_application`, `assign_application` |
| `submitted` / `under_review` | `incomplete` | `application.review` | `return_application_for_correction`; remarks must be non-blank |
| `incomplete` | `submitted` | owner | `resubmit_application` |
| `incomplete` | `under_review` | `application.review` | only via `accept_application` if a legacy flow moves a returned application forward; remarks retained |
| `under_review` | `approved` / `rejected` / `waitlisted` | `application.decide` | `record_application_decision`; `approved` requires `eligibility <> 'ineligible'` |
| `waitlisted` | `approved` | `application.decide` | `promote_waitlisted_application` |
| `waitlisted` | `rejected` | `application.decide` | `close_waitlisted_application`; remarks mandatory |
| any change | same status | `application.review` (staff field updates) | allowed; no history row |
| `approved` / `rejected` | anything | — | forbidden (`NEAP_INVALID_STATE`); exceptional reopen is a Phase 4 item (`draft` proposal §4.2, `[D6 pending]`) |
| `under_review` | `draft` | — | forbidden (audit B1) |
| anything except above | — | — | forbidden |

Archiving is `is_archived` only and never touches `status`.

### 5.4 Separation of duties `[D12 pending]`

- Flags live in `program_periods.config`: `sod.endorser_not_evaluator`, `sod.decider_not_evaluator`, `sod.decider_not_endorser`; all default `false` (today's behaviour: one staff member can do everything, audit B4). A single global default in `settings` (`sod.enforce`) is applied to periods that do not override it. `[D12 pending]`
- When a flag is `true`, the RPC compares `auth.uid()` against `application_evaluations.evaluator_id` (latest evaluation the decision relies on) / `application_endorsements.endorsed_by` and raises `NEAP_FORBIDDEN` with `details.rule = 'SOD'`. An admin acting on the same records is also subject (admins bypass capabilities, not SoD, when the flag is on).
- Conflict-of-interest declaration and step-up re-authentication (audit E4) are not designed in Phase 3; recorded here as Phase 4 candidates.

### 5.5 Admin invariants

| Invariant | Enforced by | Error |
|---|---|---|
| Last active admin cannot be demoted | `admin_promote_account`: count of `profiles where role='admin' and is_active and not is_archived` ≤ 1 | `NEAP_INVARIANT` `LAST_ADMIN` |
| Last active admin cannot be deactivated, archived or deleted | `admin_archive_account`, `admin_delete_account` (same count); direct `profiles` update of `is_active=false` is still possible via `profiles_admin_all` until M12 — M5 additionally adds a BEFORE UPDATE trigger check `protect_last_admin()` on `profiles` when `role`/`is_active`/`is_archived` changes by an admin | `NEAP_INVARIANT` `LAST_ADMIN` |
| No self-demotion, self-archive, self-deactivation, self-deletion | RPC checks target ≠ `auth.uid()`; existing trigger already blocks self-archive | `NEAP_INVARIANT` `SELF_ACTION` (existing trigger message kept for direct writes) |
| Hard delete blocked when records exist | `admin_delete_account`: counts in `applications`, `beneficiaries`, `scholarship_releases`, `service_participations` for target (also counts rows where target is `application_documents.received_by`/`verified_by`? No — those are `on delete set null` and do not block); UI offers archive instead | `NEAP_INVARIANT` `RECORDS_EXIST` with counts in `details` |
| Reason required for privileged account actions | `admin_promote_account`, `admin_archive_account`, `admin_delete_account(uuid, text)`, `admin_set_capabilities` | `NEAP_REMARKS_REQUIRED` |
| Delete/archive always audited | `activity_logs` row written before the cascade (uuid in `properties`, `subject_type='profile'`) | — |

### 5.6 Tightening direct-table UPDATE without breaking the Laravel mirror

Today `authenticated` holds table-level `UPDATE` on every table, and RLS restricts rows only (`applications_staff_update using (is_staff())`, `applications_owner_update`, `applications_admin_all for all`, `application_documents_staff_update`, `document_versions_staff_update` from `20261218120000`, `document_requests_staff_all`, `scholarship_releases_staff_all`, `service_*_staff_all`). Three options:

| Option | Mechanism | Pros | Cons |
|---|---|---|---|
| A. Column-level grants | `revoke update on public.applications from authenticated; grant update (school_year, semester, service_obligation_willing, service_obligation_choice, declaration_name, declaration_accepted, declaration_signed_at) on public.applications to authenticated;` and similar per table | Standard PostgreSQL; works with PostgREST; no trigger overhead for blocked columns (PostgREST returns 42501 → SPA error) | PostgREST error text is technical; must be translated in `lib/rpc.js`; RPCs must be `SECURITY DEFINER` owned by `postgres` (they are); every future column needs a deliberate grant |
| B. Transaction-local flag in triggers | Triggers accept workflow-column changes only when `current_setting('neap.rpc_capability', true)` is non-null (set by RPCs via `set_config(..., true)`); otherwise raise `NEAP_FORBIDDEN` | Precise per-row/per-column logic; readable error codes; no grant bookkeeping | Relies on a client-unsettable GUC (`set_config` with `is_local=true` inside definer RPC only; `authenticated` cannot call `set_config` on an arbitrary name? they can call `set_config` via PostgREST only through RPC—no direct SQL—so the flag is not reachable from the browser); still needs RPC discipline |
| C. Hybrid (recommended) | Phase 3 (= M5/M7): implement **B** for workflow columns so the transition guard and replay-safety hold for every path. Phase 3 hardening (= M12, after SPA release): apply **A** on the workflow tables below, keeping triggers as the semantic backstop. | Defence in depth: even a mis-granted column cannot move status without capability; error mapping in place before A is switched on | One extra SPA release gate (M12 is applied only after the RPC-based SPA build is live) |

**M12 column grants (Option A applied):**

| Table | `authenticated` keeps `UPDATE` on | Workflow columns become RPC-only |
|---|---|---|
| `applications` | `school_year`, `semester`, `service_obligation_willing`, `service_obligation_choice`, `declaration_name`, `declaration_accepted`, `declaration_signed_at` (wizard/declaration for own draft rows) | `status`, `eligibility`, `evaluation_remarks`, `recommended_for_approval`, `forwarded_to_head`, `evaluated_by`, `evaluated_at`, `forwarded_at`, `remarks`, `reviewed_by`, `reviewed_at`, `submitted_at`, `period_id`, `assigned_to`, `assigned_at`, `status_changed_at`, `resubmitted_at`, `applicant_snapshot`, `waitlist_rank`, `is_archived`, `archived_at` |
| `application_documents` | none (students use `submit_document_version`; staff use `record_document_decision`/`reopen_document`/`receive_f2f_document`) | all columns |
| `document_versions` | none (the staff update policy from `20261218120000` becomes redundant; RPCs write as definer) | `version_status` |
| `document_verifications`, `document_security_assessments`, `document_screening_results`, `document_requests` | none | all |
| `document_capture_sessions` | unchanged while `capture.require_server_session = false` `[D11 pending]`; after cutover: `UPDATE`/`INSERT` revoked | `status`, `expires_at`, `consumed_at`, `issued_via` |
| `scholarship_releases`, `beneficiaries`, `grant_allocations` | none (RPCs only); students keep select | all |
| `service_activities`, `service_participations` | none (RPCs only) | all |
| `notifications` | `read_at` only | all |
| `settings` | none for non-admin (admin writes via `set_setting`; the `settings_admin_all` policy stays but grant-limited) | all |
| `profiles` | unchanged (own editable non-protected columns) | `role`, `is_active`, `is_archived`, `archived_at`, `email`, `student_id_no` already blocked by `protect_profile_fields` for non-admins |

**Laravel mirror impact.** With `[D8 pending]` = Laravel on its own database (Assumption A), nothing in Laravel is affected: option A/B only change Supabase role grants and Supabase triggers. If D8 later says shared database, Laravel staff controllers would be subject to the same rules and must call the RPCs (or the ownership/`profiles` mapping must be resolved first); Laravel's own `wouldRemoveLastAdmin` and delete guards then become redundant, not conflicting. Laravel student document capture already validates server-side and writes through its own models — on a shared DB these direct writes would hit the trigger, so they would be routed through `start_capture_session`/`submit_document_version` in the same change.

---

## 6. Document Processing Architecture

### 6.1 Target flow

```mermaid
sequenceDiagram
    participant S as SPA (student)
    participant EF as document-vision (Edge Function)
    participant ST as Storage documents (private)
    participant DB as PostgreSQL RPCs

    S->>EF: POST {application_id, document_type, mime, base64, sha256, ...}
    EF->>DB: quota upsert (vision_usage_daily, service_role) - over limit => 429
    EF->>DB: duplicate lookup + server-side hash check (existing findDuplicate)
    EF->>DB: insert document_screening_results row (dimension capture_quality/identification/duplicate/risk, source vision, advisory) -> returns screening_ref
    EF-->>S: advisory verdict + screening_ref
    S->>DB: rpc start_capture_session(application_id, document_type, device) -> {session_id, token, expires_at}
    S->>ST: upload blob to {uid}/{application_id}/{document_type}/{ts}.{ext}
    S->>DB: rpc submit_document_version(session_token, ..., sha256, screening_ref)
    Note over DB: validates session owner/expiry/one-time, path prefix, mime/size/hash;<br/>writes document + version + assessment + screening links + request status + history + audit
    DB-->>S: application_documents (status submitted)
    Note over S,DB: Staff side: record_document_decision / reopen_document (single transaction each)
```

### 6.2 Server capture sessions

- `document_capture_sessions` ✎ adds `expires_at timestamptz`, `consumed_at timestamptz`, `issued_via text not null default 'legacy_client'`.
- `start_capture_session` (M7) issues: server-generated `token` (192-bit hex), `status='started'`, server `capture_started_at`, `expires_at = now() + make_interval(mins => capture_session_minutes)` (setting, default 30 to match `config('documents.capture_session_minutes')`), `device_information` from `p_device` (client-supplied, advisory only), `ip_address` from `request.headers`/`null`, `issued_via='rpc'`. Old `started` sessions of the same user+type are marked `expired` first (inside the same transaction).
- One-time use: `submit_document_version` locks the session row and changes `status` from `started` to `submitted` in the same UPDATE that checks it (`update … where id = ? and status = 'started' returning *`); a second call finds no row → `SESSION_USED`. Expired sessions are updated to `expired` and rejected with `SESSION_EXPIRED`.
- Dual-run switch `[D11 pending]`: while `settings['capture.require_server_session']` is `'false'` (default), the legacy SPA path (direct insert into `document_capture_sessions` and direct `application_documents`/`document_versions` inserts) keeps working; at cutover the setting becomes `'true'` (M7 refuses sessions with `issued_via = 'legacy_client'` or null `expires_at`) and a follow-up migration drops `capture_sessions_owner_insert` and revokes the direct document grants (M12 table). The SPA release that ships `start_capture_session`/`submit_document_version` is a prerequisite for flipping the flag.
- Laravel parity: `StudentDocumentController::startSession/capture` already issues `Str::random(48)` tokens and checks the 30-minute limit; the same values are used here so both apps agree on session semantics (no schema coupling required for the Laravel token, which lives in its own DB under Assumption A).

### 6.3 Storage path and bucket policy

- Bucket `documents` remains private, 15 MB limit, MIME allow-list `image/jpeg, image/png, image/webp, application/pdf` (init §7) — unchanged.
- Path convention unchanged: `{auth.uid()}/{application_id}/{document_type}/{timestamp}.{ext}`. `submit_document_version` enforces the prefix for the caller; the existing `documents_owner_upload` storage policy enforces the same folder scope at the Storage layer.
- Signed URLs stay 10 minutes (`signedDocumentUrl(path, options)` in `lib/data.js`); no public URL helper (audit D6 removal is P0, outside this document).
- Server-side verification added in the RPC: `p_file_type` ∈ allow-list, `p_file_size` ≤ 15 MB, `p_sha256` format, path prefix, plus an optional post-upload existence check via a `storage.objects` lookup restricted to definer context (`select 1 from storage.objects where bucket_id='documents' and name = p_file_path`) — if absent → `NEAP_VALIDATION` `FILE_NOT_UPLOADED`. Content sniffing (magic bytes) is done where feasible in the `document-vision` function (it already decodes base64; add JPEG/PNG/WebP signature check) and noted as P1 follow-up for uploads without vision; SVG/HTML never pass the bucket allow-list.

### 6.4 Advisory dimensions kept separate

| Dimension | Stored in | `source` values | Shown to student | Used for official status? |
|---|---|---|---|---|
| Capture quality | `document_screening_results` (`dimension='capture_quality'`); legacy mirror columns `application_documents.image_quality_status`/`camera_security_status` kept for existing screens | `client_metrics`, `vision`, `staff_review` | Advisory chip only ("Image quality: needs retake") | Never |
| Identification / duplicate | `document_screening_results` (`dimension='identification'`, `'duplicate'`); `application_documents.duplicate_status` advisory column | `vision`, `staff_review` (exact SHA-256 duplicate lookup in `document-vision` and in `document_versions.sha256_hash`) | "Possible duplicate — staff will review" | Never |
| OCR / data extraction `[D10 pending]` | `document_screening_results` (`dimension='ocr'`, `source='vision'`) and the dormant `document_ocr_results` table; `document_security_assessments.ocr_status='not_run'` until enabled | — | Hidden while disabled | Never |
| Risk indicators | `document_screening_results` (`dimension='risk'`); `application_documents.authenticity_assessment` advisory column | `vision`, `staff_review` | Never worded as fraud/proof; "Staff will review" | Never |
| Official staff verification | `document_verifications`, `document_status_history`, `application_documents.document_status`/`verified_by`/`verified_at`/`locked_at` | `staff` (`verified_by` actor) | "Verified / For correction / Rejected" + remarks | **Only this one** |

Rules: screening rows are append-only; `document_screening_results.raw` stores the provider JSON or client metrics object; the `vision` function never writes `application_documents`; the RPC copies only link fields and one consolidated `document_security_assessments` row (`assessment_method` = `'vision'`/`'client_capture'`), preserving the existing table for current staff screens.

### 6.5 Vision Edge Function: quota, limits, advisory wording

- **Quota (new, quota check before any Gemini call or duplicate lookup):**
  ```sql
  -- shape: atomic increment with limit, service_role only
  insert into public.vision_usage_daily (user_id, usage_date, calls, bytes)
  values (v_user, current_date, 1, v_bytes)
  on conflict (user_id, usage_date) do update
    set calls = public.vision_usage_daily.calls + 1, bytes = public.vision_usage_daily.bytes + v_bytes
    where public.vision_usage_daily.calls < v_limit
  returning calls;
  -- no row returned => quota exceeded => 429 { error: 'Daily screening limit reached...', code: 'NEAP_QUOTA_EXCEEDED' }
  ```
  `v_limit` from the function environment (`VISION_DAILY_QUOTA`, operational parameter, default in code) — not a program policy `[D9 cost control]`. The `bytes` column lets limits be expressed in bytes later.
- **Payload caps (existing, kept):** one or two images per request, each decoded ≤ `MAX_IMAGE_BYTES = 3_000_000`, MIME ∈ JPEG/PNG/WebP, `document_type` matching `^[a-z0-9_]{2,64}$`, `application_id` owned by caller, active non-archived profile. Add: reject base64 whose decoded length disagrees with `p_sha256`? (the function already receives `sha256` from the client; it does not need to recompute — the duplicate lookup is advisory). Add an explicit `Content-Length` guard before `req.json()` (e.g. > 9 MB → 413) to avoid buffering huge bodies.
- **Advisory-only wording:** responses keep `source: 'vision'`, `status: 'passed' | 'review_required' | 'rejected'`, and `summary` copy that already says staff reviews; the word "rejected" in a screening response means "capture returned for retake by capture UX", never a document decision. The SPA labels screening-derived chips as "Automatic check — advisory"; staff screens show the same rows under "Advisory screening", visually separated from the official status chip (`document_status`). No punitive label is derived from vision output in notifications: the only student-facing notification for screening is none (the student sees the chip in the capture flow); official status notifications come only from `record_document_decision`.
- **Persistence (new):** the function inserts rows with `service_role` into `document_screening_results` (`user_id = caller`, `application_id`, `sha256`, `dimension`, `source='vision'`, `outcome`, `score`, `indicators`, `summary`, `model`, `raw`) and returns `screening_ref` (the `screening_ref` of the primary row; additional rows share it). Requires `grant insert, select, update on public.document_screening_results` and `grant insert, update, select on public.vision_usage_daily` to `service_role` in M6, plus the already-pending `20261213170000` grants for `profiles`/`applications`.

### 6.6 Transaction-owned decision writes and version history

- `record_document_decision` is the single writer for: document status, verification history, version statuses, security assessment, request resolution, notification, audit, and document status history — one transaction, one error surface. Partial failure states (audit A2: "document verified but no verification history") become impossible.
- `submit_document_version` never modifies older versions: it inserts `version_number = current_version + 1`; the existing `mark_previous_document_versions_superseded` trigger sets older rows to `superseded`. Files are never overwritten (`upsert: false`, unique timestamped path).
- Duplicate (screenshot/re-upload) handling: exact `sha256` equality is checked (a) by `document-vision`'s `findDuplicate` (advisory) and (b) by `submit_document_version`: it records a `duplicate` advisory row in `document_screening_results` when the same `sha256` already exists on another `application_documents` row of a different document or user (`exists (select 1 from document_versions v where v.sha256_hash = p_sha256 and v.document_id <> v_document_id)` or same hash on another application), `outcome='possible_duplicate'`. It never blocks submission (advisory) — staff see the flag in the queue.
- Reopen path (`reopen_document`) never creates a student edit path for a verified document unless the caller chooses target `for_correction` (then the student can submit a new version because `document_status='for_correction'`); `protect_document_fields` and `enforce_document_transition` both encode that.

---

## 7. Notification Architecture

### 7.1 Schema

`notifications` ✦ and `notification_deliveries` ✦ as catalogued in §2.3. Design points:

- `type` is a dot-namespaced event code (`application.submitted`, `application.accepted`, `application.returned_for_correction`, `application.decision.approved`, `application.decision.rejected`, `application.decision.waitlisted`, `application.waitlist_promoted`, `application.ready_for_decision`, `document.verified`, `document.for_correction`, `document.rejected`, `document.under_investigation`, `document.reopened`, `document.received_f2f`, `document.requested`, `document.request_resolved`, `service.assigned`, `service.participation_recorded`, `beneficiary.registered`, `grant.release_scheduled`, `grant.release_released`, `grant.release_claimed`, `account.role_changed`, `account.capabilities_changed`, `announcement.published`).
- `entity_type`/`entity_id` + `link` give deep links (`/student/requirements`, `/student/tracking`, `/staff/applications/{id}`, `/staff/documents?document={id}`, `/admin/users?user={uuid}`). `data jsonb` holds small ids only (no PII text beyond title/body needed by the UI).
- `dedupe_key` makes replayed RPCs and trigger double-fires idempotent (`unique (user_id, dedupe_key) where dedupe_key is not null`).
- `in_app` is always true in Phase 3 (the row *is* the in-app notification); `delivered_at` is set when the row is created (in-app visible) or at first client fetch (`mark_notification_read`); `push_status` starts `pending`, becomes `sent`/`skipped`/`failed`/`not_applicable` via the `push` function.
- `notification_deliveries` is created lazily per channel: the `notify()` helper inserts an `in_app` row with `status='delivered'`; the `push` function inserts/updates a `push` row (or simply updates `notifications.push_status` — one of the two must be chosen at implementation; the table is provided so `[D9 pending]` email adds rows without changing `notifications`). Keep both consistent: the `push` function updates `notifications.push_status` and upserts the `push` delivery row.

### 7.2 Creation rules

- Created **inside** the business RPC/trigger, same transaction: if the business write rolls back, no notification exists. No client-side notification creation (no insert grant).
- Recipients are always derived server-side: the student owner (`applications.user_id`), the assignee, or `notify_capability('application.decide', …)` (one row per active, non-archived holder; admins are included only if they hold the capability implicitly — `notify_capability` includes admins because `has_capability` is true for them; to avoid admin noise the helper takes `p_include_admins boolean default false` and the RPCs pass `false` except for account events addressed to a specific profile).
- Announcement publishing: optional fan-out on publish is not part of Phase 3 RPCs (announcements remain authored by admins directly). Add `notify_capability`-style broadcast only if desired later; the existing `push` `announcement` kind keeps working. Recorded as a gap, not silently implemented.
- Callers never pass a `user_id` from the client for business events.

### 7.3 Read and delivery tracking

- `mark_notification_read` (own rows only) sets `read_at`; the SPA bell shows unread count from `notifications where user_id = auth.uid() and read_at is null` via a partial index. Read state is cross-device (replaces `localStorage` markers).
- `push_status`/`push_attempted_at`/`delivered_at` are owned by the `push` Edge Function (`service_role`); clients cannot update them (`guard_notification_fields`).
- Realtime: optional Supabase Realtime subscription on `notifications` filtered by `user_id=eq.<uid>` for live bell updates; the existing polling/cache (`queryCache`) is the fallback. Not required for correctness.

### 7.4 Push fan-out

- The `push` Edge Function adds a `notification_id` mode: authenticate caller (active staff/admin OR the notification owner), load the notification with `service_role`, verify the caller may trigger it (owner or staff/admin for that event type), derive recipient `user_id` from the row (never from the request), send web-push to that user's active `push_subscriptions`, prune expired endpoints (existing logic), then set `push_status='sent'|'skipped'|'failed'`, `push_attempted_at`, `delivered_at` and the `push` delivery row. The SPA calls it after an RPC that returned/created a notification, fire-and-forget (failures never block the business action).
- Legacy `{kind, id}` payloads remain supported unchanged while old SPA builds call them; they can be removed in a later phase after parity.
- Optional server-side fan-out (Database Webhook on `notifications` insert → `push` via `pg_net`) is not required; if added, the function's own auth mode for `service_role`/webhook secret must be introduced first.

### 7.5 Channels `[D9 pending]`

- Phase 3 ships `in_app` + `push` (existing capabilities). `settings['notifications.channels']` default `'in_app,push'`.
- `email` is representable (`notification_deliveries.channel='email'`, delivery rows `status='pending'` with no sender) but no email sender is configured; turning it on requires an SMTP/provider decision `[D9 pending]`. No email code path is written now.
- `[D9 pending]` also covers whether announcements/digests go by email; nothing is assumed.

### 7.6 Migration from the client-derived feed

1. M8 creates the tables and helpers; no historical notifications are backfilled (today's feed is derived, not stored; synthesising history would invent timestamps).
2. New `fetchNotifications({ limit, before })` in `lib/data.js` reads `notifications` for the current user ordered `(created_at desc, id desc)`.
3. `lib/notifications.js` becomes a thin composition: try the table; on error `42P01` (relation does not exist — migration not yet applied) or `PGRST205` fall back to today's derived `studentItems()` computation unchanged. `loadReadMarkers`/`persistReadMarkers` remain exported for the fallback only.
4. The bell and the Notifications page consume `items` from either source (same shape `{ id, title, body, date, tone, link }`); announcements stay a separate section fed by `announcements` as today.
5. Cleanup of the derived code path happens after one full period of table-only operation (Phase 4), not in Phase 3.

---

## 8. Audit Trail Architecture

- **`activity_logs` stays append-only:** `revoke update, delete … from anon, authenticated` (existing, init §9); the `set_activity_identity` trigger keeps stamping `user_id/user_name/user_role` from the JWT; `log_activity()` inside RPCs inserts with the same trigger. No new `activity_logs` RLS policy is added.
- **Structured history tables** are the queryable record of *what changed and who changed it*, per entity:
  - Applications: `application_status_history` (trigger-written for every status change), `application_evaluations`, `application_endorsements`, `application_decisions`, `application_waitlist`.
  - Documents: `document_verifications` (official decisions), `document_status_history` (all status moves incl. submission, F2F receipt, reopen), `document_screening_results` (advisory, append-only), `document_versions` (immutable files).
  - Accounts/config: `profile_capabilities` (grant/revoke rows keep `granted_by/granted_at/revoked_by/revoked_at`), `activity_logs` for every admin/config RPC, `program_periods`/requirements/criteria/grant tables audited via `activity_logs` (no soft-delete columns; rows are deactivated via `is_active`).
- **Messaging stays metadata-only:** `activity_logs` entries from `record_message_sent` carry ids and lengths only (existing behaviour); message bodies remain in `messages` readable only by participants. No change.
- **Dual write:** every workflow RPC writes both the structured history and `activity_logs` (summary description + ids in `properties`). Reports and timelines read the structured tables; the admin Activity Logs page continues to read `activity_logs`.
- **Entity timeline query** (M10): `get_entity_timeline(p_entity_type text, p_entity_id bigint)` returns `(occurred_at timestamptz, kind text, actor_id uuid, actor_name text, capability text, summary text, remarks text, ref_table text, ref_id bigint)` as a `union all` over the structured tables for `application`, `document`, `beneficiary` (plus `scholarship_releases` for beneficiaries), `service_activity`; `application` includes evaluation/endorsement/decision/history/beneficiary/release events and `activity_logs` rows for admin/config events (`audit.view` or `is_staff()` + owner read). Ordered `occurred_at desc, ref_id desc`; keyset paginated. This backs the Application History section of the review workspace and the student Tracking timeline (which currently uses a fixed index mapping).
- **PII minimisation:** new audit/config RPCs put only ids, codes and counts in `description`/`properties`; free-text remarks live in the history/decision row, not duplicated in `activity_logs.properties`. Existing rows are not rewritten. `notifications.title/body` carry the minimum text needed; documents/guardian selfies remain in the private bucket only.
- **Retention `[D13 pending]`:** no purge job, no scheduled deletion in Phase 3. Settings keys `retention.documents_months`, `retention.capture_metadata_months`, `retention.activity_logs_months`, `retention.notifications_months` are accepted by `set_setting` and documented; an admin-triggered, audited purge RPC (working on archival copies) is designed in Phase 4 once D13 is answered. Backups/restore drill remain per audit D4/P2 and are not part of this document.

---

## 9. Report and Query Architecture

### 9.1 Pagination

- All large lists move from "fetch everything, filter client-side" (audit C3) to **keyset pagination** ordered by `(created_at desc, id desc)` (documents: `(submitted_at desc, id desc)`; notifications: `(created_at desc, id desc)`; audit logs: `(created_at desc, id desc)`). Client passes `p_after_created_at timestamptz, p_after_id bigint, p_limit int` (default 25, max 200) and receives `{ rows: jsonb, next: { created_at, id } | null }` from list RPCs, or uses PostgREST directly with `.lt('created_at', …)` / composite `or` filter for simple tables (the SPA's existing queries in `lib/data.js` are adapted inside `fetchStaffApplications`, `fetchDocumentRows`, `fetchAllProfiles`, `fetchActivityLogs` without changing their exported names; they accept an optional `page` argument).
- Filters are always sent to the server: `status`, `period_id`, `assigned_to`, `document_status`, `document_type`, `q` (name/reference). Counts for dashboard cards come from aggregate RPCs (§9.3), not from fetching rows.

### 9.2 Composite indexes (M13)

| Index | Table | Serves |
|---|---|---|
| `applications_period_status_created_idx (period_id, status, created_at desc, id desc) where not is_archived` | `applications` | queue by status, reports by period/status |
| `applications_period_assigned_status_idx (period_id, assigned_to, status) where not is_archived` | `applications` | "assigned to me" queue |
| `applications_user_period_idx (user_id, period_id, created_at desc)` | `applications` | student history, one-active checks |
| `application_documents_queue_idx (document_status, submitted_at desc, id desc)` | `application_documents` | document verification queue |
| `application_documents_application_type_idx` (exists) + new non-unique `application_documents_app_type_idx` is the existing one; create `unique` only after duplicate cleanup (§3.5) | `application_documents` | one-row-per-type lookups |
| `document_versions_document_version_desc_idx (document_id, version_number desc)` | `document_versions` | version history |
| `document_verifications_document_date_desc_idx (document_id, verification_date desc)` | `document_verifications` | decision history |
| `document_screening_results_document_version_idx (document_id, version_id, dimension)` | `document_screening_results` | screening panel |
| `application_status_history_app_created_idx (application_id, created_at desc, id desc)` | `application_status_history` | timeline |
| `application_decisions_app_created_idx (application_id, created_at desc)` | `application_decisions` | latest decision cache checks |
| `application_waitlist_period_rank_idx (period_id, rank) where status = 'waiting'` (unique) | `application_waitlist` | waitlist ordering and rank check |
| `beneficiaries_period_status_idx (period_id, status)` | `beneficiaries` | beneficiary reports |
| `scholarship_releases_period_status_idx (period_id, status)` | `scholarship_releases` | release summaries |
| `notifications_unread_idx (user_id) where read_at is null` + `notifications_user_created_idx (user_id, created_at desc, id desc)` | `notifications` | bell count, inbox |
| `activity_logs_category_created_at_idx`, `activity_logs_user_id_created_at_idx`, `activity_logs_created_at_idx` (exist) + `activity_logs_subject_idx (subject_type, subject_id, created_at desc)` | `activity_logs` | audit filters, entity timeline |
| `vision_usage_daily` PK `(user_id, usage_date)` | — | quota check |
| `service_participations_activity_status_idx (service_activity_id, status)` | `service_participations` | service reports |

### 9.3 Report RPCs and views (real records only; no mock data)

| Object | Returns | Capability |
|---|---|---|
| `v_report_applications` (view, `security_invoker = true`) ✦ | one row per application: `id, reference_no, period_id, academic_year, semester, user_id, status, eligibility, barangay (snapshot->'applicant'->>'barangay' fallback applicant_profiles.barangay), municipality, year_level, school_type, submitted_at, reviewed_at, decided_by, decision_remarks, is_archived` | `is_staff()` via RLS |
| `report_applications(p_period_id bigint default null, p_group_by text default 'status')` ✦ | table `(group_key text, status text, total bigint)`: `group_by` ∈ `status`, `barangay`, `year_level`, `school_type`, `status_barangay` (composite key `status|barangay`), `month` (submitted month) | `report.view` |
| `report_program_overview(p_period_id bigint default null) → jsonb` ✦ | counts: applications by status (draft excluded from staff counts or shown separately), approved, rejected, waitlisted (`application_waitlist waiting` + promoted/closed), beneficiaries active, total allocated / scheduled / released / claimed / cancelled amounts, documents awaiting verification / for correction / rejected, open requests, service activities and completions, per-level slots vs beneficiaries (when slots are configured) | `report.view` |
| `report_document_verification(p_period_id bigint default null) → table` ✦ | `(document_type, document_status, total bigint, avg_hours_to_decision numeric)` derived from `application_documents` + `document_verifications` | `report.view` |
| `report_beneficiaries(p_period_id bigint default null, p_status text default null) → table` ✦ | `(period_id, academic_year, semester, level, status, total bigint)` | `report.view` |
| `report_releases(p_period_id bigint default null) → table` ✦ | `(grant_level_id, level, allocation_total, scheduled, released, claimed, cancelled, remaining)` | `report.view` |
| `report_service(p_period_id bigint default null) → table` ✦ | `(service_activity_id, title, activity_date, status, assigned, attended, completed, absent)` | `report.view` |
| `report_staff_performance(p_period_id bigint default null, p_from timestamptz default null, p_to timestamptz default null) → table` ✦ | `(actor_id, full_name, accepted bigint, evaluations bigint, endorsements bigint, decisions bigint, documents_decided bigint, releases_recorded bigint)` computed from `application_status_history`, `application_evaluations`, `application_endorsements`, `application_decisions`, `document_verifications`, `scholarship_releases` filtered by period/date | `report.view` |
| `get_entity_timeline(p_entity_type text, p_entity_id bigint, p_limit int default 50, p_after timestamptz default null, p_after_id bigint default null)` ✦ | timeline rows (§8) | owner or `audit.view` / `is_staff()` for applications/documents |

All report RPCs are `security definer`, start with `if not has_capability('report.view') then raise … NEAP_FORBIDDEN`, read only real tables, and return `total` counts as `bigint`. Views that are meant to be read directly by the SPA use `with (security_invoker = true)` so existing `is_staff()` RLS applies; aggregate RPCs bypass RLS by design and therefore re-check capability.

### 9.4 Export

- Phase 3 export stays client-generated CSV from the same report RPCs / paginated list RPCs (loop pages of 500 until `next` is null, build CSV with `Blob` and `URL.createObjectURL`), preserving the current "print/PDF from `public/pdf` templates" path unchanged. No new export service is introduced.
- Rationale: keeps data access under `report.view`, avoids server-side files in Storage, and guarantees the exported numbers equal the on-screen aggregates (same RPCs). Large exports (multi-thousand rows) are acknowledged as a Phase 4 candidate for a streaming Edge Function.
- Laravel's `StaffReportController::export` continues to run on its own database under Assumption A.

---

## 10. Risks, Compatibility Notes and Phase Mapping

### 10.1 Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| `SECURITY DEFINER` functions must be owned by a role with `BYPASSRLS` (Supabase `postgres`) to read tables under RLS | RPCs raise or act on zero rows if created by another role | Create all migrations in the SQL Editor as `postgres`; verification query `select rolname, rolbypassrls from pg_roles …` in §3.7; every function sets `search_path = public` |
| `ALTER TYPE … ADD VALUE` in a transaction | M2 fails or `waitlisted` unusable | M2 is a single statement run standalone; commit before M4/M5; verified via `pg_enum` |
| PostgREST error text reaches users (`NEAP_…:` prefix) | Confusing UI | `lib/rpc.js` parses the prefix before any user-facing message; pages updated in the same release as each RPC switch |
| Legacy SPA paths (direct `updateApplicationStaff`, `recordDocumentDecision`) coexist with triggers | Old builds hitting enforced transitions with staff lacking capabilities | Capability backfill grants all staff every staff capability (M1), so old and new behaviour match; triggers allow exactly the transitions the old UI produced (`submitted→under_review`, `under_review→approved/rejected/incomplete`, `draft→submitted`, `incomplete→submitted`); SPA release switches call sites to RPCs; only after that M12 removes direct grants |
| M12 applied before the RPC-based SPA build is live | `42501` errors on staff/student writes | M12 is last in the order (§3.7 Step 2); rollback in §3.6 |
| Column-grant approach and PostgREST `Prefer: return=representation` | RPC result reads unaffected; direct updates of non-granted columns return 42501 | `lib/rpc.js` maps `42501` to `NEAP_FORBIDDEN` |
| Unique index `applications_one_active_per_user_period` skipped due to legacy duplicates | Rule not enforced for a time | M4 raises a notice; pre-flight query in §3.7; RPC `submit_application`/`create_application` also checks in code inside the transaction; re-run creation after cleanup |
| `unique (application_id, document_type)` deferred | Duplicate document rows stay possible | RPCs always look up the existing row `for update` by `(application_id, document_type)` and reuse the oldest, so no new duplicates are created by RPC paths; duplicate report query provided |
| Existing `deleteApplicationRow` (admin direct DELETE on `applications`) cascades new history tables | Loss of history on a hard delete | Not changed in Phase 3 (out of audit scope); documented here as a Phase 4 candidate to replace with archive-only for admins; trigger `enforce_application_transition` cannot block DELETE, so this is flagged explicitly as a residual risk |
| Reporting RPCs bypass RLS | Data exposure if capability check forgotten | Every report RPC starts with `has_capability('report.view')`; views prefer `security_invoker` |
| Vision quota table written by `service_role` | Requires `20261213170000`-style grants; until applied, inserts fail with 42501 | M6 adds explicit grants; function treats quota-write failure as `unavailable` (advisory), never blocks capture |
| Push fan-out client-triggered | A missed client call leaves `push_status='pending'` | Notification row is the source of truth; in-app delivery unaffected; optional webhook noted in §7.4 |
| Laravel shared-DB scenario (Assumption B) | Laravel controllers would violate new guards | Blocked on D8; documented in §1.5/§5.6 |
| Timezone of `closes_at` conversion (`Asia/Manila`) | Off-by-hours on deadline | Derived only from the existing `application_deadline` setting; dates remain display/validation only until `require_period_window` is enabled; admin can edit in `upsert_program_period` |
| Free-text duplication in audit | PII minimisation gap | New RPCs write ids/codes only (§8); existing rows untouched |

### 10.2 SPA compatibility notes

- No page route, component or exported `lib/data.js` function name changes; each switch is internal to `lib/data.js` plus a new `lib/rpc.js` and `lib/notifications.js` table-read with fallback.
- `ApplicationDetail.jsx` / `Applications.jsx` currently call `updateApplicationStaff` for accept/forward/status/evaluation; the release that introduces RPCs replaces those four call sites with `accept_application`, `endorse_application`, `record_application_decision`, `save_application_evaluation`, `return_application_for_correction` and adds the waitlist decision option (UI work, tracked in the roadmap P1/P3 items; schema supports it now).
- Old build compatibility during rollout: because capability backfill gives all staff all capabilities and the transition table includes today's transitions, an un-refreshed PWA tab keeps working until M12; M12 must be applied only after the new service worker version is deployed and verified. `publicDocumentUrl` removal (P0) is independent.
- `capture.require_server_session` default `false` keeps the current capture path working `[D11 pending]`; the new path is used by the updated SPA as soon as released.

### 10.3 Laravel compatibility notes

- Under Assumption A (D8 → Laravel own database): zero Laravel changes required by Phase 3. Laravel's `DocumentAssessmentService` remains the Laravel-side advisory method; its results map to the same dimensions conceptually but are not written to Supabase tables.
- Under Assumption B (shared DB): `StaffController::updateStatus` (any status), `evaluate`, `forward`, `updateDocument`, `requestDocument`, `resolveRequest`, `StaffReleaseController`, `StaffServiceController` must call the corresponding RPCs or be restricted by the new guards; `AdminController::destroyUser` would receive `NEAP_INVARIANT` and must display it (it already refuses when records exist locally); `AdminController::updateSettings` writes `settings` directly and would need `set_setting` or column grants restored for the Laravel DB role. Assumption B is therefore explicitly out of scope until D8 is answered.

### 10.4 Phase mapping to the roadmap (`docs/system-audit-phase1.md` §13)

| Roadmap item | Phase 3 artefacts |
|---|---|
| P0.1 confirm/apply pending migrations | M0 verification queries (§3.7 Step 0); dead-code removals are code changes outside this document |
| P0.2 admin safety RPC/UI | M1 (`has_capability`), M11 (`admin_promote_account`, `admin_archive_account`, guarded `admin_delete_account`, `protect_last_admin` trigger), `profile_capabilities`; UI wired in P0 implementation |
| P0.3 transaction RPCs for document workflow | M6, M7 (`record_document_decision`, `receive_f2f_document`, `request_document`, `resolve_document_request`), M4 (`document_status_history`), M5/M7 archive RPCs, M8 notifications (P1 dependency: RPCs may be applied in P0 and notifications added in M8 — the RPC files create the helper calls only after M8, so the run order is M8 before the P1 portion; for a P0-only rollout, apply M1, M4, M6, M8 first, then the P0 subset of M5/M7/M11) |
| P0.4 transition function + triggers | M2 (enum), M4, M5 (`enforce_application_transition`, application RPCs) |
| P1.5 server capture sessions, atomic version submit, MIME/size, screening rows, quota | M6, M7 (`start_capture_session`, `submit_document_version`, `reopen_document`), `document-vision` update, `vision_usage_daily` |
| P1.6 history tables + backfill | M4 (all history/evaluation/endorsement/decision/waitlist tables + backfills), M5 (`save_application_evaluation`, `endorse_application`) |
| P1.7 capability model, assignment, queues | M1, M5 (`assign_application`), M11 (`admin_set_capabilities`), M13 indexes |
| P1.8 central notifications + push fan-out | M8, `push` function `notification_id` mode, SPA `lib/notifications.js` fallback |
| P1.9 remove renewal remnants | code-only; no schema in Phase 3 |
| P2.10 program periods/requirements/criteria/grant levels, snapshot, console | M3, M4 (`applicant_snapshot`), M11 config CRUD, M10 index/views |
| P2.11 SPA operational modules (beneficiaries, releases, service, reports) | M9, M10, §9 report RPCs |
| P2.12 pagination/keyset, composite indexes | §9.1, M13 |
| P2.13 privacy operations | settings retention keys only `[D13 pending]`; consent version, purge, DSAR, backup drill are Phase 4/separate |
| P3.14–16 UX refinements, Laravel parity | UI work; Laravel parity depends on D7/D8 |
| P4.17 QA matrix | §3.7 Steps 3–4 plus per-role test matrix in implementation phase |

### 10.5 Unverified items / assumptions to confirm before implementation

1. Production database state for `20261213170000` and `20261213180000` (must be checked with §3.7 Step 0; not probed in this research).
2. Whether the Supabase project's `postgres` role has `BYPASSRLS` (expected on Supabase; verify with the query in §3.7).
3. Duplicate active applications, duplicate document rows, and multi-approved-per-period rows in production data (§3.7 Step 1) — index and backfill behaviour depends on the results.
4. Exact text of `settings.academic_year`/`semester` values in production (the seed used in this document matches `20261213000000_init_neap.sql` seed data).
5. Whether Laravel is deployed against a live database (`[D8 pending]`).
6. The master-prompt numbering of decisions D2–D13 was mapped from `docs/system-audit-phase1.md` ("Open decisions") + `docs/workflow-reengineering-proposal.md`; topic labels in the register at the top should be checked against the master prompt wording before implementation.

---

## Change control

- This document is design-only. Every SQL object described here will be delivered as its own migration file under `supabase/migrations/` with header (purpose, pre-checks, rollback notes) for manual execution by Jumyr in the Supabase SQL Editor.
- No destructive change (column drop, enum recreation, delete, purge) is part of Phase 3.
- Published RPC signatures in §4.3 are the contract for SPA and future Laravel integration; deviations require a new revision of this document.
- Unanswered decisions D2–D13 remain configuration parameters with today's behaviour as the default; no policy is decided by this document.
