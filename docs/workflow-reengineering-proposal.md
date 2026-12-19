# E-NEAP Application Processing Workflow Reengineering

**Design proposal for review — no application code has been changed.**

Scope: the Supabase SPA (`supabase-app/`) and its Laravel mirror in this repository. Both are inspected against the live schema in `supabase/migrations/20261213000000_init_neap.sql`, `supabase-app/src/lib/data.js`, the staff pages, the Laravel `StaffController` / `StaffDocumentController` / `StaffBeneficiaryController` / `StaffReleaseController`, and the student pages.

Existing operational policies that this proposal keeps intact:

- NEAP has no renewal form. An approved scholar submits a complete new application once the admin opens re-application.
- Online requirements are live-camera captures (guardian ID in 3 steps) plus the LandBank screenshot from the gallery; the application form, affidavit and 2×2 photo are handed in physically at the NEAP Office.
- Document files are stored with immutable versions and a private storage bucket; verified documents are locked from student edits.
- AI/camera screening is preliminary assistance only; staff record every decision.
- Admin accounts stay in the admin console (one panel per role); staff accounts own the staff panel.

---

## 1. Analysis of the current workflow

### 1.1 Modules today

| Module | SPA (`supabase-app`) | Laravel mirror | What it actually does |
|---|---|---|---|
| Application Management | `pages/staff/Applications.jsx` | `Staff/Applications.jsx` | Lists **all** applications (including drafts), accept action, archive/delete |
| Application Processing | `pages/staff/ApplicationDetail.jsx` | `Staff/ApplicationDetail.jsx` | Synthetic 4-step tracker (Received → Evaluation → Endorsement → Final decision), inline document checklist, evaluation modal, decision modal, document requests |
| Document Verification | `pages/staff/Documents.jsx` | `Staff/Documents/Index.jsx`, `Show.jsx` | Cross-application document queue with decision + history + versions (recently refined) |
| Beneficiaries | **not present** (dashboard counts only; link points to Applications) | `Staff/Beneficiaries/Index.jsx` | Derived dynamically as "students with any approved application" |
| Releases | **not present** (read-only student side/dashboard summary) | `Staff/Releases/Index.jsx` | Records `scholarship_releases` rows |
| Service obligation | student side only | `Staff/Service/Index.jsx`, `Show.jsx` | Activities and participations |
| Reports | not present | `Staff/Reports/Index.jsx` | CSV reporting |
| Admin console | `pages/admin/*` | `Admin/*` | Users, announcements, settings, activity logs |

The SPA staff navigation (`layouts/StaffLayout.jsx`) exposes only Dashboard, Applications and Document Verification. Beneficiaries, Releases, Service and Reports exist only in Laravel. This parity gap matters because the SPA is the deployed portal.

### 1.2 How an application moves today

The database stores only one workflow field on `applications`:

`status ∈ { draft, submitted, under_review, approved, rejected, incomplete }`

Everything else is encoded through flags on the same row:

| Field | Meaning today |
|---|---|
| `eligibility ∈ { pending, eligible, ineligible }` | Evaluation outcome |
| `evaluation_remarks` | Evaluation findings |
| `recommended_for_approval` (boolean) | Evaluator recommends approval |
| `forwarded_to_head` / `forwarded_at` | "Endorsement" to the NEAP Head |
| `evaluated_by` / `evaluated_at` | Evaluator identity/date |
| `reviewed_by` / `reviewed_at` | Final decision actor/date |
| `remarks` | Free-text remarks reused for returns and decisions |
| `submitted_at` | Student submission timestamp |

The Application Detail page synthesizes a four-step tracker from these flags:

- **Received** — current while `status` is `submitted` **or `draft`**; "accepted" by setting `status = under_review`.
- **Evaluation** — done when `eligibility ≠ pending` or `evaluation_remarks` is filled.
- **Endorsement** — current when recommended and not yet `forwarded_to_head`.
- **Final decision** — set through a status modal (`approved` / `rejected` / `incomplete` / `under_review`).

Laravel adds the same concepts with route actions `accept`, `evaluate` (with a "forward to head" checkbox) and `forward`, plus a free `updateStatus`.

### 1.3 Document model today

`application_documents` is the active row per application + document type (no database unique constraint, but the client uses `maybeSingle()`):

- `document_status ∈ { submitted, under_verification, verified, for_correction, rejected }` — the staff-facing status.
- `verification_status ∈ { pending, verified, invalid }` — legacy duplicate status.
- `is_verified` boolean — a third copy of the same fact.
- `current_version`, `locked_at`, `verified_by`, `verified_at`, `remarks`, `received_at` / `received_by`, camera screening columns.

Related tables:

- `document_versions` — every upload (version number, path, SHA-256, uploader, `version_status ∈ { submitted, superseded, verified, for_correction, rejected }`, unique `(document_id, version_number)`).
- `document_verifications` — decision history (`verification_status ∈ { verified, for_correction, rejected, investigation }`, `version_id` nullable, remarks, verifier, date).
- `document_requests` — staff requests for missing documents (`requested → submitted → resolved`).
- `document_security_assessments`, `document_capture_sessions`, `document_ocr_results` — screening artifacts.

A database trigger (`protect_document_fields`) locks verified documents and resets `document_status` to `submitted` whenever a student changes an unlocked document row; `protect_document_version_fields` forces new student versions to `submitted`. Staff can update verified rows directly (used for re-verification).

### 1.4 Identity, beneficiary and release data

- Applicant, educational, family and guardian data live in four tables keyed by `user_id` (one row per student), not by application. Re-applying edits the same rows, so an old application's displayed information changes.
- A "beneficiary" is not a stored record. It is any student who has at least one application with `status = approved` (Laravel queries `whereHas('applications', status = approved)`; the SPA does the same via `fetchApprovedApplication`).
- `scholarship_releases` is keyed by `user_id` with a nullable `application_id`. Laravel fills `application_id` by taking the student's latest approved application; the SPA has no staff release UI.

### 1.5 Roles and audit today

- Roles: `student`, `staff`, `admin` (`profiles.role`). Helpers `is_staff()` and `is_admin()`.
- Staff RLS policies grant any staff account full UPDATE on `applications`, `application_documents`, `document_versions` (after the latest migration) and similar tables. Laravel gates all staff actions only by `role:staff,admin`.
- `activity_logs` is the generic audit log. Document verification history and versions are structured; status changes are only free-text activity entries. There is no structured application status history, no evaluation history and no decision record beyond the mutable fields on `applications`.

---

## 2. Problems and inefficiencies

Each finding was confirmed in the source and schema.

| # | Problem | Evidence | Operational impact |
|---|---|---|---|
| P1 | **Drafts leak into staff work** | Application Detail computes `awaitingReceipt = status === 'submitted' \|\| status === 'draft'`; the SPA `accept()` and `updateApplicationStaff()` have no status guard; the SPA applications list and dashboard totals include drafts; `Document Verification` loads all `application_documents` rows without excluding draft applications | Staff can "receive/accept" an application that was never submitted. Draft documents appear in the verification queue as pending, so an application can show Draft in one place and Pending verification in another |
| P2 | **No enforced transitions** | SPA writes status with a generic `supabase.from('applications').update()`; Laravel `updateStatus()` validates only that the value is in the enum; RLS `applications_staff_update` allows any staff to update any column | Any application can jump to any status (for example directly to Approved, or backwards), bypassing screening, documents and evaluation |
| P3 | **"Received" is an application stage that duplicates a document action** | The tracker's first step is "Received" for draft/submitted; accepting sets `under_review`; Laravel `accept()` also accepts `incomplete`; physical receipt is already a per-document action (`recordDocumentReceived` / Laravel `receiveDocument`) | Two different "receipts" (application receipt vs physical document receipt) compete for the same word; staff start evaluation without a real screening decision |
| P4 | **Document verification and evaluation are unrelated** | Evaluation can be saved while 0 of N documents are verified; the only link is a text counter (`verifiedCount/N`) and helper text; document decisions only write document tables | Evaluators decide eligibility before evidence is verified; nothing blocks forwarding unverified files |
| P5 | **Endorsement is a hidden boolean stage** | `recommended_for_approval` + `forwarded_to_head` + `forwarded_at`; Laravel can set `forward_to_head` inside the evaluation save; SPA has a separate "Endorse to NEAP Head" button; no actor column for forwarding; applications cannot be filtered by "for approval" | The real queue ("waiting for approver") cannot be listed, counted or assigned; accountability relies on free-text activity logs |
| P6 | **Ambiguous application vocabulary** | `incomplete` is used as "Return for compliance" (a correction state); documents use `for_correction`; there is no application-level `for_correction`; the SPA student dashboard labels `submitted` as "Under Review"; Tracking maps `approved`, `rejected` and `incomplete` all to step 4 "Decision" | Students and staff read different meanings for the same status; submitted vs under review is indistinguishable to students; corrections look like final decisions |
| P7 | **Overlapping document status fields** | `document_status`, `verification_status`, `is_verified`, `document_versions.version_status`, `document_verifications.verification_status`; SPA writes all of them in `recordDocumentDecision`, but Laravel `updateDocument()` writes only `verification_status` and `is_verified` (never `document_status`) | SPA and Laravel can show different statuses for the same F2F document; reports built on one field disagree with UI built on another |
| P8 | **Unclear correction and resubmission rules** | Three mechanisms overlap: document `for_correction` / `rejected`, `document_requests`, and application `incomplete`. The student Requirements page and the wizard allow document capture while the application is `draft`; the DB trigger allows replacing any non-verified document at any time, including while the application is already under review | Documents can enter the queue before submission; an applicant can silently swap an unverified file after submitting (old versions are preserved, but staff may verify a file while a new version is being uploaded); correction instructions live in three places |
| P9 | **Beneficiary and release links are weak** | Beneficiary = any approved application; `scholarship_releases.application_id` nullable; Laravel release form accepts any user and silently links the latest approved application (or null) | No stable scholar record per school year/semester; releases can exist without a clear approved application; "Active beneficiaries" changes if old applications are archived/deleted (cascade on delete) |
| P10 | **Evaluation and decisions are not append-only** | Single `eligibility`, `evaluation_remarks`, `evaluated_by/at`, `recommended_for_approval`; re-evaluation overwrites; re-decision overwrites `remarks`, `reviewed_by/at`; status changes only in free-text `activity_logs` | No trustworthy history of who evaluated/decided what and when; appeals or re-evaluation cannot be audited |
| P11 | **Applicant data is not snapshotted per application** | Profile tables are one row per `user_id`; `applications` stores no snapshot | Under the no-renewal policy, a scholar's new application edits overwrite how previous applications render; historical records are not faithful |
| P12 | **Permissions are too coarse for separation of duties** | `is_staff()` covers screening, document verification, evaluation, approval and (Laravel) releases; any staff account can approve or reject | No restriction of final approval to authorized personnel; no way to give a registrar/verifier only screening rights, or finance only release rights |
| P13 | **SPA and Laravel have diverged** | SPA lacks Beneficiaries/Releases/Service/Reports pages; Laravel document queue is camera-only, SPA includes F2F/upload; Laravel document status update does not set `document_status`; SPA evaluation does not move `submitted` to `under_review` while Laravel does | Staff get different behavior depending on which app they open; reports and queues do not match |
| P14 | **Multi-table writes are not transactional** | `recordDocumentDecision` performs document update, assessment insert, verification insert, version status updates, request resolution and activity log as separate PostgREST calls with best-effort catches; `saveStatus`/`saveEvaluation` are independent client writes | A partial failure leaves document/version/history out of sync; concurrency (two staff deciding the same document) is not guarded |
| P15 | **Student tracking hides real progress** | Tracking steps: Account → Form Submitted → Docs at NEAP Office → Under Review → Decision; `submitted` is displayed as "Under Review"; document progress only shows verified count | Applicants cannot tell whether staff have started screening, whether documents are under verification, or exactly what to correct; increases office inquiries |

---

## 3. Proposed business process

### 3.1 Design principles

1. **One workflow field drives the application.** `applications.status` is the single source of truth for pipeline state. Booleans like `recommended_for_approval` and `forwarded_to_head` stop being workflow state; they become part of an evaluation record.
2. **Documents have their own independent statuses.** A document decision never approves, rejects or otherwise changes the application status automatically. It only changes readiness (which unlocks the next application action).
3. **Draft is private.** A draft is a student workspace. It never appears in staff queues, counts or notifications until the student explicitly submits.
4. **Every transition has an owner, a condition and a record.** Transitions are enforced by database rules and mirrored in both apps, not just hidden in the UI.
5. **No invented approval layers.** "For Approval" replaces "Endorsement". Evaluation → For Approval → Decision is the only approval path. If one person holds both evaluate and approve capabilities, the system may offer a single combined action that records both events atomically.
6. **Operational reality is preserved:** physical documents received at the office; live-camera capture; LandBank gallery upload; guardian 3-step ID; no renewal form; admin console separate from staff panel.

### 3.2 Lifecycle stages and module mapping

| Stage | Application status | Primary module | Key activities |
|---|---|---|---|
| 1. Application Submission | `draft` (private) → `submitted` | Student portal | Complete 6-step wizard, declaration, explicit submit; reference preserved for the life of the application |
| 2. Initial Screening | `submitted` → `under_screening` → (`for_correction` ↔ `submitted`) | Staff Application workspace + shared work queue | Claim application, check completeness and identity, request missing documents, record physical receipt (document-level), return for correction |
| 3. Document Verification | Doc-level statuses (see §5) | **Both**: shared Document Verification queue and embedded checklist inside the Application workspace | Verify / for correction / reject per document; versioned resubmissions; never auto-decides the application |
| 4. Application Evaluation | `under_evaluation` | Application workspace (Evaluation section) | Evaluate against program criteria, record findings, recommend approval or recommend disapproval, return for correction if evidence fails |
| 5. Final Decision | `for_approval` → `approved` / `rejected` / `waitlisted` | Application workspace (Decision section) | Authorized approver records final decision; approving makes the application eligible for beneficiary registration |
| 6. Beneficiary Management | `approved` (no new app status) | Beneficiaries module | Scholar registry record per approved application/period, standing, service obligation, re-application gate |
| 7. Assistance Release & Monitoring | Independent of application status | Releases module + student Benefits/Obligations | Record scheduled/released/claimed/cancelled disbursement against the beneficiary/application; service obligation tracking stays separate |

**Document verification placement — recommendation: both surfaces, one workflow.** Keep the shared Document Verification queue for cross-application batching and for document-focused staff. Embed the same documentary requirements list and the same review modal inside the Application workspace for contextual screening/evaluation. Both surfaces call the same permission-checked backend operation and render the same statuses; neither has its own copy of the rules. This preserves the module just refined and removes the disconnect noted in P4 without duplicating it.

**Removing redundant stages:**

- **Received** disappears as an application stage. Receiving physical documents is recorded on the document row (`received_at`, `received_by`), and becomes part of documentary requirements in screening.
- **Endorsement** disappears as a separate stage. A completed evaluation with a recommendation moves the application to `for_approval`, which is the approver's queue. The evaluator's name, date, findings and recommendation are in the evaluation record; forwarding is the transition itself.
- **Item-level acceptance ("Accept")** is replaced by "Start screening" (first opening of a submitted application). Screening is completed either by returning for correction or by moving to evaluation when the document rule is satisfied.

### 3.3 Proposed flows in detail

**Stage 1 — Submission (student).**
The student creates a draft (reference generated immediately, as today) and completes the wizard. Online documents may be prepared while drafting only as private draft files; they must not enter staff queues. Submitting requires completed required sections, declaration, and creates an immutable profile snapshot on the application. On explicit submit: `draft → submitted`, `submitted_at` is set, staff notification fires. Draft edits remain owner-only. "Resubmission" in this proposal always means resubmitting a returned application or resubmitting a corrected document on the **same application row and reference number** — never a new application.

**Stage 2 — Initial screening (screening staff).**
The staff queue lists `submitted` applications only (drafts excluded). Opening a submitted application and starting review moves it to `under_screening`. The screener reviews the applicant snapshot, checks identity and completeness, and works through documentary requirements:

- Physical documents brought to the office are recorded received per document (document becomes `submitted`), then verified in the same review modal or the shared queue.
- A missing or unreadable requirement is handled as a document-level decision (`for_correction` / `rejected` with mandatory remarks) and/or an application-level "Return for correction" (`under_screening → for_correction`, mandatory remarks). Sending the application to `for_correction` is a single action that notifies the student; documents flagged for correction show their own remarks.
- When the program's document rule is satisfied (default: all applicable required documents are `verified`; a recorded waiver by an authorized staff with remarks may override if NEAP enables it), the screener moves the application to `under_evaluation`. The button is disabled with a clear reason list if any requirement is not verified. No application status changes automatically when the last document is verified.

**Stage 2a — Corrections (student).**
While the application is `for_correction`, the student sees exactly which documents and/or application items need action, with staff remarks. They resubmit corrected documents (new versions on the same document rows; previous versions preserved) and/or update the allowed correction fields, then explicitly resubmit the application. Resubmission returns `for_correction → submitted` with the same reference; the application re-enters the screening queue. Documents that were `verified` stay verified and locked. Document verification history stays intact.

**Stage 3 — Document verification (verifier, any permitted staff).**
Each document moves independently: `not_uploaded → submitted → under_verification → verified | for_correction | rejected`, with resubmission creating a new version. Decisions require remarks for correction/rejection; verified locks the document from student edits. An authorized verifier can reopen a verified document for re-verification with a recorded reason. Decisions never alter application status; they update the readiness indicator in the workspace and queue.

**Stage 4 — Evaluation (evaluator).**
Available only when the application is `under_evaluation` (which screening only reaches when the document rule is met). The evaluator reviews the snapshot sections and documentary evidence and records an evaluation against the configured program criteria (for example residency in Naujan, enrollment status, family income bracket per NEAP guidelines, completeness/consistency, declaration) with findings and a recommendation (`recommend_approval` or `recommend_disapproval`). Saving it is append-only and moves the application to `for_approval`. If the evaluator discovers a documentary problem, they may return the application for correction instead (`under_evaluation → for_correction`). An evaluator who also holds the approval capability may record evaluation and final decision in one atomic action.

**Stage 5 — Final decision (authorized approver).**
The approver's queue is `for_approval`. The workspace shows the evaluation record(s), verification readiness, and documents read-only. The approver records exactly one of:

- **Approved** — remarks optional; application becomes `approved`, decision recorded, beneficiary registration becomes available. No release is recorded here.
- **Rejected** — reason mandatory; `approved` is not reachable later without an exceptional audited reopen.
- **Waitlisted** — reason/rank notes recommended; application waits until a slot frees, then approver promotes to `approved` or closes as `rejected`.

The decision is stored in an append-only decision record in addition to the status history; approval sets `reviewed_by/at` as a cached snapshot for existing queries.

**Stage 6 — Beneficiary management.**
Approval makes the application eligible for beneficiary registration for its school year/semester. A beneficiary record is created (automatically on approval by default, or explicitly confirmed by staff with beneficiary capability), keyed uniquely to the application. The Beneficiaries module lists these records with scholar standing, requirements, releases and service obligation. Re-application remains gated by the admin `reapplication_open` setting and creates a new application and reference; the previous approved application and beneficiary record stay intact.

**Stage 7 — Assistance release and monitoring.**
Finance/disbursement staff record releases against an approved beneficiary/application (not merely a user), with school year, semester, amount and status `scheduled → released → claimed` (or `cancelled` from scheduled/released with reason). Approval and release are independent events; release availability does not depend on the application workspace and cannot be recorded for a non-approved application.

### 3.4 Business rules

| Rule | Statement | Enforcement point |
|---|---|---|
| BR1 | Draft applications never appear in staff lists, counts, queues, notifications or document verification | Backend query filters + RLS on drafts + queue scope (Phase 1 fix) |
| BR2 | Only the student can submit, and only via an explicit submission action with declaration; staff cannot submit | DB trigger/RPC validating owner + transition + declaration; RLS owner policy limited to editable statuses |
| BR3 | Formal evaluation cannot begin before submission or before screening passes the document rule | Transition trigger on `applications` + server-side guard in both apps |
| BR4 | Required documents according to program rules must be `verified` (or waived by an authorized actor with remarks) before `under_screening → under_evaluation` | RPC `pass_to_evaluation` checking requirement set; single source of requirements config |
| BR5 | Missing/incorrect items support correction: application-level `for_correction` with mandatory remarks, and per-document `for_correction`/`rejected` with mandatory remarks; both visible to the student with instructions | DB check/trigger + UI validation |
| BR6 | Resubmission preserves the application reference and document versions; nothing is overwritten | Existing application row policy + `document_versions` unique version insert; corrections never create a new application |
| BR7 | Document verification has its own history, independent of application history; document decisions never change application status | `document_verifications` + `document_versions`; transition function rejects document writes to `applications` |
| BR8 | Evaluation follows configured program criteria and is stored as an append-only evaluation record (criteria, findings, recommendation, evaluator, date) | New `application_evaluations` table; RPC for save + transition |
| BR9 | Final approval/rejection/waitlisting is restricted to accounts with the approval capability; rejection reason mandatory | Capability trigger/RLS + RPC; approver queue only shows `for_approval` |
| BR10 | Approved applications become eligible for beneficiary registration; one beneficiary record per application/period | `beneficiaries.application_id UNIQUE` + creation on approval |
| BR11 | Assistance release is recorded separately from approval and only for approved beneficiary/application; finance capability required | Releases validation trigger/RLS + Finance module |
| BR12 | Verified documents are locked from student modification; reopening/re-verification requires a staff capability and mandatory reason | Existing lock trigger extended with capability check + reason in history |
| BR13 | Students can only edit an application in `draft` or `for_correction`; verified documents are never editable; non-verified documents can only be replaced while the application is editable (draft or for_correction, plus the specific correction window) | RLS owner update policy + trigger checking parent application status |
| BR14 | Every transition, decision, document verification, waiver, reopen, beneficiary registration and release writes structured history + activity log with actor and timestamp | DB trigger/RPC writes history; activity_logs continues for admin audit |
| BR15 | Existing records remain valid: legacy `under_review`, `incomplete` and flag-based endorsements are mapped/backfilled, never dropped destructively before verification | Backfill migration + dual-read labels during transition |
| BR16 | Staff actions are capability-checked on the server (RLS/trigger/RPC), not only hidden in UI, because the SPA writes through PostgREST and Laravel has its own routes | Capability helper used in RLS policies and transition functions; Laravel policies/middleware mirrored |

---

## 4. Application status transition diagram

### 4.1 Status definitions

| Status | Meaning | Entered by | Student visibility |
|---|---|---|---|
| `draft` | Student is preparing; private workspace | Student creates application | Editable |
| `submitted` | Student explicitly submitted; waiting for screening | Student submit, or resubmission from correction | "Submitted — awaiting screening"; form read-only, corrections via requirements only when returned |
| `under_screening` | Assigned staff is checking completeness and documents | Staff starts screening / resumes after resubmission | "Under screening — NEAP is checking your documents" |
| `for_correction` | Returned to student for missing/incorrect information or documents | Screening staff or evaluator | "Action needed — review remarks and resubmit" |
| `under_evaluation` | Documents verified and eligibility under evaluation | Screening staff passes application | "Under evaluation" |
| `for_approval` | Evaluation complete; waiting for authorized approver | Evaluator saves evaluation | "Evaluation complete — awaiting final decision" |
| `approved` | Final approval recorded; eligible for beneficiary registration | Authorized approver | "Approved"; beneficiary shows in Benefits |
| `rejected` | Final disapproval recorded with reason | Authorized approver | "Not approved" with reason |
| `waitlisted` | Qualified but no slot currently available | Authorized approver | "Waitlisted" with note |

### 4.2 Diagram

```text
                         (student edits)
                    +----------------------+
                    v                      |
                 [draft]                   |
                    |                      |
        explicit submit| (BR1: hidden from staff while draft)
                    v
               [submitted] <------------------------+
                    |                                |
     start screening| (screen cap.)                  | resubmission
                    v                                | (student, same reference,
             [under_screening] --return_for_corr--> [for_correction]  mandatory remarks)
                    |                                |
   pass_to_evaluation| (screen cap., BR4: required    |
                    |  docs verified or waived)      |
                    v                                |
            [under_evaluation] --return_for_corr---->+
                    |  ^
                    |  | save evaluation (evaluator cap.)
                    |  | recommend_approval / recommend_disapproval
                    v  | (re-evaluation allowed while under_evaluation)
              [for_approval] --return_for_correction (evaluator, optional)
                    |
      +-------------+--------------------+
      | approve     | reject             | waitlist
      | (approver)  | (approver,         | (approver, notes)
      v             |  reason required)  v
   [approved]       v             [waitlisted]
      |          [rejected]           |  |
      |          (terminal;        approve| reject
      |           new application   (approver) (approver)
      |           via re-application
      |           gate only)          v      v
      |                         [approved] [rejected]
      |
      +--> Beneficiary registration (module) --> Release & monitoring (separate)

Optional shortcuts:
- Evaluator who also holds approve capability: [under_evaluation] --record evaluation + decision (atomic)--> approved / rejected / waitlisted
- Exceptional decision correction: [approved] --reopen decision (approver cap., mandatory reason)--> [for_approval]
  (beneficiary record updated/withdrawn; both decisions preserved in history)
```

### 4.3 Allowed transitions

| From | To | Trigger / condition | Actor capability | Required input | Side effects |
|---|---|---|---|---|---|
| `draft` | `submitted` | Explicit submit; required wizard steps + declaration complete | Student (owner) | Declaration | `submitted_at`; profile snapshot frozen; notify staff; reference unchanged |
| `draft` | `draft` | Save/edit | Student (owner) | — | Draft documents remain private (not in staff queues) |
| `submitted` | `under_screening` | Staff starts screening | `screen_applications` | — | Records screening owner/time |
| `under_screening` | `for_correction` | Staff returns application | `screen_applications` | Mandatory remarks | Notify student; editable correction window; status history |
| `under_screening` | `under_evaluation` | Document rule satisfied (BR4) | `screen_applications` | Confirmation (waiver remarks if enabled) | Status history; evaluation enabled |
| `for_correction` | `submitted` | Student resubmits after corrections | Student (owner) | Explicit resubmit | Same reference; new document versions only for changed docs; re-enters screening queue |
| `under_evaluation` | `for_correction` | Evaluator returns for correction | `evaluate_applications` | Mandatory remarks | Notify student |
| `under_evaluation` | `for_approval` | Evaluation record saved with recommendation | `evaluate_applications` | Criteria outcome, findings, recommendation | Append `application_evaluations` row; `eligibility` snapshot updated; notify approvers |
| `under_evaluation` | `approved` / `rejected` / `waitlisted` | Combined evaluation + decision (optional shortcut) | `evaluate_applications` **and** `approve_applications` | Evaluation + decision inputs (reason mandatory for reject) | Both records written atomically |
| `for_approval` | `approved` | Approver approves | `approve_applications` | Optional remarks | Decision record; `reviewed_by/at`; beneficiary eligible/created; notify student |
| `for_approval` | `rejected` | Approver rejects | `approve_applications` | Mandatory reason | Decision record; notify student |
| `for_approval` | `waitlisted` | Approver waitlists | `approve_applications` | Notes/rank recommended | Decision record; notify student |
| `waitlisted` | `approved` | Slot available | `approve_applications` | Optional remarks | New decision record; beneficiary eligible |
| `waitlisted` | `rejected` | Waitlist closed | `approve_applications` | Mandatory reason | New decision record |
| `approved` | `for_approval` | Exceptional decision correction | `approve_applications` | Mandatory reason | Keeps prior decision in history; beneficiary record marked withdrawn/adjusted; audited |
| any non-draft | `archived` (soft-hide flag, not a status) | Administrative archive | existing staff/admin rules | Reason/confirmation | Existing `is_archived` behavior preserved; does not change status |

Forbidden by design: any `draft → staff state`; skipping `for_approval` to `approved` without approval capability; reopening `rejected` (new application only, subject to re-application setting); any transition that bypasses mandatory remarks; student transition out of `submitted`/`under_screening`/`under_evaluation`/`for_approval`/`approved`/`rejected`/`waitlisted`.

### 4.4 Mapping legacy data

| Existing stored state | Proposed status | Notes |
|---|---|---|
| `draft` | `draft` | Draft documents remain but must be hidden from staff queues |
| `submitted` | `submitted` | — |
| `under_review` with `evaluated_at`/`eligibility ≠ pending` | `under_evaluation` (or `for_approval` if `recommended_for_approval = true`, `forwarded_to_head = true` or evaluation complete) | Legacy endorsements become `for_approval` records in history |
| `under_review` otherwise | `under_screening` if no evaluation data, else `under_evaluation` | Existing accepted applications keep their state |
| `incomplete` | `for_correction` | Existing remarks become correction instructions |
| `approved` / `rejected` | unchanged | Ensure `reviewed_by/at` kept as decision snapshot |
| (new) | `waitlisted` | Only if NEAP confirms it uses a waitlist (see open questions) |

Backfill must also write initial `application_status_history` rows from available timestamps (`submitted_at`, `evaluated_at`, `forwarded_at`, `reviewed_at`) so history is not empty for legacy records.

---

## 5. Document status transition diagram

### 5.1 Status definitions

Six labels from the target model, with "Not uploaded" derived rather than stored:

| Label | Stored value | Definition |
|---|---|---|
| **Not uploaded** | no `application_documents` row for the required type (or row without file and without F2F receipt) | Requirement has not been submitted |
| **Submitted** | `submitted` | Student captured/uploaded a version (or staff recorded physical receipt); waiting for verification |
| **Under verification** | `under_verification` | A staff member has claimed the document for checking (also set when an investigation/initial check is recorded) |
| **Verified** | `verified` | Accepted; document locked; version marked verified; older versions superseded |
| **For correction** | `for_correction` | Returned to student with mandatory remarks; a new version is expected |
| **Rejected** | `rejected` | Document invalid with mandatory reason; a replacement version is required before screening can pass |

Per-version history remains in `document_versions.version_status` and `document_verifications.verification_status`; the labels above apply to the current row in `application_documents.document_status`.

### 5.2 Diagram

```text
  [Not uploaded] (derived: no document row)
        |
        | student capture/gallery upload (application submitted or in correction window)
        | OR staff records physical document received (F2F, submitted application)
        v
    [Submitted] <-----------------------------------+
        |                                           |
        | staff starts review / claims              | student resubmits new version
        v                                           | (application in correction /
  [Under verification]                              |  draft correction window;
        |                                           |  version_number + 1, old
        |                                           |  versions preserved)
        +---------------- verify (verify cap.) ---> [Verified] (locked; terminal for current version)
        |                                              |
        +---------------- for_correction (remarks*) -> [For correction] --- resubmit ---+
        |                                              |
        +---------------- reject (reason*) ----------> [Rejected] -------- resubmit ---+
                                                       |
  [Verified] --reopen for re-verification (verify cap., reason*)--> [Under verification]
      (only while the application is in active processing; after a final application
       decision, reopening requires the application-level reopen; prior verification
       rows and version files are never overwritten)

* remarks/reason mandatory.
```

### 5.3 Allowed transitions

| From | To | Trigger / condition | Actor capability | Required input | Side effects |
|---|---|---|---|---|---|
| Not uploaded | `submitted` | Student upload of required online document (application in `submitted`, `under_screening`, `for_correction`, `under_evaluation`) | Student (owner) | Capture/upload file | Creates document row + version 1; security/vision artifacts; audit; does **not** change application status |
| Not uploaded | `submitted` | Physical document handed in at NEAP Office (application already submitted, not draft) | `verify_documents` or `screen_applications` | Receipt confirmation / remarks | Creates F2F row (`received_at/by`), resolves matching request |
| `submitted` | `under_verification` | Staff opens Review and claims the document | `verify_documents` | — | Records claim in history |
| `submitted` / `under_verification` | `verified` | Accept document | `verify_documents` | Optional remarks | Locks document (`locked_at`); version verified; older versions superseded; verification row (with `version_id`); resolves related request; readiness recalculated (application status unchanged) |
| `submitted` / `under_verification` | `for_correction` | Return for correction | `verify_documents` | **Mandatory remarks** | Version marked for_correction; document unlocked for student resubmission; verification row; student notified |
| `submitted` / `under_verification` | `rejected` | Reject invalid document | `verify_documents` | **Mandatory reason** | Version marked rejected; verification row; student notified; blocks readiness |
| `for_correction` | `submitted` | Student resubmits new version | Student (owner), application editable/correction window | New file | `current_version + 1`; new version row; old version marked superseded/for_correction; active remarks cleared for the new submission (history retains old remarks); document returns to queue |
| `rejected` | `submitted` | Student submits replacement version | Student (owner), application in correction window | New file | Same as above; prior rejection stays in history |
| `verified` | `under_verification` | Reopen for re-verification | `verify_documents` (and only while application is in active processing; after final decision requires application reopen) | **Mandatory reason** | Verification history row for reopen; document unlocked for staff decision only — the student-edit rule (BR13) must still block edits because the document is not `for_correction`; files unchanged |
| any | `verified`/`for_correction`/`rejected` | Never changes application status automatically | — | — | Only readiness/next-action hints update |

**Coupled guardian ID rule.** `parent_id` (front/back, steps 1–2) and `guardian_selfie` (step 3) remain two document rows as today. Readiness treats the guardian requirement as a unit: it is complete only when both rows are `verified`. The UI continues to show the combined 3-step card.

**Requirements completeness rule (BR4 default).** For an application type, the configured requirement set lists required keys (currently: 7 online keys for new applications including the guardian selfie step and LandBank screenshot, plus 3 physical keys: application form, affidavit, photo). `pass_to_evaluation` requires every applicable required key to be `verified`, or a recorded waiver with remarks by an actor holding the waiver/approval capability (if NEAP enables waivers). "Not applicable" keys (for example a requirement flagged only for college applicants) are controlled by the requirements configuration, not by ad-hoc statuses.

**F2F documents.** Recording receipt moves the document from Not uploaded (or from correction) to `submitted`; verification then follows the same decision flow and history. Staff verification of a physical document creates a verification record (with `version_id` null or a placeholder version row if files are attached later), so F2F and online documents share one status vocabulary.

---

## 6. Staff responsibility matrix

### 6.1 Recommended model: capabilities on existing staff accounts

Do **not** invent new roles. Keep `profiles.role ∈ { student, staff, admin }`. Add capabilities to staff accounts, managed in the admin console (Admin → Users):

| Capability | Covers |
|---|---|
| `screen_applications` | View submitted queue, start screening, record physical receipt, return for correction, pass to evaluation |
| `verify_documents` | Claim and decide documents (verify/for_correction/rejected), reopen verified documents with reason |
| `evaluate_applications` | Save evaluation records, recommend approval/disapproval, return for correction, move to `for_approval` |
| `approve_applications` | Final approve/reject/waitlist, promote waitlisted, exceptional decision reopen, record waivers (if enabled) |
| `manage_beneficiaries` | Confirm/maintain beneficiary registry records |
| `record_releases` | Create/update assistance release records |

For a small office, one staff account may hold several capabilities (for example screening + verification + evaluation). The only recommended default separation is that `approve_applications` is granted explicitly to the designated NEAP Head/approver account and not automatically to every new staff account. During migration, existing staff accounts receive all capabilities they effectively have today (including approval) so no workflow stops until the admin adjusts assignments.

### 6.2 Matrix (functions × capabilities)

Legend: **R** = responsible/default holder, **X** = permitted when granted, — = not permitted.

| Office function / action | Student | Registrar / Application Staff (screening) | Document Verifier | Evaluator | Authorized Approver | Finance / Disbursement | System Admin |
|---|---|---|---|---|---|---|---|
| Create/edit draft, submit application | R | — | — | — | — | — | — |
| Upload/resubmit documents (draft/correction window) | R | — | — | — | — | — | — |
| View submitted applications and snapshots | own only | R | X (document context) | X | X | — | Audit only (admin console) |
| Start screening / return application for correction / pass to evaluation | — | R (`screen_applications`) | — | — | X optional | — | — |
| Record physical document received (F2F) | — | R | X | — | — | — | — |
| Verify / for correction / reject a document | — | X | R (`verify_documents`) | — | X optional | — | — |
| Reopen verified document for re-verification | — | X | R | — | X | — | — |
| Record evaluation & recommendation | — | — | — | R (`evaluate_applications`) | X if also evaluator | — | — |
| Final approve / reject / waitlist | — | — | — | — | R (`approve_applications`) | — | — |
| Confirm beneficiary registration | — | — | — | — | R | X (`manage_beneficiaries`) | — |
| Record / update assistance release | — | — | — | — | — | R (`record_releases`) | — |
| Service obligation management | view own | X optional | — | — | — | — | — |
| Reports | — | X | X | X | R | X | — |
| User management, capabilities, program settings (requirements/criteria/re-application) | — | — | — | — | — | — | R (admin console) |
| View activity/audit logs | — | own actions | own actions | own actions | own actions | own actions | R |

Notes:

- Admin accounts remain in the admin console (existing role routing invariant). If the NEAP Head needs to act as approver, the recommendation is a staff account holding `approve_applications` (or an admin-approved capability grant), not opening the staff panel to admins.
- Self-approval guard (recommended, configurable): if the same person holds evaluate + approve, the system warns or requires a second approver account depending on NEAP policy; allowed by default for very small offices.
- Enforcement: capability checks live in database functions/RLS (helper `has_capability(capability)`) because the SPA uses direct PostgREST writes; Laravel policies/middleware mirror the same rules. Existing `is_staff()` read access stays for operational visibility.

---

## 7. Database modification recommendations

### 7.1 Approach

- Keep existing tables and records. Changes are additive first (new columns/tables/enum values), backfilled, dual-read during transition, and only then clean up legacy fields.
- Supabase migrations are SQL files run manually by the administrator in the Supabase SQL Editor; Laravel mirrors the same changes in `database/migrations`.
- Business-rule enforcement must be server-side (trigger/RPC + RLS) since both apps can write directly or through their own routes.
- No full rewrite; existing endpoints/routes stay, with responses mapped to the new vocabulary.

### 7.2 Recommended changes

**R1 — Application status enum and canonical fields.**

Replace the application status value set with:

`draft, submitted, under_screening, for_correction, under_evaluation, for_approval, approved, rejected, waitlisted`

Implementation notes: Postgres enum values are added with `ALTER TYPE ... ADD VALUE` (outside a transaction), and legacy values `under_review` / `incomplete` are migrated via data update; once both apps stop reading them, recreate the type cleanly or keep them in the enum but never write them. Add a `status_changed_at timestamptz` cache for lists if useful. Stop writing `recommended_for_approval`, `forwarded_to_head`, `forwarded_at` as workflow state; they are backfilled into evaluation/decision/history records and deprecated. `eligibility` remains as a cached evaluation outcome for filters.

**R2 — Application status history (structured audit trail).**

New append-only table `application_status_history`:

- `id bigint identity pk`
- `application_id bigint not null references applications(id) on delete cascade`
- `from_status application_status null`
- `to_status application_status not null`
- `changed_by uuid references profiles(id) on delete set null`
- `changed_by_capability text` (which capability authorized it)
- `remarks text`
- `metadata jsonb` (e.g., waiver, reopen reason, linked evaluation/decision ids)
- `created_at timestamptz not null default now()`
- index `(application_id, created_at desc)`

Written by the transition RPC/trigger for every status change (including student submit and resubmission) so the Application History section is complete even if a client path is added later. `activity_logs` stays as the admin-wide audit log (write both; history table is scoped and structured).

**R3 — Evaluation records (append-only).**

New table `application_evaluations`:

- `id bigint identity pk`, `application_id bigint not null references applications(id) on delete cascade`
- `evaluator_id uuid references profiles(id) on delete set null`
- `eligibility public.eligibility_status not null` (eligible/ineligible; `pending` not stored)
- `recommendation text not null check (recommendation in ('recommend_approval','recommend_disapproval'))`
- `findings text`
- `criteria jsonb` (per-criterion result: criterion key, met/not met/waived, note; keys driven by configurable program criteria)
- `created_at timestamptz not null default now()`
- index `(application_id, created_at desc)`

Multiple evaluations allowed (re-evaluation history). `applications.eligibility`, `evaluation_remarks`, `evaluated_by`, `evaluated_at` remain as a "latest evaluation" cache for existing screens; re-evaluation inserts a new row and updates the cache. `recommended_for_approval` is retired.

**R4 — Final decision records (append-only).**

New table `application_decisions`:

- `id bigint identity pk`, `application_id bigint not null references applications(id) on delete cascade`
- `decided_by uuid references profiles(id) on delete set null`
- `decision text not null check (decision in ('approved','rejected','waitlisted'))`
- `remarks text`
- `waitlist_rank integer null`
- `evaluation_id bigint null references application_evaluations(id) on delete set null` (which evaluation the approver relied on)
- `created_at timestamptz not null default now()`
- index `(application_id, created_at desc)`

`applications.reviewed_by/at/remarks` continue as a cache of the latest decision for existing queries/exports. Reason mandatory for rejected (DB check/trigger); waitlist reasons recommended. `approved → for_approval` exceptional reopen is recorded in history and decisions (previous decision preserved).

**R5 — Application profile snapshot.**

Add `applications.applicant_snapshot jsonb` (or a dedicated `application_snapshots` table if snapshot payloads are large) written at submission: applicant profile, educational background, family background, parents/guardians, declaration, and requirement configuration version. Drafts and legacy applications fall back to live tables. This makes historical applications immutable when a scholar re-applies and edits profile tables (no-renewal policy).

**R6 — Document status consolidation.**

- Make `application_documents.document_status` the single current-status field; keep existing enum values (they already match the target except "Not uploaded", which is derived). Update UI label `submitted` to "Submitted / awaiting verification" consistently.
- Update Laravel `StaffController::updateDocument` (F2F path) to write `document_status` and create a `document_verifications` row (with remarks requirement for correction/rejection and a linked version if a file is uploaded), or route it through the same shared mutation as the SPA. Deprecate `verification_status` and `is_verified`: keep them synchronized by trigger during transition, then drop.
- Add `UNIQUE (application_id, document_type)` on `application_documents` (after checking/deduplicating existing rows) because the client already assumes one active row per type.
- Keep `document_versions` immutable: unique `(document_id, version_number)` already exists; ensure `document_verifications.version_id` is populated for all new decisions; keep `version_id` nullable only for legacy/F2F rows. Consider aligning `version_status` with decisions (add `investigation` only if kept; otherwise stop writing `investigation` and rely on `under_verification` claim state).
- Ensure resubmission creates a new version and marks the prior version superseded/for_correction without changing older files; the existing trigger that resets student updates to `submitted` stays, and is tightened per BR13 so student replacement is only accepted while the parent application is in `draft` or `for_correction` (or the document is specifically `for_correction`/`rejected` inside an active correction window). Reopening a verified document by staff must not create a student-edit path: the student-edit check should require the document status to be `for_correction`/`rejected` (or application `draft`), not merely "not verified".
- Add optional claim columns on `application_documents` (`claimed_by`, `claimed_at`) or record claims through history so "Under verification" has an owner; cheap and useful for queue coordination.
- Index `document_verifications (document_id, verification_date)` and `document_versions (document_id, version_number desc)`.

**R7 — Beneficiary registry.**

New table `beneficiaries` (or `scholar_records`):

- `id bigint identity pk`
- `user_id uuid not null references profiles(id) on delete restrict`
- `application_id bigint not null unique references applications(id) on delete restrict`
- `school_year text not null`, `semester text not null`
- `status text not null default 'active' check (status in ('active','inactive','withdrawn','graduated'))`
- `approved_at timestamptz`, `created_by uuid references profiles(id) on delete set null`, `remarks text`, timestamps
- unique `(user_id, school_year, semester)` to prevent duplicate scholars per period

Created on approval (trigger/RPC) or confirmed by staff with `manage_beneficiaries`; backfill from existing approved applications by matching school_year/semester (fallback to application period/settings where absent) and preserving old records. Beneficiaries list reads this table instead of deriving from approved applications. On exceptional decision reopen/reversal, beneficiary status is updated (withdrawn) rather than deleted.

**R8 — Releases linked to approved application/beneficiary.**

- Require `scholarship_releases.application_id` for all new records (keep nullable for legacy rows; backfill from the student's approved application for the same school year/semester where unambiguous, otherwise flag).
- Validate on insert/update that the application is `approved` (or has an eligible active beneficiary record) and belongs to the same `user_id`; add `beneficiary_id` nullable FK if desired (recommended once R7 exists).
- `recorded_by` already exists; ensure RLS/route requires `record_releases` capability.
- Release statuses remain `scheduled, released, claimed, cancelled`; define allowed transitions (scheduled → released/cancelled; released → claimed/cancelled with reason) and log each change.

**R9 — Staff capabilities and transition enforcement.**

- Add `staff_capabilities` as a join table `(user_id uuid references profiles(id), capability text check (...), granted_by, granted_at, primary key (user_id, capability))` or a text array on profiles; join table is easier to audit and constrain.
- Helper `public.has_capability(cap text)` (security definer, checks staff role + assignment; admin console writes).
- BEFORE UPDATE trigger/RPC on `applications` validating every status transition against the allowed table, actor capability, mandatory remarks, and document readiness (for `→ under_evaluation`); block direct status writes outside allowed paths. Student owner updates restricted to `draft`/`for_correction` and allowed fields (existing `protect_application_fields` extended).
- Document decision trigger/RPC checks `verify_documents`; approval decision checks `approve_applications`; releases check `record_releases`.
- RLS: keep staff read policies; tighten staff update policies with capability checks for sensitive tables (`applications`, `application_documents`, `document_versions`, `scholarship_releases`); admin policies unchanged.
- Transition function should be the single entry point for status changes from both SPA and Laravel (via RPC or mirrored Laravel service). Provide a clear error message for each disallowed transition so existing UIs can display it.

**R10 — Atomic operations and parity.**

- Move multi-step mutations into database RPCs (transactional): `record_document_decision` (document update + evaluation/assessment + verification history + version statuses + request resolution + activity log + notification), `transition_application`, `save_and_forward_evaluation`, `decide_application` (decision + status + beneficiary + history + log), `record_release`.
- Laravel controllers call the same rules (RPC or local transaction reusing shared service logic) and keep existing routes/endpoints so Inertia pages continue working; map validation errors.
- Guard concurrency: version/status checks use row locks or conditional updates (`where status = expected`) so two staff cannot both decide a document or transition an application inconsistently.

**R11 — Program configuration (requirements and evaluation criteria).**

Requirement lists currently live in `supabase-app/src/constants/scholarship.js`, Laravel `StaffController` constants and `DocumentRequirements`. Introduce one server-side source (settings JSON or tables `program_requirements(application_type, document_key, required, channel, applicable_rule)` and `evaluation_criteria(key, label, required, sort)`) seeded with current values (new application: 7 online keys + 3 physical keys, guardian selfie coupled to parent ID, LandBank for college applicants; renewal legacy rows kept read-only). Both apps load this configuration for checklists, readiness checks and the evaluation criteria template. Add admin settings for `require_verified_documents_before_evaluation` and whether waivers are allowed.

**R12 — Cleanup after verification (later phase).**

Retire and drop only after both apps no longer read/write them and data is backfilled: `applications.recommended_for_approval`, `forwarded_to_head`, `forwarded_at`; `applications.essay` (retired feature); `application_documents.verification_status`, `is_verified`; legacy `under_review` / `incomplete` enum values; `application_type = 'renewal'` remains for historical rows (UI already treats applications as new; keep column for compatibility). Keep `document_requests` but align it as the "request missing document" channel that resolves on document verification/submission.

### 7.3 Data migration order (high level)

1. Add new enum values + tables (`application_status_history`, `application_evaluations`, `application_decisions`, `beneficiaries`, `staff_capabilities`) and helpers.
2. Backfill capabilities for existing staff accounts (all current capabilities to preserve behavior).
3. Normalize document field consistency; add unique index and backfill `version_id` on new records; backfill beneficiary rows from approved applications; backfill release `application_id`.
4. Backfill status values (`under_review`, `incomplete`) and snapshot history from existing timestamps/flags; backfill snapshot for active submitted/decided applications from live profile rows where available.
5. Deploy both apps writing new fields/records and reading them (dual-read legacy labels where needed).
6. After an observation period, drop deprecated columns/enum values.

Every step needs a rollback path (additive changes are reversible; status rewrite should export a mapping table first). This phase will produce concrete SQL files for manual execution, not run them automatically.

---

## 8. Recommended interface structure

Keep the existing government-portal visual identity (navy institutional palette, panel layouts, mobile cards, modals, slide-overs). The changes below are structural/contextual, not a decorative redesign.

### 8.1 Staff navigation and queues

Navigation stays: **Dashboard · Applications · Document Verification · Beneficiaries · Releases** (Beneficiaries and Releases to be brought into the SPA to match Laravel; Service and Reports can follow in the parity phase).

- **Dashboard**: pipeline cards by application status (Submitted for screening, Under screening, For correction, Under evaluation, For approval, Approved, Waitlisted, Rejected) + document queue counts (awaiting verification, for correction, rejected) + releases summary; draft excluded from all staff counts.
- **Applications list**: status filter matches the new status names and excludes drafts by default; row primary action is contextual (e.g., `Start screening` for submitted, `Continue screening`, `View evaluation`, `Decide` for for_approval). No generic "Accept".
- **Document Verification** (existing refined module): remains the cross-application queue. Exclude documents belonging to draft applications; show application status alongside document status; allow review only in permitted application states; keep version list, verification history, Automated Document Assistance and versioned re-verification. Filters align with document statuses: All, Submitted, Under verification, Verified, For correction, Rejected.
- **Beneficiaries** and **Releases**: new SPA parity pages using the beneficiary registry and release linkage rules; Releases accessible only with `record_releases`.

### 8.2 Application Processing Workspace

Replace the current single long detail page's synthetic 4-step tracker and always-visible tool buttons with one status-driven workspace.

**Header (sticky on scroll for quick reference):** applicant name, reference number, application type, current status chip, document readiness summary (`n of m required verified`), and one contextual primary action with at most one/two secondary actions in an overflow menu.

**Progress indicator:** a compact six-stage indicator matching the real lifecycle — Submission → Screening → Documents → Evaluation → Decision → Beneficiary/Release — showing completion based on real status/records (not booleans). Document verification appears in the indicator as a readiness gate rather than an application status step.

**Sections (in order, single scrolling page with anchor navigation; two-column on desktop, stacked cards on mobile as today):**

1. **Applicant Information** — name, LRN/student ID, contact, address/barangay, birth details, civil status, guardian summary; source is the application snapshot once submitted (live profile for drafts/legacy).
2. **Academic Information** — school, school type, year level, course/major, academic standing.
3. **Family & Financial Information** — parents/guardians, occupations, household annual income, siblings/contact details as recorded.
4. **Documentary Requirements** — one row per required key from the program configuration: label, status chip (Not uploaded / Submitted / Under verification / Verified / For correction / Rejected), version indicator and count, submitted/verified dates, latest remarks, and allowed actions: Preview (viewer modal), Review/Decide (same modal used in Document Verification, permission-gated), Mark received (F2F keys, permission-gated), Request missing document. Guardian rows keep the combined 3-step presentation. A "Open in Document Verification" link per document/application supports the shared queue.
5. **Eligibility Screening** — computed checklist from configured criteria (with values from snapshot) and a read-only check result; document-rule readiness summary; waiver record if used; screening history (screener, start time, result).
6. **Evaluation** — latest evaluation summary (outcome, findings, evaluator, date) plus collapsible prior evaluations; when application is `under_evaluation` and actor has `evaluate_applications`, an "Evaluate" action opens the evaluation form (criteria checklist, findings, recommendation); otherwise read-only. No endorsement checkbox/button.
7. **Final Decision** — when `for_approval` and actor has `approve_applications`: decision bar (Approve / Reject / Waitlist) with remarks rules; otherwise latest decision record (decision, approver, date, remarks, waitlist rank if any) and prior decisions history.
8. **Application History** — unified chronological timeline (newest first) merging status transitions, document verification events summary (with links to document history), evaluation saves, decisions, correction/resubmission, beneficiary registration and releases; each entry shows actor, role/capability, timestamp, from → to status, remarks. Backed by structured tables, not parsed log text.

**Contextual action matrix:**

| Application status | Primary action | Secondary / tools (permission-gated) |
|---|---|---|
| `submitted` | Start screening | Preview snapshot/docs |
| `under_screening` | Pass to evaluation (disabled with reason list until document rule met) | Request missing document, Return for correction, Verify documents inline |
| `for_correction` | Waiting for applicant resubmission (no primary staff action) | View remarks, Request another document, Cancel correction and resume screening (optional, logged) |
| `under_evaluation` | Save evaluation | Return for correction; combined Evaluate & Decide if actor also has approve capability |
| `for_approval` | Approve / Reject / Waitlist (decision modal) | View evaluation, preview documents; Reopen decision not offered forward |
| `approved` | Open beneficiary / (if finance) Record release shortcut | Exceptional reopen decision (approver, reason) |
| `waitlisted` | Promote to approved / Close as rejected | View decision notes |
| `rejected` | — | View decision reason |
| `draft` | (not visible in staff workspace) | — |

The four-step tracker, Accept button, Endorsement button/flag, and always-visible modal tools are removed from the UI. Existing buttons such as quick Verify on document rows can remain inside the Documentary Requirements section where they follow the new document transition rules.

### 8.3 Student portal alignment

- **Status labels:** use the proposed status names everywhere (Dashboard, Requirements, Tracking): `submitted` shows "Submitted — awaiting screening" (not "Under Review"); `under_screening`, `under_evaluation`, `for_approval` each have plain-language descriptions of what is happening; `for_correction` shows an action banner with staff remarks and a "Resubmit" path; `waitlisted` and `rejected` show the recorded note/reason.
- **Tracking timeline:** steps become Account → Application Submitted → Screening → Document Verification → Evaluation → Decision (with sub-status for correction/resubmission), driven by real status values and evaluation/decision records. Corrections show as a return loop, not a final decision.
- **Requirements page:** document cards show the six document statuses independently of the application status; resubmission is only allowed when the application/document is in an editable correction state (or draft); verified documents stay locked with the existing message. The wizard/Requirements gating matches BR13 so drafts cannot inject documents into the staff queue.
- **Resubmission UX:** one clear "Resubmit application" action after completing corrections; reference remains the same; confirmation states what was resubmitted.
- **Benefits/Obligations:** read from the beneficiary registry and releases linkage; no visible change for approved scholars beyond accuracy.
- **Profile edits:** editing profile data while a new draft/application exists must not alter displayed data of already-submitted applications (snapshot).

### 8.4 Admin console

- **Users:** staff capability assignment (checkboxes per capability) with clear plain-language labels; audit logged.
- **Settings:** program requirements (which documents are required, channels camera/gallery/physical, college-only flags), evaluation criteria template, document rule (`require_verified_documents_before_evaluation`, waivers on/off), existing re-application and announcement settings preserved.
- **Activity logs:** keep append-only view; optionally add filters for application/document history by subject.

### 8.5 UX and compliance notes

- Action visibility is driven by status + capability; disabled controls explain the missing prerequisite in one sentence (for example "All required documents must be verified before evaluation").
- Every modal that changes state shows required-remark hints before submission and surfaces backend validation errors verbatim.
- Mobile layouts preserve the current card/modals patterns and bottom navigation; the Application workspace becomes stacked sections with the sticky primary action rather than a long all-actions page.

---

## 9. Suggested rollout and decisions needed

### Phased rollout (after this design is approved)

1. **Phase 1 — Correctness fixes with minimal schema impact:** hide drafts from staff lists/queues/dashboard counts; block document capture into queues from drafts; guard application status transitions in both apps; align Laravel F2F document update with `document_status`; align labels (`submitted` vs `under review`, `incomplete` displayed as correction); enforce verification before evaluation in UI/backend; require remarks/reasons server-side.
2. **Phase 2 — Status model, history, capabilities:** add enum values + mapping, `application_status_history`, capability table/helpers, transition trigger/RPC, tightened RLS; update staff workspace to the new contextual action model and student tracking labels.
3. **Phase 3 — Evaluation/decision records, beneficiary registry, releases linkage, snapshots:** `application_evaluations`, `application_decisions`, `beneficiaries`, release validation; bring Beneficiaries and Releases into the SPA with Laravel parity; backfills.
4. **Phase 4 — Atomic RPCs, configuration unification, parity, cleanup:** transactional RPCs shared by both apps, program requirements/criteria configuration, Reports/Service parity as needed, then deprecate/drop legacy fields.

### Decisions needed from NEAP before implementation

> **RESOLVED 2026-12-18:** All decisions are answered in `docs/decision-register.md` (D1–D13). D1 = waitlist with rank per period; D2–D13 = approved as proposed. The architecture that supersedes this proposal's design is `docs/phase3-technical-architecture.md`. The list below is kept for history only.

1. Does NEAP actually use a **waitlist**? (If not, omit `waitlisted` to avoid an unused status; adding it later is a small additive change.)
2. **Who is the authorized approver**, and should the NEAP Head use a staff account with `approve_applications`, or should admin capability govern approval without opening the staff panel?
3. Is the default document rule **all required documents verified before evaluation**, or should some documents be allowed to remain pending (for example physical documents received but verified later)? Should waivers exist, and who may grant them?
4. What are the **official evaluation criteria** (residency, enrollment, income bracket/threshold, academic standing, etc.) and which are pass/fail versus scored?
5. Should a **rejected** applicant be allowed to start a new application immediately or only when re-application is opened (matching the approved-scholar gate)?
6. Should verified-document **re-verification** be allowed only before final decision (recommended), or also afterward with approver reopen?
7. SPA/Laravel scope for Beneficiaries, Releases, Service and Reports parity: bring all four into the SPA, or keep some Laravel-only for now?

No files other than this proposal were created or modified, and no database changes were applied.
