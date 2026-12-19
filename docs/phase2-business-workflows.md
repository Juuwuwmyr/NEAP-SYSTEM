# E-NEAP — Phase 2 Business Process Reconstruction

**Date:** 2026-12-19
**Status:** Design deliverable for review — read-only. No source code, migration, database or configuration was changed.
**Basis:** Approved findings in `docs/system-audit-phase1.md` (Phase 1) and the design proposal in `docs/workflow-reengineering-proposal.md` (sections 1–8).
**Standing constraints applied throughout:** exactly three roles (Admin, Staff, Student); no separate renewal form (approved scholars submit a complete new application with profile reuse, gated by `reapplication_open`); configurable program settings; configurable staff capabilities; separate status records per lifecycle stage with enforced transitions and history; AI advisory only; centralized notifications with delivery/read status; real-data reports; Philippine Data Privacy Act 2012 (DPA 2012).
**Notation:** Policy-dependent steps carry the decision ID, e.g. `[D3: ... — pending confirmation]`. D1 is confirmed (§9); D2–D13 are parameterized, never decided silently.

---

## 1. Scope, Actors and Status Model

### 1.1 Actors

| Role | Mandate in the workflow | Account origin |
|---|---|---|
| **Admin** | Configures the program (periods, requirements, criteria, grants, slots, waitlist settings), manages accounts and staff capabilities, publishes announcements, owns reports, audit and privacy operations. Admin panel only; admin implicitly holds all capabilities and every admin action is capability-logged. | Created or promoted by an existing admin via `account.manage` with explicit role/capability grant and reason. |
| **Staff** | Operates the queues: screening, document verification (online and F2F), evaluation, endorsement, final decision, beneficiary registry, grant allocation/release, service obligations, reports. Authority is the capability set granted by an admin, not `is_staff()` alone. | Created/promoted by an admin after identity validation, with capability set and reason logged. |
| **Student** | Registers (student role only), completes and submits applications, captures/uploads documents, corrects returned items, tracks status, receives notifications, views benefits and obligations, re-applies when allowed. | Public sign-up always creates `role = student`; cannot self-elevate. |

No fourth role exists. Legacy `application_type = 'renewal'` rows stay readable, but no renewal pipeline or renewal form is rebuilt: "renewal" is always re-application with profile reuse (§2 step 13).

### 1.2 Status domains (separated, never conflated)

Nine status domains answer nine different questions. Each has one owning writer, one current-state store and an append-only history. **No domain rewrites another domain's status:** a document decision never changes application status; approval never rewrites document status; a release never mutates the beneficiary record. Cross-domain gates are read-only checks.

| # | Domain | Question answered | Status set | Store (E = existing, N = new per audit §7.2) | Writers |
|---|---|---|---|---|---|
| 1 | **Application Status** | Where is the application in the pipeline? | `draft`, `submitted`, `under_screening`, `for_correction`, `under_evaluation`, `for_approval`, `approved`, `rejected`, `waitlisted` (soft archive is `is_archived` flag, not a status) | E: `applications.status` (enum extended) + N: `application_status_history` | Student: `draft→submitted`, `for_correction→submitted`. Staff RPCs for all other transitions. |
| 2 | **Document Verification Status** | Is this document accepted as evidence? | `not_uploaded` (derived: no row), `submitted`, `under_verification`, `verified`, `for_correction`, `rejected` | E: `application_documents.document_status`; E: history in `document_verifications` + `document_versions` | Student (new version only in `draft` or correction window); Staff `document.verify`, `document.receive_f2f`. |
| 3 | **Eligibility Status** | Did the applicant meet configured eligibility criteria at evaluation? | `pending` (cache only), `eligible`, `ineligible`; per-criterion result stored in the evaluation snapshot | E: `applications.eligibility` cache; N: `application_evaluations.eligibility` + `criteria_snapshot`; N: `eligibility_criteria` config | Evaluator via `save_evaluation` RPC only. Never set directly by approval (fixes B6). |
| 4 | **Evaluation Status** | Is there a current structured evaluation? | `not_started` (derived: no row), `recorded`, `superseded` | N: `application_evaluations` (append-only; `status` column proposed, superseded derived from latest `created_at` if preferred) | Staff `application.review` (split `evaluate` capability pending [D12]). |
| 5 | **Endorsement Status** | Has the evaluation been endorsed for decision? | `not_required` (period config), `pending` (derived), `endorsed`, `returned` | N: `application_endorsements` | Staff `application.endorse`; `returned` also requires `application.endorse` + mandatory remarks. |
| 6 | **Final Decision Status** | What final outcome was decided? | `none` (derived), `approved`, `rejected`, `waitlisted`; waitlist state = ranked-open / promoted (new `approved` decision) / closed (new `rejected` decision) | N: `application_decisions` (append-only, `decision`, `waitlist_rank`, `remarks`, `decided_by`); cached on E: `applications.status`, `reviewed_by/at`, `remarks` | Staff `application.decide` only. |
| 7 | **Beneficiary Status** | Is the scholar an active beneficiary for the period? | `active`, `inactive`, `withdrawn`, `graduated` | N: `beneficiaries` (unique `user_id + period`, unique `application_id`) | Created on approval by default (`register_beneficiary` step inside decision RPC); standing changes by `beneficiary.manage` (proposed capability, see §5) with reason. |
| 8 | **Grant Allocation Status** | Has a slot and amount been assigned for the period? | `pending`, `allocated`, `cancelled`, `closed` | N: `grant_allocations` (proposed table: beneficiary, period, grant level, amount, slot ref) against N: `grant_levels` config | Staff `release.manage` (split `grant.allocate` pending [D12]). |
| 9 | **Grant Release Status** | Has disbursement been scheduled, released, claimed or cancelled? | `scheduled`, `released`, `claimed`, `cancelled` | E: `scholarship_releases` extended with `beneficiary_id` / allocation link (audit §7.2) | Staff `release.manage` with reason mandatory for cancellation. |

Supporting records (not one of the nine): **Service obligations** remain in existing `service_activities` / `service_participations` (status vocabulary unchanged; SPA parity pending [D7]); **Document requests** remain in existing `document_requests` (`requested → submitted → resolved`); **Capture sessions** remain in existing `document_capture_sessions` plus new server-issued session RPC.

Rules that keep the domains trustworthy:

- Current-state columns are caches; history tables are authoritative. The owning RPC/trigger writes both plus `activity_logs` and `notifications` in one transaction (fixes A2, B3, C2).
- Transitions are validated server-side (RPC guard + transition trigger); RLS stays defense in depth. Illegal transitions fail with an actionable message (fixes B1, D1).
- Derived states (`not_uploaded`, `not_started`, `none`, `pending` endorsement) are computed, never stored as sentinel rows.
- Legacy mapping (no destructive migration): `under_review` → `under_screening` / `under_evaluation` / `for_approval` per proposal §4.4; `incomplete` → `for_correction`; `recommended_for_approval`, `forwarded_to_head`, `forwarded_at` backfilled into evaluations/endorsements/history then retired; `application_documents.verification_status` and `is_verified` synchronized by trigger then retired; `document_ocr_results` stays dormant [D10].

---

## 2. End-to-End Business Workflow — 13 Steps

Each step lists: Actor · Inputs · System checks · Outputs/records · Exceptions/parameters. All enforcement is server-side; UI only explains prerequisites.

### Step 1 — Program configuration (Admin)
- **Actor:** Admin (`config.manage`).
- **Inputs:** academic year, semester, `opens_at`/`closes_at`, re-application window; requirement set (key, label, mode `camera|gallery|f2f`, required flag, applicability, order, instructions); eligibility criteria (code, label, description, program/level, pass/fail vs scored [D4]); grant levels (amount, slots); endorsement-required flag [D2]; waitlist settings (rank visibility to student, override policy) [D1]; document rule and waivers on/off [D3].
- **System checks:** one period per AY/semester; `opens_at < closes_at`; re-application window valid; requirement keys unique per period; criteria codes unique; slots non-negative; a period with applications becomes an immutable snapshot (changes create a new configuration version); reason + audit on publish.
- **Outputs/records:** N `program_periods` (status `draft → open → closed → archived`), N `program_period_requirements`, N `eligibility_criteria`, N `grant_levels`; simple public keys remain in E `settings` during transition; `activity_logs`.
- **Exceptions:** no open period → students cannot start/submit (clear message); closing a period blocks new submissions but never blocks staff processing of existing applications; configuration edits never rewrite submitted applications (they keep their snapshot).

### Step 2 — Student registration and identity verification (Student; Admin/Staff)
- **Actor:** Student self-registration; identity checked by staff at screening and by admin for account actions.
- **Inputs:** email, password, full name, Student ID/LRN; privacy notice consent version.
- **System checks:** `handle_new_user` always creates `role = student`; Student ID/LRN uniqueness (`student_id_available` + unique index); email confirmation state honored; deactivated accounts signed out; archived accounts blocked; no client metadata can change role.
- **Outputs/records:** E `profiles` (role, active, archive flags); consent record attached to declaration and privacy notice version (DPA 2012 lawful basis; notice version stored with the application declaration in Phase 2+ schema work).
- **Exceptions:** duplicate Student ID/LRN rejected with clear message; email throttling surfaced; account promotion to staff/admin only via `account.manage` with capability set, reason and audit; promotion never automatic.

### Step 3 — Application completion (Student)
- **Actor:** Student (`application.submit`, owner only).
- **Inputs:** 6-step wizard (personal, address with dependent PSGC, education, family, guardian, declaration); profile blocks prefilled from E `applicant_profiles`, `educational_backgrounds`, `family_backgrounds`, `parents_guardians`.
- **System checks:** period open, or re-application open for previously approved scholars (`reapplication_open` + new period open); one active application (non-archived `draft`/`submitted`/in-flight) per user per period; required blocks complete; typed-name declaration + consent version present.
- **Outputs/records:** E `applications` row (`draft`, reference `NEAP-YYYY-#####` generated immediately); profile tables updated; `applicant_snapshot` frozen at submission (proposal R5) so later profile edits cannot rewrite history; drafts are private and never enter staff queues.
- **Exceptions:** closed period or `reapplication_open = 0` for an approved scholar → blocked with explanation; rejected applicant re-application timing [D5: immediate vs next period — pending confirmation]; abandoned draft → §6.7.

### Step 4 — Document submission (Student; Staff for F2F)
- **Actor:** Student (`document.capture`, owner); Staff (`document.receive_f2f`) records physical hand-over.
- **Inputs:** live-camera capture per configured requirement; gallery upload for LandBank; guardian ID 3-step flow (front, back, selfie—coupled unit); physical application form, affidavit and 2×2 photo handed in at the NEAP Office; server-issued capture session [D11].
- **System checks:** capture session ownership, expiry and single use (reject client-fabricated sessions per [D11]); file type/size validated server-side; SHA-256 recorded; duplicate-hash lookup advisory; vision screening stored as advisory only (never auto-approve/reject, never labeled fraud); verified documents locked; student edits only while `draft` or in a correction window; F2F receipt only for physical requirements and non-draft applications.
- **Outputs/records:** E `application_documents` row + E `document_versions` + E `document_capture_sessions`; advisory E/N `document_security_assessments`; matching E `document_requests` resolved on receipt; audit.
- **Exceptions:** expired session (§6.5); duplicate/invalid advisory (§6.4); draft documents stay out of staff queues until submission; a document decision never changes application status.

### Step 5 — Initial screening (Staff)
- **Actor:** Staff with `application.review`.
- **Inputs:** `submitted` queue (drafts excluded); applicant snapshot; requirement readiness from the period snapshot; open document requests.
- **System checks:** application is `submitted`; claim/assignment recorded (optional pool per config); identity/completeness review; return requires mandatory remarks; pass-to-evaluation requires the document rule satisfied — default all applicable required units `verified` (or waived by an authorized actor, if waivers enabled) [D3: all required documents verified before evaluation — pending confirmation].
- **Outputs/records:** transition `submitted → under_screening`; claim/assignment; `under_screening → for_correction` (remarks) or `under_screening → under_evaluation` (when gate met); N `application_status_history`; notification to student; audit.
- **Exceptions:** missing physical document → record F2F receipt when handed in and/or create a document request; unreadable/incorrect item → document `for_correction` and/or application `for_correction` (one action notifies the student with all remarks); corrections awaiting resubmission stay in their own queue; a "cancel correction and resume screening" action is optional and always logged.

### Step 6 — Document verification (Staff)
- **Actor:** Staff with `document.verify` (and `document.receive_f2f` for physical items).
- **Inputs:** shared document queue (excluding documents of draft applications) and the embedded checklist inside the application workspace (same workflow, same RPC); original file via short-lived signed URL; advisory screening indicators kept visually separate from official status; version history.
- **System checks:** capability; parent application in an active processing state; mandatory remarks for `for_correction`/`rejected`; explicit inspection confirmation replaces one-click verify (fixes D8); verified locks (`locked_at`); one active row per `(application_id, document_type)`; concurrency guarded by row lock/expected-status check.
- **Outputs/records:** E `document_verifications` row with `version_id`; E `application_documents.document_status` + `locked_at`; version status update + older versions superseded; staff assessment row; request resolution on verify; notification to student; audit; readiness recalculated (application status unchanged).
- **Exceptions:** reopen verified document with mandatory reason [D6: before decision only vs also after — pending confirmation]; invalid/duplicate handling (§6.4); guardian unit completes only when both `parent_id` and `guardian_selfie` are verified.

### Step 7 — Application evaluation (Staff)
- **Actor:** Staff with `application.review` (evaluation part; optional split `application.evaluate` pending [D12]).
- **Inputs:** application in `under_evaluation`; immutable snapshot; verified documentary evidence; configured criteria for the period snapshot; findings and recommendation (`recommend_approval` / `recommend_disapproval`).
- **System checks:** state is `under_evaluation`; document rule already satisfied (never bypassed); criteria results per configured criterion (no hardcoded criteria) [D4: official evaluation criteria — pending confirmation]; eligibility consistency (ineligible cannot carry `recommend_approval`); re-evaluation allowed only while `under_evaluation` and supersedes the prior record without deleting it.
- **Outputs/records:** N `application_evaluations` row (eligibility, recommendation, findings, `criteria_snapshot`) + cached `applications.eligibility` / `evaluation_remarks` / `evaluated_by/at`; transition to `for_approval` (endorsement pending or `not_required`); optional return `under_evaluation → for_correction` with mandatory remarks; history; notifications; audit.
- **Exceptions:** documentary problem found → return for correction; missing criteria configuration → evaluation blocked with configuration warning; evaluator holding `application.decide` may offer a combined evaluate-and-decide action that writes both records atomically [D12].

### Step 8 — Endorsement (Staff, if configured)
- **Actor:** Staff with `application.endorse`.
- **Inputs:** evaluation record(s), readiness summary, evidence; endorsement remarks.
- **System checks:** application in `for_approval`; latest evaluation recorded; capability; separation from evaluator when enabled [D12: separation of duties — pending confirmation]; mandatory remarks when returning.
- **Outputs/records:** N `application_endorsements` row (`endorsed` or `returned`); Endorsement Status updated; history; notification to `application.decide` holders (when endorsed) or back to evaluation queue (when returned); audit.
- **Exceptions:** returned → application returns `for_approval → under_evaluation` (remark visible to evaluator); if period config sets endorsement `not_required`, the endorsement step is skipped by config, not by UI choice [D2: whether endorsement is required and by whom — pending confirmation].

### Step 9 — Final decision: approved / rejected / waitlisted (Staff)
- **Actor:** Authorized approver holding `application.decide` [D2: authorized approver identity — pending confirmation].
- **Inputs:** decision (`approved` / `rejected` / `waitlisted`); remarks; waitlist rank/note when waitlisting; reference to the relied evaluation.
- **System checks:** state is `for_approval` (or `waitlisted` for promotion/closure); document rule satisfied [D3]; `eligibility = eligible` required to approve; endorsement satisfied if configured; rejection/closure reason mandatory; waitlist rank ordered per configured method; approver capability + separation-of-duties rule [D12]; slot check only informs the decision unless the program configures allocation-gated approval [D1 sub-parameter pending].
- **Outputs/records:** N `application_decisions` append-only row (with `waitlist_rank` when waitlisted); application status → `approved` / `rejected` / `waitlisted`; cache `reviewed_by/at/remarks`; history; beneficiary registration triggered on approval (Step 10 — default automatic, confirmation by `beneficiary.manage` configurable); student notification; audit.
- **Exceptions:** slots exhausted → approver may waitlist with rank [D1 confirmed: NEAP uses a ranked waitlist; automatic slot-exhaustion trigger vs approver choice — pending confirmation]; rejected is terminal (new application only [D5]); exceptional reopen `approved → for_approval` with mandatory reason preserves the prior decision and updates beneficiary/allocation records by status change, never deletion [D6].

### Step 10 — Beneficiary management (Staff; Admin oversight)
- **Actor:** Staff with `beneficiary.manage` (proposed; see §5); record auto-created on approval by default.
- **Inputs:** approved application, period, level, scholar identity; standing changes (reason mandatory).
- **System checks:** application `approved` and `eligibility = eligible`; unique beneficiary per `(user_id, period)` and per `application_id`; standing transitions limited to `active ↔ inactive ↔ withdrawn/graduated` with reason; no hard delete — reversal updates status to `withdrawn`.
- **Outputs/records:** N `beneficiaries` row; directory reads this table (not a live query over approved applications — fixes P9); history; notification to student; audit.
- **Exceptions:** duplicate beneficiary in same period → blocked; exceptional decision reopen → beneficiary marked `withdrawn`; standing rules beyond the listed values are not invented — any additional standing vocabulary requires confirmation.

### Step 11 — Grant allocation (Staff)
- **Actor:** Staff with `release.manage` (split `grant.allocate` pending [D12]).
- **Inputs:** active beneficiary, period, configured grant level (amount, slots), allocation remarks.
- **System checks:** beneficiary `active`; grant level active for period/level; slot availability (`grant_levels.slots` vs allocated count); one allocation per beneficiary per period; amount taken from configuration (manual override requires capability + reason).
- **Outputs/records:** N `grant_allocations` row (`pending` or `allocated`); slot count consumed; allocation status history; student notification; audit.
- **Exceptions:** no slot → allocation stays `pending` and the scholar may be waitlisted or remain pending per [D1] policy; beneficiary withdrawn → allocation `cancelled` with reason; missing grant configuration → blocked with configuration warning; allocation as gate for waitlist promotion is parameterized [D1].

### Step 12 — Grant release (Staff)
- **Actor:** Staff with `release.manage`.
- **Inputs:** allocation, tranche/schedule (configured), amount, release date, claim reference, notes.
- **System checks:** allocation `allocated`; amount ≤ un-released allocation balance; valid transitions only (`scheduled → released → claimed`; `cancelled` from `scheduled`/`released` with mandatory reason); duplicate tranche guard per allocation; period matches allocation.
- **Outputs/records:** E `scholarship_releases` (extended with `beneficiary_id`/allocation link; `recorded_by` kept); release history rows; student notification; Benefits view updated from records; audit.
- **Exceptions:** wrong amount or cancelled release → cancel the existing row with reason and record a new row; records are never overwritten; release for non-approved/non-allocated scholar is rejected server-side (fixes P9/BR11).

### Step 13 — Monitoring and "renewal" = re-application with profile reuse (Student; Staff; Admin)
- **Actor:** Student re-applies (`application.submit`); Staff maintains service obligations (`service.manage`) and produces reports (`report.view` / `report.export`); Admin monitors via reports/audit.
- **Inputs:** new period open + `reapplication_open = 1`; live profile data reused to prefill the new wizard; service activities/participations; prior application, beneficiary and release records.
- **System checks:** re-application gate for previously approved scholars; one active application per period; a new application row and new reference are created (never a renewal row); prior application snapshot stays immutable; consent re-affirmed; whether outstanding service obligations block or flag re-application is program policy and not invented here — pending confirmation.
- **Outputs/records:** new E `applications` (`draft`, new reference) through the full Steps 3–12 lifecycle; prior application/beneficiary/allocation/release records untouched; monitoring reports aggregated from real records per period.
- **Exceptions:** re-application closed → blocked with explanation and next window date; withdrawn/inactive beneficiary re-application feasibility left to office policy (parameterized); SPA parity for obligations/beneficiaries/releases/reports pending [D7].

---

## 3. Workflow Diagrams

### 3.1 Overall swimlane — Student, Staff, Admin

```mermaid
flowchart TB
  subgraph ADMIN["Admin — config.manage / account.manage / audit.view"]
    A1["Configure period, requirements, criteria, grant levels, slots"] --> A2["Open application period and re-application window"]
    A3["Create accounts and grant staff capabilities"]
    A4["Reports, audit log, privacy operations"]
  end
  subgraph STUDENT["Student — application.submit / document.capture"]
    S1["Registers (role = student)"] --> S2["Completes application, profile reused"]
    S2 --> S3["Submits application, reference kept"]
    S3 --> S4["Captures online docs; hands in F2F docs"]
    S5["Fixes returned items and resubmits"] --> S3
    S6["Tracks status, notifications, benefits"]
    S7["Re-applies when reapplication_open = 1"]
  end
  subgraph STAFF["Staff — capability-gated"]
    T1["Initial screening: application.review"] --> T2["Document verification: document.verify / document.receive_f2f"]
    T2 --> T3["Evaluation: application.review"]
    T3 --> T4["Endorsement if configured: application.endorse"]
    T4 --> T5["Final decision: application.decide"]
    T5 --> T6["Beneficiary and grant allocation"]
    T6 --> T7["Grant release: release.manage"]
    T7 --> T8["Service obligations and monitoring: service.manage"]
  end
  A2 --> S2
  S3 --> T1
  S4 --> T2
  T1 -->|"for_correction with remarks"| S5
  T3 -->|"for_correction with remarks"| S5
  T2 -->|"document for_correction or rejected"| S5
  T5 -->|"waitlisted: ranked backlog"| T5
  T5 -->|"approved"| S6
  T5 -->|"rejected with reason"| S6
  T6 --> S6
  T7 --> S6
  S7 --> A2
  ADMIN -.-> A4
```

### 3.2 Application lifecycle (including waitlisted, correction loop, re-application gate)

```mermaid
stateDiagram-v2
    [*] --> draft: student starts (period open or reapplication_open)
    draft --> draft: edit and save (private workspace)
    draft --> archived_draft: student withdraws draft
    archived_draft --> [*]
    draft --> submitted: explicit submit + declaration
    submitted --> under_screening: start screening (application.review)
    under_screening --> for_correction: return for correction (remarks mandatory)
    under_screening --> under_evaluation: pass to evaluation (document rule met, D3)
    for_correction --> submitted: student resubmits (same reference)
    under_evaluation --> for_correction: evaluator returns (remarks mandatory)
    under_evaluation --> under_evaluation: re-evaluation (new record, prior superseded)
    under_evaluation --> for_approval: evaluation recorded with recommendation
    for_approval --> under_evaluation: endorsement returned (remarks mandatory)
    for_approval --> approved: approve (application.decide, eligibility = eligible)
    for_approval --> rejected: reject (reason mandatory)
    for_approval --> waitlisted: waitlist with rank (D1 confirmed)
    waitlisted --> approved: promote when slot available (new decision row)
    waitlisted --> rejected: close waitlist (reason mandatory)
    approved --> for_approval: exceptional reopen (reason mandatory, D6)
    draft --> new_application: re-application in new period (new row, reapplication_open = 1)
    approved --> new_application: re-application in new period (profile reused)
    rejected --> new_application: new application (timing pending D5)
    new_application --> [*]
    note right of waitlisted : Ranked backlog; rank shown to student if configured
    note right of for_correction : Correction window; verified documents stay locked
```

### 3.3 Document verification lifecycle

```mermaid
stateDiagram-v2
    state "Not uploaded (derived)" as not_uploaded
    state "Submitted" as submitted
    state "Under verification" as under_verification
    state "Verified (locked)" as verified
    state "For correction" as for_correction
    state "Rejected" as rejected
    [*] --> not_uploaded
    not_uploaded --> submitted: student capture or gallery (valid session) or staff F2F receipt
    submitted --> under_verification: staff claims for review
    submitted --> verified: verify with inspection confirmation (document.verify)
    under_verification --> verified: verify (locks document)
    submitted --> for_correction: return (remarks mandatory)
    under_verification --> for_correction: return (remarks mandatory)
    submitted --> rejected: reject (reason mandatory)
    under_verification --> rejected: reject (reason mandatory)
    for_correction --> submitted: student resubmits new version
    rejected --> submitted: student submits replacement version
    verified --> under_verification: reopen for re-verification (reason mandatory, D6)
    verified --> [*]
    note right of verified : Document decisions never change application status
```

### 3.4 Evaluation, endorsement and decision lifecycle

```mermaid
flowchart LR
  E0["Application: under_evaluation"] -->|"save_evaluation (application.review)"| E1["application_evaluations row: eligibility, recommendation, findings, criteria snapshot"]
  E1 --> E2{"recommendation"}
  E2 -->|"recommend_disapproval"| F1["Application: for_approval (decision queue)"]
  E2 -->|"recommend_approval"| C1{"endorsement required by period config? D2"}
  C1 -->|"not_required"| F1
  C1 -->|"required: endorsement pending"| EN["Endorsement queue (application.endorse)"]
  EN -->|"endorsed"| F1
  EN -->|"returned with mandatory remarks"| E0
  F1 -->|"approve / reject / waitlist (application.decide, D12)"| D1["application_decisions append-only row"]
  D1 --> OUT["Application: approved / rejected / waitlisted"]
  OUT -->|"exceptional reopen with reason (D6)"| F1
```

### 3.5 Grant allocation and release lifecycle

```mermaid
flowchart TB
  subgraph AL["Grant Allocation Status — grant_allocations"]
    AP["pending"] -->|"allocate slot and amount (release.manage)"| AA["allocated"]
    AP -->|"cancel with reason"| AC["cancelled"]
    AA -->|"withdraw with reason"| AC
    AA -->|"period closed"| ACL["closed"]
  end
  subgraph RL["Grant Release Status — scholarship_releases extended"]
    RS["scheduled"] -->|"release recorded"| RR["released"]
    RS -->|"cancel with reason"| RC["cancelled"]
    RR -->|"claim confirmed"| RCL["claimed"]
    RR -->|"cancel with reason"| RC
  end
  AA -->|"create release, amount at most allocation balance"| RS
  ACL --> RC
```

### 3.6 Beneficiary, monitoring and re-application lifecycle

```mermaid
flowchart TB
  APPROVED["Application approved"] --> BEN["beneficiary: active (unique per user and period)"]
  BEN --> STAND{"standing event"}
  STAND -->|"deactivate with reason"| INACTIVE["inactive"]
  INACTIVE -->|"reinstate with reason"| BEN
  STAND -->|"decision reopen or withdrawal with reason (D6)"| WITHDRAWN["withdrawn"]
  STAND -->|"program completion"| GRADUATED["graduated"]
  BEN --> OBL["Service obligations recorded (service.manage; SPA parity pending D7)"]
  OBL --> MON["Monitoring and reports from real records"]
  BEN --> GATE{"reapplication_open = 1 and new period open?"}
  GATE -->|"no"| BLOCKED["Re-application blocked with explanation"]
  GATE -->|"yes"| REUSE["Profile data reused and prefilled"]
  REUSE --> NEWAPP["New application row and reference (draft)"]
  NEWAPP --> PROCESS["Steps 3 to 12 on the new application"]
  PROCESS --> BEN2["Separate beneficiary record for the new period"]
```

### 3.7 Correction and exception flows

```mermaid
flowchart TB
  X1["Document returned for correction"] --> X1A["Student sees remarks, resubmits new version, document returns to submitted"]
  X1A --> X1B["Verified documents stay locked; versions preserved"]
  X2["Document rejected with reason"] --> X2A["Replacement version required before document rule can pass"]
  X3["Application returned for correction"] --> X3A["Student fixes flagged items, explicit resubmit, same reference, re-enters screening queue"]
  X4["Advisory duplicate or invalid flag (SHA-256 or vision)"] --> X4A["Staff inspects original; advisory only, never proof of fraud"]
  X4A --> X4B["Staff decides: verify, for_correction, rejected, or reopen"]
  X5["Expired or invalid capture session"] --> X5A["Submission refused server-side; student restarts capture"]
  X6["Document request created"] --> X6A["requested to submitted to resolved on receipt or verification"]
  X7["Withdrawn or abandoned draft"] --> X7A["Owner archives draft; never visible to staff; period slot freed if confirmed"]
  X8["Waitlist promotion or closure"] --> X8A["Ranked backlog: promote to approved (new decision) or close as rejected with reason"]
  X9["Service role boundary"] --> X9A["Edge Functions limited to duplicate lookup and push fan-out; no state decisions"]
```

---

## 4. Role Workflows

### 4.1 Student workflow (registration → notifications → benefits → obligations → affidavit → re-application)

1. **Register and sign in:** public sign-up (student role forced), unique Student ID/LRN checked, email confirmation shown, privacy notice consent version recorded with the declaration.
2. **Dashboard (state-aware):** shows the next best action from the active period and real records — finish draft, wait for screening, fix flagged document, wait for decision, view release, or re-apply when open. Stages come from the active period configuration, not a fixed constant.
3. **Application wizard:** profile blocks prefilled (especially on re-application); inline validation; autosave indicator; explicit submit with typed-name declaration; reference number preserved for the life of the application.
4. **Requirements:** grouped by the configured requirement set (online live-camera, LandBank gallery, in-person items). Status shows official document status only; advisory indicators (image quality, possible duplicate) appear separately and never as fraud. Verified items lock; "Replace before verification" only inside allowed windows.
5. **Corrections:** a returned application or document shows staff remarks and a single resubmit path; resubmission creates new versions on the same documents and returns the same application to the screening queue.
6. **Tracking:** timeline built from `application_status_history`, evaluations and decisions (plus document event summary) instead of a fixed index map; shows plain-language state, decision remarks, waitlist explanation and, if configured, waitlist rank.
7. **Notifications:** central inbox (cross-device read/unread) plus push; deep links to the exact requirement or application step; announcements kept in a separate section.
8. **Benefits:** beneficiary status, grant allocation (amount for period/level) and release schedule/status read from real records; no renewal wording.
9. **Obligations:** service activities assigned and participation status/completion from records (SPA parity pending [D7]).
10. **Affidavit:** generated from profile data with the official template, printed and signed by hand, submitted physically at the NEAP Office as a configured F2F requirement; the system tracks receipt, not an electronic signature.
11. **Re-application (no renewal form):** once an approved scholar's new period is open and `reapplication_open = 1`, the student submits a complete new application with prefilled profile data. Prior application, beneficiary and release records remain unchanged (snapshot).
12. **Profile and settings:** email, Student ID, avatar, active sessions with remote sign-out, password reset; privacy notice and consent history visible; data-subject access/correction/export handled through office procedure and audit-logged export [D13 retention].

### 4.2 Staff workflow (queues → assignment → review → verification → evaluation → endorsement → decision when authorized → beneficiaries → releases → service → reports)

1. **Work queues as home:** New submissions (unassigned), Assigned to me, Documents pending verification, Corrections awaiting resubmission, Open document requests, Ready for endorsement (if configured), Ready for decision, Waitlist, Releases. Counts and ageing from records; drafts excluded from every count, list and queue.
2. **Capability-gated actions:** each queue/action checks the staff capability server-side; UI disables unavailable actions and explains what capability is missing.
3. **Assignment/claim:** staff claim an application or document (claim fields + history); admin-side assignment rules pending confirmation of queue ownership policy; concurrency guarded.
4. **Screening:** open submitted application → `under_screening`; verify snapshot identity/completeness; record physical document receipt; request missing documents; verify inline or in the shared queue; return for correction with mandatory remarks; pass to evaluation only when the document rule is met (disabled button lists unmet requirements).
5. **Document verification:** shared queue and embedded checklist call the same RPC; original file preview via signed URL; advisory screening clearly labeled; inspection checklist confirmation before verify; decisions on `verified / for_correction / rejected` with mandatory remarks for the latter two; reopen verified document with reason [D6].
6. **Evaluation:** structured form from configured criteria; findings; recommendation; re-evaluation while `under_evaluation`; return for correction when evidence fails.
7. **Endorsement (when configured):** review evaluation and evidence; endorse or return with mandatory remarks; respect separation of duties when enabled [D12].
8. **Final decision (only with `application.decide`):** approve (requires `eligible` + document rule + endorsement satisfied if configured), reject (reason mandatory), or waitlist with rank; promote/close waitlisted entries; exceptional reopen only with mandatory reason.
9. **Beneficiaries:** directory from `beneficiaries`; confirm/adjust standing with reason; no derived list over approved applications.
10. **Releases and allocations:** allocate slot/amount against configured grant levels; record scheduled/released/claimed/cancelled releases tied to the allocation; cancellation requires reason.
11. **Service obligations:** create activities, assign participants, update participation status (SPA module pending [D7]).
12. **Reports, messaging, notifications, audit:** reports from real records with export (`report.view` / `report.export`); own-conversation messaging; staff inbox includes decisions, assignments and queue events; audit view limited to summary fields unless granted.

### 4.3 Admin workflow (accounts → permissions → periods → requirements → criteria → grants → announcements → reports → audit)

1. **Accounts:** create staff/admin accounts; promote/demote with reason; activate/deactivate; archive/restore; hard delete refused when records exist (offer archive); last-active-admin invariant; step-up confirmation on sensitive actions.
2. **Staff capabilities:** per-account capability matrix
   (`application.review`, `application.endorse`, `application.decide`, `document.verify`, `document.receive_f2f`, `beneficiary.manage`, `release.manage`, `service.manage`, `report.view`, `report.export`, `audit.view`, `messaging`); defaults documented; every change audited with actor and reason; separation-of-duties policy configurable per program [D12].
3. **Program periods:** create AY/semester, open/close dates, re-application window, archive; one open period per AY/semester; period status `draft → open → closed → archived`.
4. **Requirements:** per-period requirement set (key, label, mode camera/gallery/f2f, required, order, applicability, instructions); guardian couple and LandBank rules configurable; snapshot frozen for submitted applications.
5. **Eligibility criteria:** per-program/level criteria (pass/fail vs scored/weighted thresholds) [D4].
6. **Grants and slots:** grant levels (amount per level), slots per period; waitlist rank visibility and override policy settings [D1]; document rule and waiver switch [D3]; endorsement requirement [D2].
7. **Announcements:** create, publish, archive; publishing creates notification rows for the configured audience; delivery summary.
8. **Reports:** program-wide summaries by period (applications by status, verified documents, beneficiaries, allocated/released amounts, obligations), exportable, built from records only.
9. **Audit and privacy:** append-only audit viewer with filters/pagination/export; consent and privacy notice versions; retention/purge schedule [D13: retention period — pending confirmation]; DSAR/export procedure; breach-response runbook; backup/restore drill.
10. **Dashboard:** configuration health (period open/closed, reapplication state, unverified queue, pending allocations/releases); no dead links; admin panel only (never silently performs staff actions without capability logging).

---

## 5. Role–Permission Matrix

Capability names follow `docs/system-audit-phase1.md` §4.2. `beneficiary.manage` is a proposed addition aligned with the proposal's `manage_beneficiaries`; its final naming and split from `release.manage` / `application.review` awaits [D12: separation of duties and capability split — pending confirmation]. Every write RPC/trigger checks `has_capability(auth.uid(), '<capability>')`; admin implicitly holds all capabilities.

| Module | Student | Staff (capability, grantable) | Admin | Capability names |
|---|---|---|---|---|
| Registration, own profile, sessions | ✔ own | — | ✔ read/manage via accounts | `account.manage` (admin), student-owned self-service |
| Application draft, wizard, submit, resubmit | ✔ own, `draft`/`for_correction` only | — | — (process only via panels) | `application.submit` |
| Capture/upload own documents, view own status | ✔ own, allowed windows only | — | — | `document.capture` |
| Accept/claim, screen, return for correction, pass to evaluation, evaluate | — | ✔ default, grantable | ✔ (logged) | `application.review` |
| Endorse evaluation | — | optional (default off; designated endorser only) | ✔ | `application.endorse` |
| Final decision, waitlist promote/close, exceptional reopen | — | optional; designated approver only [D2] | ✔ | `application.decide` |
| Verify/reject/return documents, reopen verified document | — | ✔ default, grantable | ✔ | `document.verify` |
| Record physical (F2F) document receipt | — | ✔ default, grantable | ✔ | `document.receive_f2f` |
| Document requests | — | ✔ via review | ✔ (logged) | `application.review` |
| Beneficiary registry and standing | — | optional | ✔ | `beneficiary.manage` (proposed) |
| Grant allocation and release schedule/claim/cancel | — | optional (finance-capable staff) | ✔ | `release.manage` |
| Service obligations activities/participations | — | optional | ✔ | `service.manage` |
| Reports (view / export) | — | ✔ grantable / ✔ grantable | ✔ | `report.view`, `report.export` |
| Program configuration: periods, requirements, criteria, grants, slots, document rule, waitlist settings | — | — | ✔ | `config.manage` |
| Accounts, roles, capabilities, last-admin/history guards | — | — | ✔ | `account.manage` |
| Announcements | read published | read own feed | ✔ | Admin-only (existing admin policy; no §4.2 name) |
| Messaging | ◐ own conversations | ◐ own | ◐ own | `messaging` |
| Notifications (own inbox, read state) | ✔ own | ✔ own | ✔ own | self-scoped (no capability) |
| Activity/audit log | — | optional summary only | ✔ full | `audit.view` |
| Privacy operations (consent/notice versions, retention, DSAR export) | ◐ own data export | — | ✔ | `account.manage` + admin policy [D13] |

Rules: least privilege by default; capability changes audited; decision requires `application.decide` and follows separation-of-duties config [D12]; admin actions always capability-logged; no capability grants access to another role's panel (role-strict routing preserved).

---

## 6. Exception and Correction Workflows

| Exception / correction | Trigger | System behaviour and checks | Statuses / records | Notification | Parameters |
|---|---|---|---|---|---|
| **Returned document** | Staff sets `for_correction` on document | Mandatory remarks; document unlocked for student resubmission only; verified siblings unaffected; version preserved | Doc → `for_correction`; `document_verifications` row; request resolved only on verify | Student: doc correction + deep link | — |
| **Rejected document** | Staff rejects invalid document | Mandatory reason; replacement version required; document rule cannot pass while rejected | Doc → `rejected`; verification row; readiness blocked | Student: document rejected | — |
| **Application returned for correction** | Screening or evaluation finds missing/incorrect items | Mandatory remarks; single action notifies student with all remarks; student edits allowed only in this state; resubmission keeps same reference and returns to screening queue | App → `for_correction` → `submitted`; history; docs unchanged unless separately flagged | Student: action required | Optional "cancel correction and resume screening" action logged |
| **Invalid / duplicate document (advisory)** | SHA-256 exact match or vision duplicate/type flag | Stored as advisory assessment only; staff inspect original via signed URL; never auto-negative; never described as fraud; staff decides | Assessment row linked to version; no status change until staff decision | Staff queue indicator only | Advisory wording reviewed for DPA/AI policy |
| **Expired capture session** | Server session past expiry or already used | Submission refused server-side; no document/version row created; student restarts capture | Session marked expired; audit entry | Inline student prompt (no push) | Server sessions mandatory vs dual-run [D11] |
| **Document request** | Staff requests a missing document | Creates request row; visible to student with instructions; auto-resolves on verified submission or F2F receipt; staff may resolve manually | E `document_requests`: `requested → submitted → resolved` | Student: document requested / resolved | — |
| **Withdrawn / abandoned draft** | Student archives/withdraws own draft | Stays owner-only; never enters staff queues or counts; deletion/archival rules and whether it frees the one-active-per-period slot to be confirmed | Draft archived (status remains `draft` or row removed); no staff record | None (staff never notified) | Slot freeing and retention of draft files [D13] |
| **Service role boundaries** | Edge Functions or service-role access | Service role limited to advisory duplicate lookup, push fan-out and scheduled maintenance; never decides state, never derives recipients from request bodies; all workflow decisions through capability-checked RPCs | `activity_logs`; Edge Function logs without PII bodies | — | Pending manual migration state confirmed before reliance (Phase 1 C6) |
| **Waitlist promotion / closure** | Slot becomes available, or approver closes waitlist | Promotion creates a new `approved` decision and keeps the waitlist decision; closure requires reason and creates a new `rejected` decision; ranked backlog ordering respected; student sees explanation and rank only if configured | App `waitlisted → approved` or `rejected`; new `application_decisions` row; history; beneficiary on approve | Student: waitlist promoted / waitlist closed | Automatic promotion vs manual approver action, override policy, rank visibility [D1 sub-parameters] |
| **Rejected applicant re-application** | New application after `rejected` | Whether a new draft is allowed immediately or only when re-application opens is not decided; system parameterizes the gate | New application row only when gate allows | Blocked explanation if closed | [D5: immediate vs next period — pending confirmation] |
| **Reopen verified document** | Authorized staff re-verifies | Mandatory reason; new verification row; prior verification rows and files unchanged | Doc `verified → under_verification` | Student informed | Allowed only before final decision vs also after [D6] |
| **Exceptional decision reopen** | `approved → for_approval` with reason | Prior decision preserved; beneficiary set `withdrawn`; allocations/releases handled by status change, never deleted | New history entries; beneficiary/allocation updates | Student informed of correction | Policy for reopening after release [D6/D2] |
| **Slot exhaustion** | Approval would exceed configured slots | Whether the system blocks, auto-waitlists or lets the approver waitlist is parameterized; allocation consumes slots | App `waitlisted` with rank; allocation `pending` | Student waitlist note | [D1 confirmed ranked waitlist; automated trigger policy pending] |

---

## 7. Notification Event Matrix

Notifications are rows in a central N `notifications` table (recipient, type, entity, title, body, link, `created_at`, `delivered_at`, `read_at`, `push_status`, idempotency key), created inside the business RPC/trigger transaction. Channels: **in-app** (always) and **push** (when the recipient has a live subscription, via the `push` Edge Function fan-out). **Email** is pending [D9: in-app + push only, or email as well — pending confirmation]; only auth-provider emails exist today.

| Event | Recipient | Channels | Deep link | Dedupe / idempotency |
|---|---|---|---|---|
| Application submitted (confirmation) | Student | in-app + push | `/student/tracking` | application id |
| New submission in screening queue | Staff with `application.review` | in-app + push | `/staff/applications/{id}` | application id |
| Application returned for correction | Student | in-app + push | `/student/application` | status history id |
| Application resubmitted from correction | Staff with `application.review` | in-app + push | `/staff/applications/{id}` | status history id |
| Document submitted for verification | Staff with `document.verify` | in-app (push optional) | `/staff/documents` | document id + version number |
| Document verified | Student | in-app | `/student/requirements` | document id + version |
| Document returned for correction | Student | in-app + push | `/student/requirements` | verification id |
| Document rejected | Student | in-app + push | `/student/requirements` | verification id |
| Document request created / resolved | Student | in-app + push | `/student/requirements` | request id + status |
| Physical document received | Student | in-app | `/student/requirements` | document id |
| Evaluation recorded: ready for endorsement | Staff with `application.endorse` | in-app + push | `/staff/applications/{id}` | evaluation id |
| Evaluation recorded: ready for decision (no endorsement configured) | Staff with `application.decide` | in-app + push | `/staff/applications/{id}` | evaluation id |
| Endorsement recorded | Staff with `application.decide` | in-app + push | `/staff/applications/{id}` | endorsement id |
| Endorsement returned to evaluation | Staff with `application.review` | in-app + push | `/staff/applications/{id}` | endorsement id |
| Decision: approved | Student | in-app + push | `/student/tracking` | decision id |
| Decision: rejected | Student | in-app + push | `/student/tracking` | decision id |
| Decision: waitlisted (explanation; rank if configured) | Student | in-app + push | `/student/tracking` | decision id |
| Waitlist promoted | Student | in-app + push | `/student/benefits` | new decision id |
| Waitlist closed as rejected | Student | in-app + push | `/student/tracking` | new decision id |
| Beneficiary registered / withdrawn | Student | in-app | `/student/benefits` | beneficiary id + status |
| Grant allocation created / updated / cancelled | Student | in-app + push | `/student/benefits` | allocation id + status |
| Grant release scheduled / released / claimed / cancelled | Student | in-app + push | `/student/benefits` | release id + status |
| Service activity assigned / participation verified | Student | in-app + push | `/student/obligations` | participation id + status |
| Announcement published | Configured audience (students / staff / all) | in-app (+push optional per publish) | role notifications page | announcement id |
| Account role, capability or active state changed | Affected user | in-app (+email pending D9) | `/profile` | audit log id |

Delivery and read model:

- **Read state** is server-side via `mark_notification_read` RPC (`read_at`), synced across devices; the client-derived feed and `localStorage` markers are retired after parity.
- **Delivery status:** `delivered_at` set when the in-app row is handed to the recipient session/fan-out; `push_status` ∈ `pending | sent | failed | skipped_no_subscription`; failed push does not block the in-app row.
- **No duplicates:** each business action writes at most one notification per recipient with a deterministic key `(event, entity_id, version_or_decision_id)`; retries of the same RPC are idempotent; internal queue notifications go to capability holders (or the assigned owner once assignment rules are confirmed), never to drafts.
- **No PII in push payloads** beyond a neutral title and deep link; sensitive remarks stay in-app behind authenticated fetch (DPA 2012).
- Announcements remain a separate section; publishing creates notification rows rather than relying on client-side detection.

---

## 8. Application Progress from Real Records

Rules: no hardcoded percentages, step indices or constant step labels. Every surface derives its progress from the active period configuration (or the application's submission snapshot) plus actual records. "Not uploaded", "not started" and "pending" are derived. Counts exclude drafts from staff surfaces always.

| Surface | Inputs (records) | Formula / derivation | Edge behaviour |
|---|---|---|---|
| **Student dashboard hero** | Active period status, latest application status + history, requirement units snapshot, evaluation/decision rows, beneficiary/allocation/release rows | `current_stage = highest stage in configured journey whose completion predicate is true`; `progress = completed_milestones / total_configured_milestones` (milestones = account ready, application submitted, documents complete, screening passed, evaluation recorded, decision recorded, benefit active — only stages configured/required are counted) | No application → "Start application" with period state; closed period → explanatory state; approved + `reapplication_open=1` → re-application prompt |
| **Application wizard** | Configuration section list + saved profile/application data | `completed_sections / total_sections`; a section is complete only when its required fields validate | Draft only; shows autosave state |
| **Requirements page** | Application requirement snapshot units, document rows, versions, requests | Header `verified_units / total_required_units`; tiles: submitted (includes `under_verification` and `verified`), verified, action required (`for_correction` + `rejected`), not submitted. Guardian `parent_id` + `guardian_selfie` count as one unit requiring both verified; waiver counts as satisfied only if configured [D3] | Legacy applications without snapshot → fall back to active period set and flag; F2F rows shown separately with pending/received states |
| **Student tracking** | `application_status_history`, `application_evaluations`, `application_decisions`, document event summary | Ordered timeline of real history entries (newest first) with actor role, timestamp, from→to status, remarks; correction appears as a return loop; decision shows remarks, waitlist note and rank if configured | Legacy rows without history → one synthetic "imported" history entry from available timestamps (`submitted_at`, `evaluated_at`, `reviewed_at`) |
| **Staff workspace readiness** | Snapshot units, document statuses, waivers, period config (endorsement required, document rule) | `ready_for_evaluation = verified_units + waived_units == total_required_units`; readiness summary `verified / required`; action enablement = state predicate ∧ capability ∧ prerequisite list (unmet items shown verbatim) | Draft never shown; missing period config → read-only warning and disabled actions |
| **Staff queues / dashboard counts** | Paginated filtered queries by status; documents by `document_status` excluding drafts; history for ageing | Counts only, no percentages; `ageing_days = now − status_changed_at` (cache column or latest history row) | Excludes drafts and archived items unless filter chosen |
| **Benefits** | Beneficiary, allocation, grant level for period/level, release rows | `entitlement = grant_levels.amount`; `allocated = allocation.amount`; `released = Σ(released + claimed release amounts)`; `remaining = allocated − released`; per-release status timeline | No beneficiary yet → explanation; waitlisted → waitlist explanation (+rank if configured) |
| **Obligations** | `service_activities`, `service_participations` (Laravel tables; SPA parity pending [D7]) | `completed / assigned` participations from records; no target count unless configured | 0 assigned → "no activities yet" |
| **Reports (staff/admin)** | Same records aggregated by period | Sums and counts only, period-scoped, same query for screen and export | No invented targets or estimates; empty period shows zero rows |

Implementation note: these derivations can live in read-only SQL views/RPCs (e.g., `application_readiness`) so all surfaces and both apps share one definition; additive `status_changed_at` cache is optional (Phase 1 §7.2 R1).

---

## 9. Open Decisions Register (D2–D13)

D1 is confirmed by the user: **NEAP uses a waitlist with ranking/order** (ranked backlog; promote to approved or close as rejected; student sees the explanation and rank when configured). Sub-parameters still pending: automatic slot-exhaustion trigger, promotion authority, override policy, rank visibility toggle.

| ID | Open question | Parameterized in this document as | Main references |
|---|---|---|---|
| D2 | Who is the authorized approver (`application.decide` holder — designated staff account vs admin capability), and is endorsement always required and by whom? | Config flag `endorsement_required`; approver capability granted explicitly; admin acting as approver requires logged capability | §2 steps 8–9; §4.2; §5; §6 |
| D3 | Document rule: must all applicable required documents be verified before evaluation/decision, do waivers exist and who may grant them? | Default "all required verified"; waiver path only if enabled; F2F pending handling | §2 steps 5–7, 9; §6.3; §8 |
| D4 | Official evaluation criteria (residency, enrollment, income threshold, academic standing, etc.): pass/fail vs scored, per program/level. | Criteria table and evaluation form driven by period config; no criteria hardcoded | §1.2; §2 step 1, 7; §4.3 |
| D5 | May a rejected applicant start a new application immediately, or only when re-application opens? | Re-application gate parameterized for rejected applicants as well as approved scholars | §2 steps 3, 9, 13; §6 |
| D6 | Re-verification of verified documents: only before final decision (recommended) or also after? Exceptional reopen of final decisions? | Reopen requires reason; scope (before/after decision; after release) configured per policy | §2 steps 6, 9, 10; §3.2; §6 |
| D7 | SPA/Laravel scope for Beneficiaries, Releases, Service and Reports parity. | Workflows specified once; SPA modules and Laravel maintenance mode pending decision | §4.2; §8 |
| D8 | Is the Laravel mirror a live production system with its own data, or a reference implementation? | Phase 2 workflows assume the Supabase SPA as the production product; Laravel treated as mirror until decided | Header; §1 |
| D9 | Notification channels: in-app + push only, or email as well (SMTP/provider)? | Matrix channels fixed to in-app + push; email column pending | §7 |
| D10 | Is OCR/data extraction in scope for the next release, or does `document_ocr_results` stay dormant? | OCR excluded from all workflows; advisory indicators only from vision/hash | §1.2 |
| D11 | Capture evidence: server-issued sessions mandatory immediately (client fallback rejected) or dual-run for one release? | Server session checks specified; rollout mode pending | §2 step 4; §6 |
| D12 | Separation of duties: must evaluator, endorser and final approver always differ, or configurable per program? Also capability split naming (`beneficiary.manage`, `grant.allocate`, `application.evaluate`). | SoD rule configurable; combined evaluate-and-decide allowed unless SoD enabled; proposed capability names marked | §1.2; §2 steps 6–8; §5 |
| D13 | Retention period for documents, capture data and audit logs (DPA 2012 retention/disposal); draft file retention. | No purge schedule assumed; privacy operations listed as admin responsibilities pending retention value | §4.1; §4.3; §6 |

---

*End of Phase 2 deliverable. This file is read-only research output; no source code, migrations, database or configuration were modified.*
