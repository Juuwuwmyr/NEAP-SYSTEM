# E-NEAP — Phase 1 System Audit & Improvement Plan

**Audit date:** 2026-12-18
**Mode:** Read-only. No source code, database schema, data or running configuration was changed for this audit.
**Scope:** `supabase-app/` (React + Supabase SPA, the production product), `supabase/` (migrations + Edge Functions), the Laravel/Inertia mirror at the repository root, and existing design docs (`docs/workflow-reengineering-proposal.md`, `docs/student-document-ux-redesign.md`).
**Method:** Direct inspection of routes, guards, data-access layer, pages, Edge Functions, SQL migrations (tables, RLS policies, triggers, RPCs, grants), Laravel controllers/middleware/services and page inventory. Live database state, Vercel environment and Supabase project secrets were not modified or probed.

> This document covers deliverables 1–13 requested before implementation. Items already analysed in `docs/workflow-reengineering-proposal.md` (problems **P1–P15**, **7 open decisions**) are referenced by ID rather than duplicated. Nothing in Phase 2–6 may start until the findings and the plan below are accepted and the open decisions are answered.

---

## 1. System Audit Report (Deliverable 1)

### 1.1 Verdict

The system has a solid, security-aware foundation: a three-role model, Row Level Security on every table, guard triggers that prevent students from elevating themselves or tampering with verified documents, private document storage with short-lived signed URLs, an append-only audit log, PWA installability, push and messaging. Student-facing flows are cohesive on mobile.

The audit nevertheless found that the platform is **not yet a configurable, auditable program system**. The highest-impact problems are:

1. **Two diverging implementations** (SPA and Laravel mirror) with separate databases and drifting rules; several operational modules exist only in Laravel.
2. **Workflow rules are enforced by UI guidance, not by the database.** Status transitions, evaluation before approval, document verification before evaluation and remarks requirements are not enforced server-side; the SPA writes several tables as separate client requests without a transaction.
3. **Program configuration is minimal and partly hardcoded** (6 settings keys; hardcoded semesters, school years, document lists, requirements and labels; no eligibility criteria, slots, requirement configuration or grant schedule).
4. **No lifecycle history, no staff capability model, no assignment/queues**, and "NEAP Head" is a boolean flag rather than an accountable role.
5. **Notifications are derived on the client** from a handful of tables with device-local read markers; there is no delivery/read status and no server fan-out.
6. **The SPA lacks the operational modules** for service obligations, releases and reports that Laravel already has (and admin dashboard links into staff routes it cannot open).
7. **Administrative safety gaps** in the SPA: no last-admin invariant and no "records exist" guard before hard account deletion (both exist in Laravel).

### 1.2 What works today (verified in code)

| Area | Working behaviour |
|---|---|
| Roles & routing | Exactly `student`, `staff`, `admin` in the `user_role` enum. `AuthContext` + `lib/roles.js` enforce one panel per role; wrong-role URLs bounce to the role home; deactivated accounts are signed out; archived accounts cannot sign in. |
| Registration | Public sign-up always creates `role = 'student'` via the `handle_new_user` trigger (metadata cannot escalate). Student ID/LRN uniqueness enforced with `student_id_available` and unique index. Friendly handling of Supabase email throttling. |
| Student profile protection | `protect_profile_fields` blocks non-admin changes to role, active flag, Student ID, email, archive flag; nobody can self-archive. |
| Student application | State-aware dashboard (hero, real progress from records, deadline/re-application gating), 6-step wizard with dependent PSGC address dropdowns, typed-name declaration, `submitted_at` stamp and `NEAP-YYYY-#####` reference numbers via sequence. Re-application for approved scholars gated by `settings.reapplication_open`. |
| Document capture | In-browser camera capture with client quality metrics and Gemini screening via `document-vision` (advisory, structured output, ID-type aware, duplicate SHA-256 check), private `documents` bucket, SHA-256 recorded, version rows, capture session rows, screening verdict stored with the capture. |
| F2F documents | Staff `recordDocumentReceived` only accepts physical rows, refuses camera/upload rows, updates document requests, logs and pushes. |
| Staff document decisions | Decisions `verified / for_correction / rejected / investigation`; remarks mandatory for correction/rejection; verified documents locked (`locked_at`) in both UI and DB trigger; version history and `document_verifications` history written; student sees status + remarks. |
| Student document UX | Checklist with per-document status, correction notes, version info, verified/locked states, gallery upload for LandBank, merged 3-step guardian ID + selfie. |
| Staff application workflow | Accept → evaluate (eligibility, recommendation, remarks) → endorse to NEAP Head → final decision; document request creation/resolution; physical document receipt; archive/restore. |
| Admin | Account directory with search/role/status filters, role change, activate/deactivate, archive/restore, delete via `admin_delete_account` RPC, password-reset email, announcements CRUD/publish/archive, activity-log viewer, 6 scholarship settings, admin dashboard with live counts. |
| Audit log | `activity_logs` append-only (insert own, no update/delete grants), trigger fills identity; coverage across auth, application, document, messaging, admin actions; message bodies intentionally excluded. |
| Messaging | Supabase-only direct messaging across roles: participant-private bodies, per-user message delete, per-user conversation archive/unarchive/delete (cleared-through watermark), realtime delivery, metadata-only audit. |
| Push | `push` Edge Function verifies caller is active staff/admin, derives recipients from DB records (never from request), dedupes and prunes dead subscriptions, web-push VAPID. |
| Sessions | `user_sessions` + heartbeat; sessions drawer lists devices and signs others out. |
| PWA | Manifest, service worker (version-stamped at build), installable, offline shell. |
| Laravel mirror | Runs the same domain with server-side validation (capture session expiry, transition guards in accept/forward), plus modules not yet in SPA: Beneficiaries, Service activities, Releases, Reports/export. |

### 1.3 Findings (prioritized)

Severity: **S1 critical / systemic**, **S2 high**, **S3 medium**, **S4 low/cosmetic**. Tags in brackets link to deliverables where the fix is detailed.

#### Architecture & duplication

| ID | Sev | Finding | Evidence / detail |
|---|---|---|---|
| A1 | S1 | Two parallel implementations with separate data stores. | SPA talks to Supabase Postgres; Laravel defaults to its own connection (`config/database.php` default `sqlite`; `.env.example` `DB_CONNECTION=sqlite`). Data, rules and modules diverge. `resources/js/Pages` mirrors `supabase-app/src/pages`, but Laravel has `Staff/Beneficiaries`, `Staff/Service`, `Staff/Releases`, `Staff/Reports` that the SPA does not. [D2, D13] |
| A2 | S1 | Business logic lives in the browser; multi-table writes are non-transactional. | `recordDocumentDecision` updates `application_documents`, inserts `document_security_assessments`, `document_verifications`, updates `document_versions`, `document_requests` and logs — as sequential PostgREST calls with `catch`/`console.warn`. Partial failure leaves inconsistent state (e.g. document verified but no verification history). Same pattern in `recordDocumentReceived`, `submitCapturedDocument`, `submitGalleryUpload`, `updateApplicationStaff`. [D8] |
| A3 | S2 | Capture session integrity is client-asserted in the SPA. | SPA inserts `document_capture_sessions` directly with anon key (owner insert/update RLS) and writes `integrity_check_results`, `status`, `capture_started_at`. Laravel validates token ownership and expiry server-side (`StudentDocumentController`). A modified SPA client can fabricate session evidence. [D9] |
| A4 | S2 | Rule drift between the two apps. | Laravel validates capture expiry; SPA does not. Laravel `destroyUser` refuses deletion when applications/releases/participations exist; SPA `deleteAccountAsAdmin` calls the RPC unconditionally. Laravel `wouldRemoveLastAdmin` exists; SPA has none. Laravel `AdminController` validates semesters from a hardcoded list; SPA `SEMESTERS` constant. Laravel reads `shs_benefit`, but `updateSettings` never saves it. [D8, D9] |
| A5 | S3 | Dead/unused code and artifacts. | Renewal remnants (`application_type` enum, `RENEWAL_DOCUMENTS`, `onlineKeysFor(isRenewal)` branch, `isRenewal` branching on pages, `renewalsPending` on staff dashboard) although renewal was retired. Essay column retired but still present. `publicDocumentUrl()` helper in `lib/data.js` builds a public URL for the private bucket and is unreferenced — remove to prevent misuse. Empty `supabase/functions/vision-probe/` directory. Ad-hoc `supabase/promote-account.sql`. Unused `document_ocr_results` table and `verification_state` enum. [D8] |
| A6 | S3 | Duplicate assessment concepts. | Laravel `DocumentAssessmentService` does local GD image statistics; SPA uses Gemini. Both write the same status columns with different semantics and methods. No single definition of "capture quality" vs "authenticity". [D6, D9] |

#### Business logic & workflow

| ID | Sev | Finding | Evidence / detail |
|---|---|---|---|
| B1 | S1 | No enforced application state machine. | `updateApplicationStaff` writes any status into `applications`; only `protect_application_fields` guards non-staff. Laravel `updateStatus` accepts any of the 6 statuses from any state (e.g. approved → draft). No DB trigger/RPC rejects illegal transitions. [D5] |
| B2 | S1 | No enforced prerequisites: documents → evaluation → endorsement → decision. | Staff "Record final decision" modal can approve an application with unverified or missing documents; `evaluate`, `forward` and status updates do not check document status. The workflow stepper is guidance only. [D5, D6] |
| B3 | S1 | No lifecycle history beyond free-text audit log. | Only the current row in `applications` and `document_verifications`; no `application_status_history`, no evaluation/endorsement/decision records with actor, timestamp, remarks, and the exact document versions seen. Findings cannot be reconstructed as structured data for reports. [D8] |
| B4 | S1 | Every staff member has every authority. | RLS uses `is_staff()` for all staff writes. Any staff can evaluate, endorse to "NEAP Head" (a boolean, not a person or role), approve/reject, verify documents, record F2F receipts and (in Laravel) manage releases/service. No capability model, no assignment, no separation of duties, no conflict-of-interest record. [D4] |
| B5 | S2 | Required reasons not enforced server-side. | SPA status modal allows `rejected`/`incomplete` with empty remarks; Laravel `updateStatus` remarks optional. Only document decision remarks are validated (client-side only). [D5] |
| B6 | S2 | Approval has no eligibility consistency rule. | SPA auto-sets `eligibility: 'eligible'` when status becomes approved; Laravel does not. Ineligible + approved is possible through direct writes or the Laravel path. [D5] |
| B7 | S2 | Hardcoded scholarship rules. | Requirements, document labels, physical vs online split, guardian ID types (12), school years, semesters and step list are constants in `constants/scholarship.js` (mirrored in Laravel `DocumentRequirements` / controllers). No admin configuration for requirement sets, eligibility criteria, slots, grant amounts per program/level, or application periods. [D8] |
| B8 | S2 | Program settings are a flat key/value bag with 6 keys. | `academic_year, semester, application_deadline, college_benefit, office_hours, reapplication_open`. One deadline string (no open/close period, no time, no per-AY/semester periods, no archive of past periods). `shs_benefit` referenced by Laravel benefits page but not editable. [D8] |
| B9 | S2 | Operational modules missing from the SPA product. | Service obligations management, scholarship releases, beneficiary directory and reports/exports exist only in Laravel. SPA students read releases/activities, staff/admin cannot maintain them in the product. Admin dashboard links to `/staff/documents` which admin routes cannot open. [D2, D13] |
| B10 | S3 | Rejected applicants and re-application policy ambiguous. | Approved scholars are gated by `reapplication_open`; rejected/incomplete applicants can start a new application immediately. One application per user per period is not enforced. [D5; decision D5 in proposal] |
| B11 | S3 | Staff dashboard shows a retired metric. | `renewalsPending` counts `application_type === 'renewal'` rows that the retired flow no longer creates. [D8] |

#### Database

| ID | Sev | Finding | Evidence / detail |
|---|---|---|---|
| C1 | S2 | Status logic split across columns and enums. | `applications.status`, `eligibility_status`, `recommended_for_approval`, `forwarded_to_head`, `evaluated_by/at`, `reviewed_by/at` are loose columns with no constraints relating them. `application_documents` carries `is_verified` + `verification_status` + `document_status` + `locked_at` that can disagree. [D7, D8] |
| C2 | S2 | Multi-table invariants are not atomic. | See A2. Verification decision, document status and version status should change in one transaction. `record_received` same. [D8] |
| C3 | S2 | Unbounded list queries. | SPA fetches all applications, all documents, all profiles, all announcements and up to 300 audit logs, then filters client-side; no pagination/keyset. Scales poorly with years of records. [D8] |
| C4 | S3 | Missing history/config tables. | No tables for: program periods, requirement definitions per period, eligibility criteria, staff capabilities/assignments, evaluations, endorsements, decisions, status history, beneficiaries, grant allocations/schedule, notification records, message (already present). [D8] |
| C5 | S3 | Settings is untyped `key/value` text. | No type, description, validation or audience; public `select` policy exposes all keys to anon. Fine for public config, risky once internal settings are added. [D8, D9] |
| C6 | S3 | Pending manual migrations. | Project records show `20261213170000_edge_function_service_role_grants.sql` (service-role table grants) and `20261213180000_profile_avatars.sql` were prepared for manual run in the Supabase SQL Editor. Until applied, Edge Function duplicate lookups log 42501 and avatar uploads fail. Production state must be confirmed before relying on them. [D9] |

#### Security & privacy

| ID | Sev | Finding | Evidence / detail |
|---|---|---|---|
| D1 | S1 | Client-authoritative workflow & capture (A2/A3/B1/B2). | A malicious authenticated staff or student client can perform any write its RLS permits, in any order. RLS is row-scoped, not workflow-scoped. Server-side RPCs with `SECURITY DEFINER` + checks are required for every state-changing workflow. [D9] |
| D2 | S2 | Admin safety invariants missing in SPA. | No last-active-admin guard (demote/deactivate/archive/delete the final admin), no refusal to hard-delete accounts with records (Laravel has both). `admin_delete_account` cascades auth.users and linked records; audit log keeps entries with null user. [D9] |
| D3 | S2 | Vision screening abuse/cost surface. | `document-vision` authenticates and validates input but has no per-user rate limit/quota; each call invokes Gemini. A student can loop captures. Recommend per-user daily quota and payload size cap, plus advisory-only enforcement (already advisory). [D9] |
| D4 | S2 | Privacy operations incomplete (Data Privacy Act 2012). | No recorded consent version, no privacy notice versioning, no retention/erasure schedule, no data-subject access/export workflow, no breach-response runbook, no documented backup/restore test. Documents include government IDs and guardian selfies (sensitive personal information). [D9] |
| D5 | S3 | PII in audit properties. | Some audit entries store remarks/reasons and setting values. Acceptable for audit, but personal data minimization should be reviewed and retention defined. Message bodies are correctly excluded. [D9] |
| D6 | S3 | Dead `publicDocumentUrl` helper. | Unreferenced helper that would create a public URL for a private bucket; delete it. [D9] |
| D7 | S4 | Publishable Supabase URL/key hardcoded as fallback. | Publishable key is not a secret and RLS is the boundary, but production builds should fail closed if env vars are absent. [D9] |
| D8 | S3 | One-click document verify. | `quickVerify` on `ApplicationDetail` records `verified` without opening the review sheet. It logs and is staff-only, but it bypasses deliberate inspection and remarks. Require confirmation and an explicit inspection checklist (or remove in favour of the review sheet). [D6, D11] |
| D9 | S3 | No explicit server-side MIME/size verification for uploads. | Client checks type/size; bucket limits 15 MB and allow-lists MIME types; storage policies scope by folder uid. Add server-side verification for gallery uploads and reject SVG/HTML-like payloads. [D9] |

#### UX & operations

| ID | Sev | Finding | Evidence / detail |
|---|---|---|---|
| E1 | S2 | "More" bottom sheet lacks swipe-to-dismiss. | `MobileBottomNav` has backdrop tap, Escape/close and safe-area padding but no drag-to-dismiss gesture requested in the UX requirements. [D10] |
| E2 | S2 | Student progress/stages partly hardcoded. | Dashboard stage list is fixed to a 6-step constant; Tracking maps status → fixed index. It derives done flags from records (good) but cannot reflect configured requirement sets or configured workflow stages. [D10, D8] |
| E3 | S3 | Notifications are device-local and student-only. | Student feed is computed in the browser from application/docs/requests/announcements/deadline; read markers in `localStorage` (not synced across devices). Staff/admin bell shows announcements only; no inbox for decisions/assignments; no delivery/read status; push is best-effort. [D8, D10] |
| E4 | S3 | No 2FA, no re-authentication for sensitive admin actions. | Password reset email and sign-in are standard; session listing/revocation exists. Admin role changes and deletions do not require confirmation of identity. [D9, D12] |
| E5 | S3 | Staff processing has no ownership, ageing or queues. | Applications list is a flat table; no "assigned to me", no SLA/ageing indicator, no saved views per stage, no realtime refresh, no bulk document actions. [D11] |
| E6 | S3 | Admin configuration surface is thin. | Settings page edits 6 keys only; no program periods, requirements, eligibility criteria, slots or staff permissions console. Users page has no "create staff/admin account" flow (Laravel does) and no explanation of validation for promoted accounts. [D12] |
| E7 | S4 | Admin dashboard dead link. | Open Requests stat card links to `/staff/documents`; admin guard bounces to `/admin`. [D12] |
| E8 | S4 | Laravel and SPA UI parity drift. | New designs (dashboard hero, institutional staff portal) are applied to SPA first; Laravel pages lag. Maintenance cost grows with every feature. [D2] |

### 1.4 Broken / degraded items

- Production state of two migrations (service-role grants, avatars) must be confirmed; duplicate-document detection and avatar uploads degrade gracefully until they are applied.
- Admin dashboard "Open Requests" link (E7).
- SPA hard-delete of accounts with history (D2).
- `shs_benefit` exists in Laravel benefits but cannot be configured anywhere (B8).
- Retired renewal metrics/branches still visible in code paths (A5, B11).

### 1.5 Duplicate implementations (inventory)

| Concern | SPA | Laravel | Divergence risk |
|---|---|---|---|
| Auth / registration | Supabase GoTrue + trigger | Breeze + users table | Separate user stores |
| Application workflow | `lib/data.js` + pages | `ApplicationController`, `StaffController` | Transition guards differ |
| Document capture & assessment | Browser + Gemini Edge Function | Server upload + GD analysis service | Different evidence model |
| Staff operations | Dashboard, Applications, Documents | + Beneficiaries, Service, Releases, Reports | Feature gap |
| Admin | Users, Announcements, Settings, Activity | Same + create user, last-admin guard, hard-delete guard | Safety gap |
| Notifications | Derived client feed + localStorage | Laravel notifications page | Semantics differ |
| Print/PDF | `pdf-lib` filling `public/pdf` templates | Same templates | Keep single template source |

### 1.6 Unnecessary / legacy modules to retire (only after approval)

- Renewal remnants listed in A5 (policy: scholars submit a complete new application; keep history readable, remove active code paths).
- `publicDocumentUrl` helper.
- Empty `vision-probe` function folder.
- `document_ocr_results` table / `verification_state` enum (either use or drop in a later, backed-up migration).
- `supabase/promote-account.sql` ad hoc script (replace with audited admin flow).

---

## 2. Existing and Proposed Architecture (Deliverable 2)

### 2.1 As-is

```
Student/Staff/Admin browser (React 18 SPA, Vite, Tailwind, PWA + Service Worker)
   │  supabase-js (anon key + user JWT)
   ├─► Supabase Auth (GoTrue)  ── trigger handle_new_user ──► profiles
   ├─► PostgREST (RLS + guard triggers) ──► PostgreSQL (core schema, messaging, settings, logs)
   ├─► Storage: private `documents` (signed URLs), public `avatars`
   ├─► Realtime (messaging only)
   └─► Edge Functions (Deno):
         document-vision  → Gemini (advisory screening, duplicate hash lookup via service role)
         push             → web-push (VAPID) to push_subscriptions
Laravel 13 + Inertia mirror (separate app + separate DB by default)
   └─ Controllers, Blade/Inertia pages, DocumentAssessmentService, public/pdf templates
```

Weakness: no server-side domain layer between the browser and PostgREST; rules are spread across RLS, triggers, UI code and a second app.

### 2.2 Proposed (target) — incremental, stack-preserving

```
Browser (same React SPA; mobile-first, PWA)
   │
   ├─ Reads: PostgREST with RLS (row scoping unchanged) — paginated
   └─ Writes: transaction RPCs (SECURITY DEFINER, service logic in PostgreSQL)
         start_capture_session, submit_document_version, record_document_decision,
         receive_f2f_document, submit_application, accept_application, save_evaluation,
         endorse_application, record_application_decision, assign_staff_task,
         manage_release, manage_service_activity, mark_notification_read, ...
   │
Supabase
   ├─ PostgreSQL: existing tables preserved; new normalized tables (periods, requirements,
   │  criteria, capabilities, evaluations, endorsements, decisions, status_history,
   │  beneficiaries, grant_schedule, notifications) + state-machine trigger function
   ├─ Auth (unchanged; three roles)
   ├─ Storage (private documents; signed URLs only)
   ├─ Edge Functions: document-vision (advisory, quota-limited), push (server-notified),
   │  optional notification fan-out on insert trigger / webhook
   └─ Audit: activity_logs (append-only) + structured status/document history tables
Laravel mirror: kept working during transition as reference/offline admin tool;
   converged only by explicit decision (see D2/D7 in workflow proposal).
```

Design principles:
- Client never decides a transition; it requests an action. RPC re-checks actor capability, current state, prerequisites and writes all related rows atomically.
- RLS stays as defence in depth.
- Configuration is data, not constants; historical periods are immutable snapshots so past applications keep their requirement set and criteria.

---

## 3. Complete Business Process Workflows (Deliverable 3)

Notation: **As-is → To-be** (changes only).

### 3.1 Student registration & account
1. Sign-up (email, password, full name, unique Student ID/LRN) → Supabase Auth → `profiles(role=student)`.
   To-be: same, plus consent record (privacy notice version) and verified email state shown.
2. Admin validates identity in office, promotes to staff/admin only after validation (never automatic).
   To-be: explicit "promote with capability set + reason" via RPC, logged; last-admin invariant.

### 3.2 Application lifecycle
As-is: ensureApplication (draft; re-application gate for approved scholars) → wizard saves profile/education/family (upserts per step) → declaration signed → submit (status `submitted`, `submitted_at`). Staff accept → `under_review`, evaluate (eligibility + recommendation + remarks), optional endorse (`forwarded_to_head`), final decision status approved/rejected/incomplete (remarks optional). Student can edit only draft/incomplete.
To-be: same steps, with server-validated submission (declaration present, required profile blocks complete, period open, one active application per user per period), immutable snapshot of period requirements at submission, explicit transition RPC, mandatory remarks for rejected/incomplete, structured status history, document-verification prerequisite enforced before evaluation and before approval (policy decision P1/P3), optional assignment and capability checks.

### 3.3 Document verification
As-is: student captures (camera) → client quality + Gemini advisory → session + upload + version + document row → staff queue → staff opens review (or one-click verify) → decision → verified locks document; correction/rejection sends remarks to student; student resubmits a new version.
To-be: server-issued capture session (token, expiry) → server records submission/version atomically → screening results stored as advisory assessments (capture quality, identification/duplicate, OCR, risk, official verification kept separate) → assigned queue → staff decision via RPC (records decision, version status, security assessment, request resolution, history, audit, notification) → student notified centrally. Re-verification records a new decision without mutating history.

### 3.4 Evaluation, endorsement, decision
As-is: same staff member can do all three; no prerequisites; "NEAP Head" is a flag.
To-be: capabilities `evaluate`, `endorse`, `approve`; evaluator saves structured evaluation (criteria scores per configured criteria, findings, recommendation); endorser endorses (optionally different person); approver decides; every step stored with actor/time/remarks; decision guard requires documents policy satisfied and (if required) endorsement.

### 3.5 Grant release & beneficiary
As-is (Laravel only): staff records releases per student/period (amount, status scheduled/released/claimed/cancelled).
To-be: beneficiaries derived from approved applications per period; grant schedule configured per program/level/period; releases created against beneficiary + allocation, with status transitions and audit; SPA gets the workflow; student sees entitlement and release history.

### 3.6 Service obligations
As-is (Laravel only): staff creates activities, assigns participants, updates participation status.
To-be: same via RPCs in SPA, with participation status transitions and completion tracked per scholar per period.

### 3.7 Notifications
As-is: client-derived feed; localStorage read; web push best-effort.
To-be: `notifications` table (recipient, type, title, body ref, entity, delivery channels, read_at, delivered_at, push status); created inside the business RPC/trigger in the same transaction; Edge Function fan-out for push; student/staff/admin bell reads the table (cross-device read state); existing derived feed becomes a migration fallback.

### 3.8 Announcements, messaging, sessions
Unchanged in flow; announcements get optional notification row per publish; messaging stays participant-private.

---

## 4. Three-Role Permission Matrix (Deliverable 4)

### 4.1 As-is (effective, via RLS + UI)

Legend: ✔ allowed · ◐ own/limited · ✖ not allowed.

| Capability | Student | Staff | Admin | Anon |
|---|---|---|---|---|
| Register account (student only) | ✔ | – | – | ✔ |
| View/edit own profile & application | ◐ | ✖ | ✖ | ✖ |
| Sign declaration / submit application | ◐ | ✖ | ✖ | ✖ |
| Capture/upload own documents (unlocked) | ◐ | ✖ | ✖ | ✖ |
| View all applications / documents | ✖ | ✔ | ✔ (RLS) — but SPA panel ✖ | ✖ |
| Accept, evaluate, endorse, decide applications | ✖ | ✔ (all staff) | RLS ✔ / SPA ✖ | ✖ |
| Document decision / verify / F2F receipt | ✖ | ✔ | RLS ✔ / SPA ✖ | ✖ |
| Request documents | ✖ | ✔ | ✖ SPA | ✖ |
| Manage announcements | ✖ | ✖ (read own feed) | ✔ | public read published |
| Manage accounts (role, active, archive, delete) | ✖ | ✖ | ✔ (no last-admin guard) | ✖ |
| Edit settings (6 keys) | ✖ | ✖ | ✔ | public read |
| View activity logs | ✖ | ✔ read | ✔ read | ✖ |
| Messaging | ◐ participants | ◐ participants | ◐ participants | ✖ |
| Releases / service / beneficiaries / reports | ◐ own read | Laravel only | Laravel only | ✖ |
| Push subscribe / sessions | ◐ own | ◐ own | ◐ own | ✖ |
| Document admin-delete / hard-delete app | ✖ | ✖ | ✔ | ✖ |

### 4.2 Proposed capability model

Capabilities are assigned to staff accounts by an admin (`profile_capabilities` + `staff_capabilities` defaults per role; admin implicitly has all). Every RPC checks `has_capability(auth.uid(), '<cap>')`.

| Capability | Student | Staff (default set configurable) | Admin |
|---|---|---|---|
| `application.submit` (own) | ✔ | – | – |
| `document.capture` (own) | ✔ | – | – |
| `application.review` (accept + evaluate) | – | ✔ (grantable) | ✔ |
| `application.endorse` | – | optional | ✔ |
| `application.decide` | – | optional (separate from review/endorse) | ✔ |
| `document.verify` | – | ✔ (grantable) | ✔ |
| `document.receive_f2f` | – | ✔ (grantable) | ✔ |
| `release.manage` | – | optional | ✔ |
| `service.manage` | – | optional | ✔ |
| `report.view` / `report.export` | – | ✔ (grantable) | ✔ |
| `config.manage` (periods, requirements, criteria, grants, slots) | – | – | ✔ |
| `account.manage` | – | – | ✔ (last-admin & history guards) |
| `audit.view` | – | optional (summary) | ✔ |
| `messaging` | ◐ own conversations | ◐ own | ◐ own |

Rules: least privilege by default; capability changes are audited; decision requires `application.decide` and cannot be performed by the same person who evaluated if separation-of-duties is enabled (config); admin never silently performs staff actions without capability logging.

---

## 5. Application State Transition Diagram (Deliverable 5)

### 5.1 As-is

```
draft ──submit──► submitted ──accept──► under_review ──decision──► approved
  ▲                  │                       │                         │
  └──(student, ◐)────┴───────(staff free write any status)──────────► rejected
                                           └────────────────────────► incomplete ──(student edits/resubmit)──► submitted
```
No guard prevents `approved → draft`, `rejected → approved`, editing after approval, or approval with pending documents. Student status writes are restricted by trigger to `submitted`/`incomplete` themselves; staff writes are unrestricted.

### 5.2 Proposed (enforced in RPC + trigger)

| From | Action | To | Actor capability | Guards |
|---|---|---|---|---|
| — | start | `draft` | student | period open (or re-application open for approved scholars); no other active application in period |
| `draft` | submit | `submitted` | student | declaration signed; required profile blocks complete; period open; at least the submission-minimum requirements configured |
| `draft`/`incomplete` | student edits | same | student | allowed only in these states |
| `submitted` | accept/assign | `under_review` | `application.review` | assigned staff or unassigned pool |
| `submitted`/`under_review` | request documents / mark incomplete | `incomplete` | `application.review` | remarks mandatory; returns to `submitted` on resubmit |
| `under_review` | save evaluation | `under_review` | `application.review` | evaluation record created; criteria snapshot |
| `under_review` | endorse | `under_review` | `application.endorse` | recommendation = recommended; docs policy satisfied |
| `under_review` | approve | `approved` | `application.decide` | eligibility = eligible; docs verified (policy); endorsement if required by config; remarks optional/required by config |
| `under_review` | reject | `rejected` | `application.decide` | remarks mandatory |
| `approved` | create beneficiary/grant | (beneficiary lifecycle) | `release.manage` | period closed or config allows |
| `rejected` | new application | new `draft` | student | policy decision D5 (immediate vs wait next period) |
| any non-final | archive (soft) | unchanged | staff/admin | audit; restorable |
| `approved` | new application (new period) | new `draft` | student | `reapplication_open = 1` (existing gate) |

Implementation: `enforce_application_transition()` trigger validates `OLD.status → NEW.status` against the table above and role capability; all multi-row actions go through RPCs. Direct table UPDATE is revoked for workflow columns, or the trigger raises on unapproved transitions.

---

## 6. Document Verification Workflow (Deliverable 6)

### 6.1 Dimensions kept separate (required)

| Dimension | Question | Source of truth | Shown to student as |
|---|---|---|---|
| Capture quality | Is the image legible, uncropped, glare-free? | Client metrics + vision + staff | Advisory status only (not "official") |
| Identification / duplicate | Is this the same image already submitted? Is it the right document type? | SHA-256 exact match; vision classification (advisory) | "Possible duplicate / needs review" |
| OCR / data extraction | Do the printed fields match the application? | Future (`document_ocr_results`) | Only if enabled |
| Risk indicators (tampering) | Are there signs of edits/screens/AI? | Vision + staff | Never worded as proof of fraud |
| Official verification | Did authorized staff verify this document? | `document_verifications` + `document_status` + `locked_at` | "Verified" / "For correction" / "Rejected" |

Rule: AI output is advisory and never auto-approves, auto-rejects an application, or triggers a punitive label. Current SPA blocks submission only for clearly rejected captures per vision design (that is capture-level feedback, not an official rejection) — keep, but store as advisory and allow staff override path.

### 6.2 As-is flow

```
start capture (client session) → camera frame(s) → client quality metrics + vision (Gemini)
  → if blocked by vision → retake
  → upload blob to private bucket → document row + version + session marked submitted
  → staff queue (submitted / under_verification)
  → staff opens review → decision (verified | for_correction | rejected | investigation) + remarks
  → verified locks document; student sees status/remarks; resubmission creates new version
F2F: staff marks received (no screening fields) → verify decision later
```

### 6.3 Proposed flow changes

1. `start_capture_session` RPC issues server session (owner, document_type, expiry, nonce) and stores `started_at` server-side.
2. `submit_document_version` RPC validates session ownership/expiry/one-time use, stores file metadata + hash + client metrics, inserts document/version atomically, marks session `submitted`, transitions document to `submitted`.
3. Screening call remains separate and advisory; its result is stored in `document_security_assessments` (`assessment_method = 'vision' | 'staff_review'`) instead of only inside session JSON.
4. Queue shows: age, student, requirement, advisory indicators, duplicate flag, version count; capture quality and risk are visually distinct from official decision.
5. Decision RPC `record_document_decision` performs in one transaction: document update, lock on verify, assessment row (staff), verification history row, version status + supersede older, resolve open requests on verify, notification row, audit entry.
6. Re-verify/reopen: admin or capability `document.reopen` unlocks with reason, appended to history.
7. Guardian flow: `parent_id` (front+back) + `guardian_selfie` remain one guided flow; each part keeps its own version history.

---

## 7. Database ERD (Deliverable 7)

### 7.1 Core existing (simplified)

```
auth.users 1─1 profiles (id, email, full_name, student_id_no, role enum student|staff|admin, is_active, avatar_url, is_archived, archived_at)
profiles 1─1 applicant_profiles / educational_backgrounds / family_backgrounds / parents_guardians
profiles 1─n applications (id, user_id, application_type, school_year, semester, reference_no,
        status enum, eligibility enum, evaluation_remarks, recommended_for_approval, forwarded_to_head,
        evaluated_by/at, forwarded_at, remarks, declaration_*, submitted_at, reviewed_by/at, is_archived)
applications 1─n application_documents (document_type enum, submission_type enum, file_*, sha256_hash,
        received_at/by, is_verified, verification_status enum, document_status enum, current_version,
        capture_session_id, camera_security_status, authenticity_assessment, image_quality_status,
        duplicate_status, submitted_at, locked_at, last_assessed_at, verified_by/at, remarks)
application_documents 1─n document_versions (version_number, file_*, sha256_hash, capture_session_id,
        uploaded_by, uploaded_at, version_status)
application_documents 1─n document_security_assessments / document_verifications / document_ocr_results
profiles 1─n document_capture_sessions (token, application_id, document_id, document_type, status,
        timestamps, device_information, integrity_check_results, ip_address)
applications 1─n document_requests (document_type, status, message, resolved_at)

profiles 1─n scholarship_releases (application_id?, school_year, semester, amount, status enum, release_date, notes, is_archived)
service_activities 1─n service_participations (user_id, status, verified_by/at, is_archived)

profiles 1─n announcements? (author), activity_logs (append-only; actor identity via trigger)
settings (key PK, value text)
push_subscriptions (user_id, endpoint, keys)
user_sessions (user_id, device, last_seen, revoked_at...)
conversations 1─n conversation_participants (archived_at, cleared_at, cleared_through_message_id)
conversations 1─n messages 1─n message_reads / message_deletions
```

### 7.2 Proposed additions (non-destructive; existing tables reused)

```
program_periods (id, academic_year, semester, opens_at, closes_at, reapplication_opens_at,
                 status draft|open|closed|archived, created_by, timestamps)
program_period_requirements (id, period_id, requirement_key, label, submission_mode camera|gallery|f2f,
                 required boolean, sort_order, config jsonb)  -- snapshot copied to applications on submit
eligibility_criteria (id, period_id, program/level, code, label, description, active)
application_criteria_results / evaluation records:
  application_evaluations (id, application_id, evaluator_id, eligibility, findings, recommendation,
                 criteria_snapshot jsonb, created_at)
  application_endorsements (id, application_id, endorsed_by, remarks, created_at)
  application_decisions (id, application_id, decided_by, decision approved|rejected|incomplete,
                 remarks, created_at)
application_status_history (id, application_id, from_status, to_status, actor_id, capability,
                 remarks, created_at)  -- written by RPCs
profile_capabilities (profile_id, capability, granted_by, granted_at, revoked_at)
grant_programs / grant_levels (id, period_id, level college|shs, amount, slots, active)
beneficiaries (id, user_id, application_id, period_id, level, status, created_at)
grant_releases (extend/replace scholarship_releases usage: beneficiary_id, allocation, status schedule)
notifications (id, user_id, type, entity_type, entity_id, title, body, link,
                 created_at, read_at, delivered_at, push_status)
document_screening_results (optional: promote session JSON into rows linked to version_id)
```

Add constraints: one active (draft/submitted/under_review) application per user per period; unique `beneficiaries(user_id, period_id)`; FKs for history tables; indexes on queue filters (`applications(period_id,status,created_at)`, `application_documents(document_status,submitted_at)`); approval consistency check.

---

## 8. Database Improvement Recommendations (Deliverable 8)

Ordered by dependency and risk:

1. **Workflow RPCs first (no schema change required for some):** `submit_application`, `accept_application`, `save_evaluation`, `endorse_application`, `record_application_decision`, `record_document_decision`, `receive_f2f_document`, `archive/unarchive` — each transactional, capability-checked, writing `activity_logs` + notifications + history.
2. **History tables** (`application_status_history`, `application_evaluations`, `application_endorsements`, `application_decisions`): preserve all existing rows by backfilling a synthetic "imported" history entry from current `applications` columns (no data loss, no destructive migration).
3. **Configuration tables:** `program_periods`, `program_period_requirements`, `eligibility_criteria`, `grant_levels`, `profile_capabilities`. Migrate current `settings` keys into a default period; keep `settings` for simple public values during transition.
4. **Beneficiary & grant structure:** introduce `beneficiaries` and extend releases mapping to period/beneficiary while preserving existing `scholarship_releases` rows; migrate view for student benefits.
5. **Notifications table** and remove client-derived feed once parity verified.
6. **Capture integrity:** server capture sessions stored via RPC; move screening JSON to structured rows; add quotas.
7. **Document/application schema cleanup (later, backed-up, reversible):** drop retired columns/types after code no longer references them (`essay`, renewal enum values usage, `document_ocr_results` if unused, duplicate verification columns) — never in the same migration as feature work.
8. **Pagination:** keyset-friendly composite indexes; SPA queries use `.range()` / filters server-side.
9. **Apply pending migrations** (`edge_function_service_role_grants`, `profile_avatars`) in Supabase SQL Editor and verify with a read-only check; prepare rollback notes.
10. **Retention & backup:** define retention for documents/capture data/audit; verify Supabase PITR/backup; document restore drill.

All production DDL is delivered as SQL files for manual execution in the Supabase SQL Editor, with a backup/verification step before destructive changes (per standing rule).

---

## 9. Security Assessment (Deliverable 9)

### 9.1 Controls already in place

- RLS on all tables; owner-scoped rows; staff/admin scoping via `is_staff()`/`is_admin()` requiring active, non-archived profile.
- Guard triggers on profiles, applications, documents and document versions block student self-elevation, tampering with verified/locked documents, and staff-field spoofing.
- Private document bucket; short-lived signed URLs; folder-scoped storage policies; no client delete policy on documents.
- Append-only audit log with trigger-populated identity; message bodies excluded.
- Edge Function authentication by caller JWT and DB-derived recipients; service-role used only where required.
- Role-strict routing in SPA; deactivated/archived accounts locked out; session heartbeat with remote revoke.

### 9.2 Gaps and remediation

| Risk | Rating | Remediation (phase) |
|---|---|---|
| Client-ordered multi-table writes / forged capture sessions | High | Transactional RPCs + server capture sessions (Roadmap P0/P1) |
| No state-machine enforcement (approval without verification, illegal transitions) | High | Transition trigger + RPC guards + mandatory remarks (P0/P1) |
| Last-admin lockout / hard delete of accounts with history | High | RPC guards mirroring Laravel + UI disable; require reason (P0) |
| No capability separation (all staff can approve) | High | `profile_capabilities` + RPC checks (P1) |
| Vision function quota abuse / cost | Medium | Per-user daily quota table + payload cap + 429 response (P1) |
| PII lifecycle: consent version, retention, DSAR, breach runbook | Medium | Consent version on declaration; retention policy doc + scheduled purge; export RPC; incident checklist (P2) |
| PII in audit properties | Medium | Minimization pass; define retention; restrict `activity_logs` staff read to summary fields or add column-level policy (P2) |
| Public URL helper / hardcoded public key fallback | Low | Remove helper; env-only build check (P0) |
| Admin actions without step-up / confirmation | Medium | Confirmation modal with typed reason; optional re-auth for role change/delete (P2) |
| Off-site backups / restore test | Medium | Document and test restore (P2) |
| Upload content sniffing | Medium | Validate MIME from file signature server-side (RPC/Edge) + bucket restrictions (P1) |

DPA 2012 mapping: lawful basis & notice (declaration/consent record), purpose limitation (documents only for scholarship evaluation), minimization (do not collect police/NBI clearances unless configured; no essay), retention & disposal (policy + purge job), security measures (RLS, private storage, least privilege capabilities, audit), data subject rights (access/export/correction via office procedure + system export), breach response (runbook + notification plan). AI outputs are advisory and must not be described to applicants as proof of fraud — current vision wording already says staff reviews; keep this in copy review.

---

## 10. Student Portal UI/UX Recommendations (Deliverable 10)

Preserve the current design language (institutional, mobile-first, clean). Improvements:

1. **Bottom navigation**: keep 5 items; complete the "More" sheet with drag/swipe-to-dismiss, smooth snap, focus trap, `env(safe-area-inset-bottom)` (already present), and active-pill behaviour unchanged.
2. **State-aware dashboard**: keep the hero and real-data progress; drive stages and requirement summary from the active period configuration and actual records (no hardcoded step labels); show next best action per state (finish draft, wait, fix flagged document, wait for release, re-apply when open).
3. **Notifications inbox**: central `notifications` table; per-item read/unread synced across devices; deep links to requirement/application; keep announcement section separate.
4. **Requirements**: group by configured requirement set; show separate advisory indicators (image quality, possible duplicate) distinctly from official status; clear correction instructions; version history accessible.
5. **Application**: autosave indicator per step, resume where left; validation messages inline; show locked state after submission with link to tracking; remove all renewal wording.
6. **Tracking**: timeline reflects real history entries (status history + decisions) instead of fixed index mapping; show decision remarks and who/when at office level.
7. **Benefits/Obligations**: show grant entitlement per period, release schedule/status, service obligation progress from records; no renewal references.
8. **Profile/Settings**: show email, Student ID, avatar, sessions; password reset; privacy notice and consent history.
9. **Accessibility & performance**: 44px touch targets, contrast for muted text on white cards, reduced-motion support for sheets, image lazy loading, skeleton states, offline-safe error states.

---

## 11. Staff Portal UI/UX Recommendations (Deliverable 11)

1. **Work queues as home**: Dashboard becomes queues: New submissions (unassigned), Assigned to me, Documents pending verification, Corrections awaiting resubmission, Open document requests, Ready for endorsement, Ready for decision, Released/claimed. Each with counts, ageing and filters; realtime refresh or short polling.
2. **Application review workspace**: single page with tabs: Application data, Requirements (official status + advisory indicators clearly separated), Evaluation (structured criteria per config), Endorsement, Decision, History. Stepper remains guidance; disabled actions explain the unmet prerequisite instead of failing silently.
3. **Document verification workspace**: list + detail drawer with document image, capture metadata, advisory screening (quality / duplicate / risk labeled as advisory), version history, decision form with mandatory remarks for correction/rejection. Replace one-click verify with a confirm step that records the inspection checklist.
4. **Capabilities**: hide/disable actions the account lacks (`application.decide`, `document.verify`, `release.manage`, …); show why in tooltip/notice.
5. **Operational modules**: Beneficiaries, Service obligations, Releases, Reports/export built in SPA with the same institutional styling; tables paginated and filterable server-side.
6. **Batch and assignment**: claim/assign application, bulk document queue actions where safe, saved filters.
7. **Consistent states**: loading skeletons, empty states with next step, explicit error banners with retry; no dead links (admin link handling for admin role or remove ADMIN_LINK from staff nav since routing forbids it).
8. **Mobile**: card lists (already present), sticky action bar in detail views with primary action only, bottom-sheet forms.

---

## 12. Admin Portal UI/UX Recommendations (Deliverable 12)

1. **Configuration console** replacing the 6-key settings page:
   - Program periods (create AY/semester, open/close dates, re-application window, archive).
   - Requirements per period (key, label, mode camera/gallery/f2f, required, order, instructions, active ID types).
   - Eligibility criteria per program/level.
   - Grant levels, amounts, slots.
   - Public settings (office hours, deadline display, reapplication toggle) retained.
2. **Staff permissions**: per-account capability matrix with defaults, expiry (optional) and last-admin protection; explicit confirmation for role promotion.
3. **User accounts**: create staff/admin accounts (Laravel has it; SPA should match via admin RPC/invite), last-admin invariant, hard-delete blocked when records exist (offer archive instead), reason required for archive/delete, step-up confirmation.
4. **Notifications & announcements**: announcement composer preview, schedule/publish, archive; announcement publishing creates notification records; delivery summary.
5. **Audit log**: server-side filters (date range, role, category, action, actor, entity), pagination, export (CSV/printable), per-entity timeline links; clearly read-only.
6. **Dashboard**: fix "Open Requests" link; add program-period selector; show configuration health (period open/closed, pending grants, unverified docs); keep the institutional hero.
7. **Reports**: program-wide summaries (applications by status/period, verified docs, beneficiaries, released amounts, service completion) with export, built from real records.

---

## 13. Prioritized Development Roadmap (Deliverable 13)

Rules applied: preserve stack; keep Laravel working; no mock data; no destructive migration without approval/backup; manual SQL for production; module by module with QA after each.

### P0 — Safety and correctness foundation (before any new feature)
1. Remove dead/misleading code: `publicDocumentUrl`, renewal-only branches/metrics (keep data), empty `vision-probe`, ad-hoc SQL script. Confirm/apply pending migrations (`edge_function_service_role_grants`, `profile_avatars`) with verification.
2. Admin safety RPC/UI: last-active-admin guard, refuse hard delete when records exist, confirmation + reason, block dead `/staff/documents` link.
3. Transaction RPCs for existing document workflow: `record_document_decision`, `receive_f2f_document`, `archive/unarchive` (with audit + notification + history). Keep SPA API compatibility; adjust `lib/data.js` to call RPCs.
4. Enforced transition function + guard trigger on `applications` with mandatory remarks for rejected/incomplete and approval/eligibility consistency; `updateApplicationStaff` routes through RPC.

### P1 — Workflow integrity and traceability
5. Server capture sessions + atomic `submit_document_version` (SPA parity with Laravel validation); MIME/size server validation; advisory screening rows; vision quota.
6. History tables + backfill: `application_status_history`, `application_evaluations`, `application_endorsements`, `application_decisions`; structured evaluation form; prerequisites (documents verified before evaluation/approval per decisions).
7. Capability model (`profile_capabilities`) + RPC checks + UI gating; assignment/claim of applications; queue views.
8. Central `notifications` table + creation inside RPCs + cross-device read + push fan-out; migrate student bell/feed; staff/admin inbox.
9. Remove renewal remnants from UI/copy (both apps), clean constants where superseded by config.

### P2 — Configurability and operations
10. `program_periods`, `program_period_requirements`, `eligibility_criteria`, `grant_levels`; snapshot on submission; admin configuration console; settings migration.
11. SPA operational modules: Beneficiaries, Releases (grant schedule), Service obligations, Reports/export; student Benefits/Obligations updated to real period data.
12. Pagination/keyset for all large lists; composite indexes; query cache adjustments.
13. Privacy operations: consent version, retention policy + purge, export/DSAR tool, audit PII minimization, backup/restore doc.

### P3 — UX refinements
14. Mobile More sheet swipe-to-dismiss; tracking from real history; dashboard stages from config; accessibility pass; form autosave indicators.
15. Staff work-queue home and application workspace tabs; document verification workspace polish; admin console polish.
16. Laravel parity decisions executed (either feature-parity for remaining pages or explicit maintenance mode) per D7.

### P4 — QA across three roles
17. Test matrix per module: student submission/doc states, staff review/decision/prereqs, admin config/accounts, RLS negative tests, transaction failure tests, notification delivery/read, mobile viewport checks, PDF template filling, build for both apps. Report pass/fail with evidence.

Each phase ships: changed files, migrations (SQL for manual run), API/RPC contract changes, test results, known limitations, remaining tasks.

---

## Open decisions required before Phase 2 implementation

> **RESOLVED 2026-12-18:** All open decisions are answered. The source of record is `docs/decision-register.md` (D1–D13): D1 = waitlist with rank per period; D2–D13 = approved as proposed. The list below is kept for history only.

In addition to the **7 decisions** recorded in `docs/workflow-reengineering-proposal.md` (waitlist, approver/capability model, all-documents-verified rule, official evaluation criteria, rejected-applicant re-apply timing, re-verification rules, Laravel parity scope), confirm:

1. **Laravel database** — is the Laravel mirror a live production system with its own data, or a reference implementation? (Determines whether it stays dual-run or enters maintenance mode.)
2. **Notification channels** — in-app inbox + web push only, or email as well (requires SMTP/provider)?
3. **OCR** — is data extraction from documents in scope for the next release, or should `document_ocr_results` stay dormant?
4. **Capture evidence policy** — should server-issued sessions become mandatory immediately (with client fallback rejected), or dual-run for one release?
5. **Separation of duties** — must the evaluator, endorser and final approver always be different staff, or configurable per program?
6. **Retention period** for documents, capture data and audit logs.

---

## Change control for the next phases

- No schema change without a SQL migration file and a backup/verification note; production DDL run manually by Jumyr in the Supabase SQL Editor.
- No destructive migration, data deletion or column drop without explicit approval.
- Published RPC signatures documented per phase; existing SPA calls preserved or shimmed.
- Every phase ends with build verification for both apps and a test report; no claim of completion without checks.
- Working panels, design language and existing functionality are preserved unless a change is explicitly scoped.
