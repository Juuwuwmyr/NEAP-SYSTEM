# E-NEAP — Decision Register (Pre-Implementation)

**Prepared:** 2026-12-18, following the Phase 1 audit (`docs/system-audit-phase1.md`).
**Status:** ALL DECISIONS ANSWERED — D1 (waitlist with rank) and D2–D13 (approved as proposed) confirmed by NEAP on 2026-12-18. Implementation proceeds module by module per `docs/phase3-technical-architecture.md` (migrations M1–M13) and the P0–P4 roadmap.
**Scope:** Decisions required before Phase 2 of the approved audit plan. This register is the source of record for the choices encoded in migrations, RPCs/guards and UI.
**Related:** `docs/system-audit-phase1.md` (findings A1–E8, roadmap P0–P4), `docs/workflow-reengineering-proposal.md` (problems P1–P15, §6 capability model, §9 decisions 1–7).

How to use this register: each section states the question, the evidence found in the codebase, concrete options, a recommended default, and a decision-record block. All recommendations below were approved by NEAP on 2026-12-18 and are now fixed rules; any tunable parameter (threshold, waiver toggle, retention months) is stored as configuration data in the admin console, not hardcoded.

---

## Summary

| ID | Topic | Status | Decision (one line) |
|---|---|---|---|
| D1 | Waitlist | **ANSWERED** | Waitlist with rank per period; promote to approved or close as rejected; student sees waitlist state. |
| D2 | Authorized approver | **ANSWERED** (as proposed) | Dedicated **staff** account for the NEAP Head holding approver capability (`application.decide`); admin keeps an emergency override in the admin console with step-up confirmation and audit. |
| D3 | Document rule & waivers | **ANSWERED** (as proposed) | Configurable gate: default all required documents `verified`; per-requirement `received` option for physical docs; waivers off by default, granted by approver capability with mandatory reason; approval also requires the rule or a waiver. |
| D4 | Evaluation criteria | **ANSWERED** (as proposed) | Configurable criteria table (pass/fail + optional scored), seeded with residency, enrollment, income bracket, academic standing, completeness, declaration; thresholds editable in admin console. |
| D5 | Rejected re-application | **ANSWERED** (as proposed) | Rejected applicants may start a new application only when a new application period is open (same gate as approved scholars); one active application per user per period. |
| D6 | Re-verification timing | **ANSWERED** (as proposed) | Reopen verified document only before final decision with reason; after a final decision only through an approver-led application reopen. |
| D7 | SPA scope (Beneficiaries, Releases, Service, Reports) | **ANSWERED** (as proposed) | Bring all four into the SPA, phased: Beneficiaries + Releases first, then Service + Reports; no Laravel-only operational modules. |
| D8 | Laravel database status | **ANSWERED** (as proposed) | Treat Laravel as a reference implementation and put it in maintenance mode after confirming/exporting any real data; no dual-run unless NEAP confirms live data. |
| D9 | Notification channels | **ANSWERED** (as proposed) | In-app inbox + web push only for the next release; schema email-ready, email delivery deferred pending provider/budget. |
| D10 | OCR extraction | **ANSWERED** (as proposed) | Keep `document_ocr_results` dormant for the next release (do not drop yet); vision remains advisory classification only. |
| D11 | Capture evidence policy | **ANSWERED** (as proposed) | Server-issued capture sessions mandatory for new submissions immediately, with one admin rollback toggle; client-asserted evidence not accepted as official. |
| D12 | Separation of duties | **ANSWERED** (as proposed) | Configurable per program/period; default requires evaluator ≠ final approver; endorsement folded into the evaluator's hand-off to the approver queue. |
| D13 | Retention period | **ANSWERED** (as proposed) | Configurable `retention_policies` table with defaults: documents/versions 5 years (verification metadata 10), capture device/IP 24 months, advisory screening 24 months, audit logs 5 years, notifications 12 months. |

---

## How answered decisions will be recorded

1. **This register is the source of record.** When NEAP answers a decision, its section status flips from `PENDING CONFIRMATION` to `ANSWERED`, the decision-record block is completed (chosen option, notes/parameters, date, decided by), and the summary table is updated.
2. **Audit/proposal documents get a reference, not a rewrite.** `docs/system-audit-phase1.md` ("Open decisions required before Phase 2 implementation") and `docs/workflow-reengineering-proposal.md` (§9 "Decisions needed from NEAP before implementation") will each gain a short note pointing to the corresponding D-number in this register. Historical findings stay intact.
3. **Implementation encodes the choice.** Answered decisions become fixed rules in migrations, RPCs/guards and UI copy (for example the D1 waitlist status and RPCs, or the D2 approver capability grant).
4. **Unanswered decisions stay parameterized.** Policies are stored as configuration data with safe defaults labelled "pending NEAP confirmation" (period settings, criteria rows, policy rows, retention rows). Nothing is hardcoded; changing a default later is an admin-console edit or a seeded configuration migration, not a code rewrite.
5. **Every phase report** lists which decisions it relied on and which defaults are still awaiting confirmation.

### Note on D1 implementation scope (not yet implemented)

D1 is answered: **NEAP uses a waitlist with ranking.** The defined scope, to be built in the workflow phase, is:

- Add `waitlisted` to the `application_status` enum (today 6 values, `supabase/migrations/20261213000000_init_neap.sql:50`).
- Record waitlist rank per period and the waitlist decision (rank, notes, approver, period) in an append-only decision/waitlist structure, with one active waitlist position per application.
- Server RPCs: waitlist an application (from `for_approval`), **promote** a waitlisted application to `approved` (then beneficiary registration becomes available), and **close** a waitlisted application as `rejected` (mandatory reason). Ranking changes and re-ordering are audited.
- Staff/admin UI: waitlist queue ordered by rank with period filter, promote/close actions, notes.
- Student UI: waitlist state with plain-language explanation and position/notation as NEAP chooses to display; tracking timeline reflects waitlist → approved/rejected.
- No code has been changed yet; this note only fixes the agreed scope.

---

## D1 — Waitlist

**Status:** ANSWERED
**Question:** Does NEAP use a waitlist when qualified applicants exceed available slots?

**Decision taken:** Yes — NEAP uses a waitlist **with ranking** (see scope note above).

**Evidence:** The current status enum has no waitlist value (`20261213000000_init_neap.sql:50`: `draft, submitted, under_review, approved, rejected, incomplete`); the proposal flagged the omission and made `waitlisted` conditional on this answer (`workflow-reengineering-proposal.md` §4.4, §9 decision 1). Rank per period and promote/close RPCs were not part of the original Phase 1 drawing and are now added to scope.

**Decision record:**
- Chosen option: Waitlist with rank per period; promote to approved or close as rejected.
- Notes / parameters (optional to refine later): rank ordering rule (staff-assigned vs score-based), waitlist expiry per period, whether students see numeric rank.
- Date: 2026-12-18
- Decided by: NEAP (Jumyr M. Moreno)

---

## D2 — Authorized approver and account type

**Status:** ANSWERED (approved as proposed, 2026-12-18)
**Question:** Who is authorized to record the final decision (approve / reject / waitlist), and should the NEAP Head use a staff account with approve capability, or should admin capability govern approval without opening the staff panel?

**Why it matters / evidence:**
- `user_role` has exactly three values (`student`, `staff`, `admin`; `20261213000000_init_neap.sql:35`) and the panels are role-strict: admin accounts bounce out of `/staff/*` routes, and the SPA staff layout only adds an Admin Console link for admins (`supabase-app/src/layouts/StaffLayout.jsx:9-18,40`).
- Every staff member has every authority today: RLS uses `is_staff()` (staff **or** admin; `init_neap.sql:166-180`) on applications, documents, versions and releases (e.g. lines 1046-1052, 1085-1091, 1268-1272). "Endorse to NEAP Head" is only the boolean `forwarded_to_head` / `forwarded_at` (`applications` columns, `init_neap.sql:533-537`; Laravel `StaffController::forward`, `app/Http/Controllers/StaffController.php:318-339`). No approver identity is stored server-side.
- Audit finding B4/P12: any staff can approve or reject; there is no accountable approver role.

**Options:**
- **A — Staff account for the NEAP Head with `approve_applications` capability (recommended).** Add a capability join table + `has_capability()` checks on the decision RPCs. Staff panel gains the approver queue for that account. Pros: keeps one-panel-per-role invariant, keeps accountability inside the workflow with structured history, supports a backup approver. Cons: NEAP Head gets a second (staff) login distinct from any admin account.
- **B — Admin-role approval through the admin console.** Add an "Approvals" module to the admin panel that calls the same decision RPCs. Pros: no new staff login; admin already holds all rights. Cons: admins currently cannot see the staff workspace; duplicating review UI in the admin panel is extra surface, and it conflicts with the design principle that admin accounts stay in the admin console.
- **C — Open the staff panel to admins as well.** Pros: simplest routing change. Cons: breaks the role-routing invariant documented in the proposal and widens admin exposure to day-to-day staff operations; not recommended.

**Recommendation — APPROVED by NEAP (2026-12-18):** Option A. Create a staff account for the NEAP Head (and optionally one named backup approver) holding `approve_applications`; designate them by name per period. Admin keeps an emergency override capability that acts only through admin-console RPCs with typed reason and step-up confirmation, and is fully audited. Capability grants are made only in Admin → Users and logged.

**Decision record:**
- Chosen option (A/B/C): A — dedicated staff account for the NEAP Head holding approver capability (`application.decide` in the Phase 3 capability catalogue, `approve_applications` in the proposal naming); admin keeps an emergency override that acts only through admin-console RPCs with typed reason and step-up confirmation, fully audited.
- Named approver account(s) and backup for the current period: to be designated by NEAP in Admin → Users via capability grant (not auto-assigned by migration).
- Notes: capability grants are made only in Admin → Users and logged; admin accounts remain role-strict to the admin console.
- Date: 2026-12-18
- Decided by: NEAP (Jumyr M. Moreno)

---

## D3 — Document rule and waivers

**Status:** ANSWERED (approved as proposed, 2026-12-18)
**Question:** Is the rule "all required documents verified before evaluation", or may some remain pending (for example physical documents received at the office but verified later)? Should waivers exist, and who may grant them?

**Why it matters / evidence:**
- No prerequisite is enforced today: the SPA "Record final decision" can approve with missing/unverified documents, and Laravel `updateStatus` / `evaluate` accept any status/eligibility without checking documents (`StaffController.php:234-312`; audit B2, proposal P4).
- Documents split operationally into online captures (7 keys: birth certificate, residency, enrollment, good moral, parent ID, guardian selfie, LandBank) and physical documents handed in at the office (application form, affidavit, 2×2 photo) — defined as constants in `supabase-app/src/constants/scholarship.js:3-15,60-140`; Laravel `StaffController::APPLICATION_DOCUMENT_TYPES` mirrors them (`StaffController.php:37-49`). Physical documents are legitimately **received** before they are **verified** (`application_documents.received_at`, `submission_type = 'f2f'`, `init_neap.sql:558,565`; SPA `recordDocumentReceived`, `supabase-app/src/lib/data.js:848`).
- Document statuses are `submitted, under_verification, verified, for_correction, rejected` (`init_neap.sql:80`); Laravel's F2F update writes only the legacy `verification_status`/`is_verified`, not `document_status` (`StaffController.php:404-458`; proposal P7).

**Options:**
- **A — Strict: every applicable required document `verified` before evaluation.** Pros: simplest, strongest evidence standard. Cons: stalls applications while physical papers wait for verification even though the student complied at the counter.
- **B — Configurable per requirement (recommended).** Each requirement gets `min_state` ∈ `verified | received | submitted`. Default `verified` for all, with `received` allowed for F2F keys per NEAP choice in the requirements config. Gate (`pass_to_evaluation` RPC) checks the configured rule and returns a plain-language list of unmet items. Waivers: off by default; if enabled, a waiver row (requirement, reason, actor, period) granted only by `approve_applications` (or a dedicated `waive_requirements` capability) with mandatory reason; waivers are visible in the application workspace and reports. Pros: matches office reality, configurable not hardcoded, auditable. Cons: slightly more configuration and guard logic.
- **C — No gate before evaluation.** Keep current behaviour with advisory checklist only. Cons: reproduces the audit's S1 finding; not recommended.

**Recommendation — APPROVED by NEAP (2026-12-18):** Option B with these defaults (editable in admin console): all requirements `verified`; physical keys (`application_form`, `affidavit`, `photo`) may be configured `received` if NEAP confirms evaluation may proceed while their verification is pending; waivers disabled initially, grantable to `approve_applications` only, with mandatory reason; approval of an application also requires the same rule to be satisfied (so a waiver must exist if anything is unverified).

**Decision record:**
- Chosen option (A/B/C): B — configurable per-requirement document rule; default every applicable required document `verified`; per-requirement `received` option for physical documents; waivers off by default, granted only by approver capability with mandatory reason; application approval also requires the rule satisfied or a waiver on record.
- If B: which requirements may be `received` instead of `verified` (physical keys only / list): physical keys `application_form`, `affidavit`, `photo` may be configured `received` per requirement; seeded as `verified` until NEAP edits them in the requirements config.
- Waivers allowed? (yes/no) — who may grant: disabled by default (admin toggle); when enabled, granted only by approver capability (`application.decide`) with mandatory reason and audit.
- Notes: all thresholds/rules live in `program_period_requirements` config, never hardcoded.
- Date: 2026-12-18
- Decided by: NEAP (Jumyr M. Moreno)

---

## D4 — Official evaluation criteria

**Status:** ANSWERED (approved as proposed, 2026-12-18)
**Question:** What are the official NEAP evaluation criteria (residency, enrollment, income bracket/threshold, academic standing, etc.) and which are pass/fail versus scored?

**Why it matters / evidence:**
- Evaluation is currently a three-value `eligibility` enum (`pending/eligible/ineligible`, `init_neap.sql:55`), free-text `evaluation_remarks`, and booleans `recommended_for_approval` / `forwarded_to_head` (`init_neap.sql:531-537`). No criteria exist in the schema; Laravel `evaluate` accepts whatever text the staff types (`StaffController.php:272-312`). Staff can therefore apply different standards to similar applicants, and reports cannot summarize "why" an application passed or failed.
- Applicant data that criteria could draw on already exists: `applicant_profiles` (address/municipality, birthday), `educational_backgrounds` (school, year level, academic standing), `family_backgrounds.household_annual_income` (`init_neap.sql:457-521`; seed example at 1432-1470).

**Concrete configurable schema proposal (seeded, not hardcoded):**

```
eligibility_criteria (
  id, period_id -> program_periods, program/level ('college'|'shs'|'all'),
  code, label, description, help_text,
  rule_type check in ('pass_fail','scored'),
  pass_fail_source text,           -- e.g. derived field or staff attestation
  weight numeric, threshold numeric, min_pass_score numeric,
  required boolean default true, active boolean default true, sort_order int,
  created_by, updated_at
)
application_evaluation_results (
  id, evaluation_id -> application_evaluations,
  criterion_id -> eligibility_criteria, criterion_snapshot jsonb, -- label/rule at time of evaluation
  result check in ('pass','fail','waived','not_applicable'),
  score numeric, evidence_note text, created_at
)
```

Overall outcome = every required pass/fail criterion is `pass` (or waived) AND, if any scored criteria are active, weighted score ≥ configured threshold. The evaluation record stores a `criteria_snapshot` so later threshold edits never rewrite history (proposal R3).

**Recommended default criteria (editable in admin console; thresholds must be confirmed by NEAP):**

| Code | Criterion | Type | Default source / suggested default |
|---|---|---|---|
| `residency` | Resident of Naujan, Oriental Mindoro | pass/fail | Municipality/barangay in `applicant_profiles` + `residency_cert`; default: declared municipality = Naujan |
| `enrollment` | Enrolled (or incoming) in a recognized school in the covered level | pass/fail | `educational_backgrounds.school_name` / year level + `enrollment_cert`; default: school year matches active period |
| `income` | Household annual income within NEAP ceiling | pass/fail (optionally scored by bracket) | `family_backgrounds.household_annual_income`; **default threshold blank — NEAP to supply** (placeholder configurable value) |
| `academic_standing` | Satisfactory academic standing (no failing grade / GWA threshold) | pass/fail or scored | `educational_backgrounds.academic_standing` + `good_moral`; **default rule/threshold blank — NEAP to supply** |
| `completeness` | Required documents consistent with declared data | pass/fail | Derived from document readiness; default: D3 rule satisfied |
| `declaration` | Signed declaration accepted | pass/fail | `applications.declaration_accepted` / `declaration_signed_at` |

**Options:**
- **A — Keep simple eligibility enum + free text (status quo).** Pros: zero build. Cons: non-configurable, non-auditable, inconsistent decisions.
- **B — Configurable criteria set with pass/fail + optional scored criteria (recommended).** Admin console manages criteria and thresholds; evaluator form renders the active criteria checklist; results stored per evaluation. Pros: policy is data, auditable, reportable, supports future program changes without code. Cons: one migration + admin CRUD + updated evaluation form.
- **C — Fixed scored rubric hardcoded in app.** Pros: quick. Cons: violates configurable-policy goal; every NEAP change becomes a code change.

**Recommendation — APPROVED by NEAP (2026-12-18):** Option B. Seed the six criteria above as active defaults (pass/fail, with `income` optionally scored by bracket if NEAP wants ranking/tie-breaks; waitlist ordering in D1 can then reference the score if desired). Leave income ceiling and academic-standing rule as explicit configured parameters that NEAP fills in; until filled they are displayed as "not yet configured" and evaluation falls back to staff judgment with mandatory remarks.

**Decision record:**
- Chosen option (A/B/C): B — configurable `eligibility_criteria` table (pass/fail + optional scored); seeded with six editable criteria: `residency`, `enrollment`, `income`, `academic_standing`, `completeness`, `declaration`.
- Final criteria list; pass/fail vs scored; weights/thresholds:
  - Residency: pass/fail — declared municipality = Naujan + residency certificate.
  - Enrollment: pass/fail — enrolled/incoming at a recognized school in the covered level.
  - Income ceiling / brackets: pass/fail (optionally scored by bracket) — threshold **blank** for NEAP to configure.
  - Academic standing (minimum GWA / no failing grade): pass/fail or scored — rule/threshold **blank** for NEAP to configure.
  - Other criteria: completeness (derived from D3 document rule) and declaration (signed) seeded as pass/fail.
- Notes: evaluation stores a `criteria_snapshot`; until a threshold/rule is configured it shows "not yet configured" and evaluation falls back to staff judgment with mandatory remarks.
- Date: 2026-12-18
- Decided by: NEAP (Jumyr M. Moreno)

---

## D5 — Re-application by rejected applicants

**Status:** ANSWERED (approved as proposed, 2026-12-18)
**Question:** May a rejected applicant start a new application immediately, or only when re-application is opened (matching the approved-scholar gate)?

**Why it matters / evidence:**
- Approved scholars are gated by `settings.reapplication_open` (`supabase-app/src/lib/data.js:142-149`, set in Admin → Settings `supabase-app/src/pages/admin/Settings.jsx:9,140-171`).
- Rejected applicants are not gated: `ensureApplication` reuses an application unless status is `rejected` or `approved` (`data.js:137-140`), and the re-application setting is checked **only** when an approved application exists (`data.js:142-150`). A rejected applicant can immediately create a fresh draft and re-submit indefinitely; one active application per user per period is not enforced (audit B10, proposal P1/BR1).
- The proposal (§4.3, §9 decision 5) recommends new applications for rejected applicants only via the gate, using `for_correction` for fixable problems instead of rejection.

**Options:**
- **A — Immediate re-application (status quo).** Pros: student-friendly. Cons: reopens the queue repeatedly, undermines finality of decisions, allows re-rolling after rejection.
- **B — Rejected applicants gated like approved scholars (recommended).** New application only when a period is open and `reapplication_open`/period flag allows re-application; rejected is terminal for that application. Fixable issues should be handled with `for_correction` before a rejection is recorded. Enforce "one active application per user per period" in the DB. Pros: consistent rule for both groups, predictable workload, auditable. Cons: rejected applicants must wait for the next window unless NEAP opens re-application.
- **C — Immediate only inside an open period, with one active application per period and a cooling period.** Pros: fairer than A without waiting a full cycle. Cons: still lets rejected applicants re-apply in the same cycle; more config.

**Recommendation — APPROVED by NEAP (2026-12-18):** Option B, implemented as a configurable `reapply_policy` on the period (`next_open_period` default; `when_reapplication_open` = same manual toggle; `immediate_within_period` = C). Regardless of option, enforce one active (non-final) application per user per period, and require mandatory reason before rejecting so applicants understand whether waiting is the intended next step.

**Decision record:**
- Chosen option (A/B/C): B — rejected applicants may start a new application only when a new application period is open (same gate as approved scholars, period flag + `reapplication_open`); rejected is terminal for that application; one active application per user per period enforced in the DB.
- Notes (e.g. appeal process outside the system): fixable problems should use `for_correction` before a rejection; rejection remarks mandatory; no appeal module in scope.
- Date: 2026-12-18
- Decided by: NEAP (Jumyr M. Moreno)

---

## D6 — Re-verification of verified documents

**Status:** ANSWERED (approved as proposed, 2026-12-18)
**Question:** Should re-verification of a verified document be allowed only before the final application decision, or also afterward with an approver reopen?

**Why it matters / evidence:**
- Verified documents are locked (`locked_at`, `protect_document_fields` trigger, `init_neap.sql:350-407,567,577`) for students, but **staff can update verified rows directly** because the guard only restricts non-staff (`init_neap.sql:357`), and staff may update `document_versions` (`supabase/migrations/20261218120000_document_version_staff.sql:12-16`). There is no reopen reason, no capability check, and no time bound.
- Verification history is append-only in `document_verifications` and `document_versions` is versioned (`init_neap.sql:615-662`), so every re-decision can be preserved without overwriting history.
- Proposal §5.2/§5.3 proposes reopening only while the application is in active processing, and after a final decision only through an application-level approver reopen (`workflow-reengineering-proposal.md:347-350,367`). Audit B2/A2 show approvals are currently possible with pending documents, so tightening the lock matters.

**Options:**
- **A — Reopen only before the final decision.** Allowed while application is in active processing (`submitted`, `under_screening`, `for_correction`, `under_evaluation`, `for_approval`) by `verify_documents` with mandatory reason. After a final decision, a verified document can never change. Pros: strongest finality. Cons: an error discovered after approval cannot be corrected without workarounds.
- **B — Reopen before final decision, or after via approver reopen (recommended).** Same as A during processing; after `approved`/`rejected`/`waitlisted`, reopening a verified document requires the application to be reopened first (`approved → for_approval` or an explicit `reopen` action) by an approver (`approve_applications`) with mandatory reason. Prior verification rows are never edited; a new decision row is appended and beneficiary/release effects are handled per the reopen policy. Pros: auditable correction path, no silent edits, preserves finality by default. Cons: one extra controlled flow.
- **C — Any staff may reopen any verified document at any time (current effective behaviour).** Pros: none beyond convenience. Cons: destroys the meaning of "verified" and final decisions; not recommended.

**Recommendation — APPROVED by NEAP (2026-12-18):** Option B. Implement `reopen_verified_document` RPC requiring `verify_documents` + mandatory reason while the application is active, and requiring an approver reopen when the application is final; student edit remains blocked because the document is not `for_correction`/`rejected`. Every reopen writes history and audit.

**Decision record:**
- Chosen option (A/B/C): B — reopen a verified document only before the final decision (`reopen_document` RPC, capability `document.reopen`, mandatory reason); after a final decision only through an approver-led application reopen (`application.decide`, mandatory reason); prior verification rows are never edited, a new decision row is appended.
- Notes (who may reopen after final decision): approver capability (`application.decide`) with mandatory reason; student edits stay blocked.
- Date: 2026-12-18
- Decided by: NEAP (Jumyr M. Moreno)

---

## D7 — SPA/Laravel scope for Beneficiaries, Releases, Service and Reports

**Status:** ANSWERED (approved as proposed, 2026-12-18)
**Question:** Should all four operational modules be brought into the SPA, or should some remain Laravel-only for now?

**Why it matters / evidence:**
- The SPA staff navigation exposes only Dashboard, Applications and Document Verification (`supabase-app/src/layouts/StaffLayout.jsx:9-12`). Beneficiaries, Releases, Service and Reports exist only in the Laravel mirror (`resources/js/Pages/Staff/...`; proposal §1.1). The admin dashboard links to `/staff/documents`, which admin routes cannot open (audit E7).
- The Supabase database already contains the underlying tables: `scholarship_releases` (`init_neap.sql:726-739`), `service_activities` and `service_participations` (`init_neap.sql:741-766`), with owner-read and staff-all RLS (`init_neap.sql:1262-1296`). SPA students already read releases/activities (`supabase-app/src/lib/data.js:731-760`). The modules therefore cannot be maintained by staff in the deployed product today.
- The Laravel mirror defaults to its own SQLite connection (`config/database.php:20`), so Laravel-side release/service/beneficiary data may not even live in Supabase (see D8).

**Options:**
- **A — Bring all four into the SPA (recommended), phased.** Beneficiaries and Releases first (core program operations tied to approvals and grants); Service obligations and Reports follow. laravel pages remain reference only. Pros: single product, consistent data source, admin/staff parity, pagination/RLS applied once. Cons: more build work across P2.
- **B — Beneficiaries and Releases into SPA now; Service and Reports stay Laravel-only until a later phase.** Pros: smaller initial scope. Cons: staff still switch systems for obligations/reports; divergence persists; depends on D8 (if Laravel is not live, those pages have no usable data source).
- **C — Keep all four Laravel-only and deep-link from SPA.** Pros: least build. Cons: cross-app auth/data split, poor mobile UX, contradicts the audit's A1/B9/P13 findings; not recommended.

**Recommendation — APPROVED by NEAP (2026-12-18):** Option A, phased as in the P2 roadmap (audit §13 item 11): Beneficiaries and Releases built against `beneficiaries` and extended `scholarship_releases`/grant schedule, then Service obligations and Reports/export. If NEAP wants a smaller first release, Option B is acceptable only on condition that D8 confirms no live Laravel-only data, and the SPA does not link to dead routes.

**Decision record:**
- Chosen option (A/B/C): A — bring all four into the SPA, phased: Beneficiaries + Releases first, then Service + Reports; no Laravel-only operational modules.
- If phased/B: order and first-release scope: Phase A — Beneficiaries (from approved applications) and Releases (grant allocation + release monitoring); Phase B — Service obligations and Reports/export.
- Notes: Laravel pages remain reference only; remove dead `/staff/documents` link from admin dashboard.
- Date: 2026-12-18
- Decided by: NEAP (Jumyr M. Moreno)

---

## D8 — Laravel database: live system or reference implementation?

**Status:** ANSWERED (approved as proposed, 2026-12-18)
**Question:** Is the Laravel mirror a live production system with its own data, or a reference implementation?

**Why it matters / evidence:**
- Laravel's default DB connection is `sqlite` (`config/database.php:20`; `.env.example` also points to SQLite per the Phase 1 audit A1). The SPA talks to Supabase Postgres and is the deployed Vercel product (audit §1.1–1.2).
- Rules have drifted between the two: Laravel validates capture expiry, blocks destructive user deletion when records exist, and protects the last admin (`AdminController.php:166,191,237,465`), while the SPA does none of these (`data.js:1325-1341`; `Users.jsx:226-241`). Laravel uses a hardcoded semester list (`AdminController.php:372`) and does not save `shs_benefit` (`AdminController.php:376-401`; audit A4).
- If separate SQLite data exists (real applications, releases, service records), putting Laravel into maintenance mode without export would strand records; if it is only a reference/demo, dual-running doubles maintenance for no operational value (audit A1/P13, roadmap item 16).

**Options:**
- **A — Reference implementation → maintenance mode (recommended if no live data).** Freeze new features in Laravel; keep templates/PDF references and route parity notes; SPA becomes the sole operational system. Pros: removes dual-rule drift, halves maintenance, aligns with the target architecture. Cons: requires confirming no unique production data exists and exporting anything that does.
- **B — Live production system with its own data → dual-run with parity work.** Both apps stay live, every rule/feature must be implemented twice (or Laravel calls shared RPCs), and reports must state which DB they read. Pros: no migration. Cons: expensive, risky, perpetuates divergence; only justified if NEAP genuinely operates both.
- **C — Retire Laravel application entirely** after confirming data and extracting templates/PDFs into the SPA asset pipeline. Pros: cleanest end state. Cons: irreversible; requires backup and explicit approval; better as a later cleanup than a first step.

**How NEAP can verify (read-only, no secrets shared):** confirm whether any Laravel deployment URL is in active use by staff; on that server, check `DB_CONNECTION`/database file and row counts of `applications`, `scholarship_releases`, `service_participations`; if counts are zero or contain only seed/test rows, Option A applies. If real rows exist, export them (CSV per table) and import into Supabase before freezing Laravel.

**Recommendation — APPROVED by NEAP (2026-12-18):** Determine live status with the check above. Default recommendation is **Option A (reference → maintenance mode)** if no live data; if live data is confirmed, do a one-time verified export/import to Supabase and then move to A. Do not dual-run indefinitely.

**Decision record:**
- Laravel live? (yes/no; evidence checked): not confirmed live — treated as reference implementation (default SQLite, no confirmed production data).
- Chosen option (A/B/C): A — reference implementation → maintenance mode; SPA is the sole operational system.
- Data export/import needed? (tables, owner): only if NEAP confirms real Laravel-side rows exist; export CSV per table and import to Supabase before freezing (owner: NEAP).
- Notes: keep the Laravel app working (templates/PDF references, route parity notes); no new Laravel features.
- Date: 2026-12-18
- Decided by: NEAP (Jumyr M. Moreno)

---

## D9 — Notification channels

**Status:** ANSWERED (approved as proposed, 2026-12-18)
**Question:** Should notifications be in-app inbox + web push only, or also email (which requires SMTP/provider setup)?

**Why it matters / evidence:**
- There is no `notifications` table. The student feed is derived in the browser from applications/documents/requests/announcements/deadline, with read markers in `localStorage` (audit E3); staff/admin see announcements only. Push exists via `push_subscriptions` (`supabase/migrations/20261213140000_push_notifications.sql:5`), the `push` Edge Function and VAPID keys (audit §1.2).
- No application code sends email today. Only Supabase Auth emails (confirmation, password reset) use SMTP, and sign-up throttling has already been an issue (`supabase-app/src/context/AuthContext.jsx:47,58-71,361`; project memory notes SMTP enablement pending).
- Audit E3/D4 and proposal §3.7/§7.2 call for a central `notifications` table written in the same transaction as the business action, cross-device read state, and push fan-out. Email carries PII (decision outcomes, names), requires a provider (SMTP/Resend/SES), has cost and deliverability concerns, and needs opt-in/consent handling under the Data Privacy Act.

**Options:**
- **A — In-app inbox + web push only (recommended).** New `notifications` table (recipient, type, entity, title/body ref, `read_at`, `delivered_at`, `push_status`, `channel` default `in_app`); RPCs create rows; Edge Function fans out push; existing derived feed retired once parity verified. Pros: no cost, no new secrets, immediate, PWA-native. Cons: students who never installed/enabled the PWA see updates only when they open the app.
- **B — Add email for all notifications.** Requires provider, sender domain (SPF/DKIM), template management, unsubscribe/consent, bounce handling, and a delivery queue; significant scope and recurring cost.
- **C — Add email only for final decisions (approved/rejected/waitlisted) and corrections.** Middle ground: official outcome letters emailed; everything else in-app. Still requires provider, domain and consent, and privacy review of email content (avoid sensitive details in subject lines).

**Recommendation — APPROVED by NEAP (2026-12-18):** Option A for the next release. Design the `notifications` table with a channel/outbox column and an `email_opt_in` profile flag so Options B/C can be added later without schema rework. If NEAP wants official emailed decision notices, treat C as a separate later phase with provider budget and a privacy-reviewed template; until then, students see the same information in-app and can print/save their decision notice.

**Decision record:**
- Chosen option (A/B/C): A — in-app inbox + web push only for the next release; `notifications` table email-ready (`channel`/outbox column, `email_opt_in` flag); email delivery deferred.
- If email: provider preference and owner of sender domain: deferred to a later phase (provider/budget TBD).
- Notes: notification rows written in the same transaction as the business action; existing derived feed retired once parity verified.
- Date: 2026-12-18
- Decided by: NEAP (Jumyr M. Moreno)

---

## D10 — OCR data extraction in scope?

**Status:** ANSWERED (approved as proposed, 2026-12-18)
**Question:** Is OCR data extraction from documents in scope for the next release, or should `document_ocr_results` stay dormant?

**Why it matters / evidence:**
- `document_ocr_results` (extracted_text, extracted_fields, mismatch_results, ocr_confidence, ocr_status; `init_neap.sql:664-676`) and its RLS policies (`init_neap.sql:1193-1208`) exist, plus `ocr_status` enum (`init_neap.sql:110`), but no code writes the table. The SPA writes `ocr_status: 'not_run'` on every staff assessment (`supabase-app/src/lib/data.js:1060`). The audit lists it as unused/legacy to either use or drop later (`system-audit-phase1.md` §1.6, A5).
- The current screening is Gemini-based classification/advisory risk and duplicate-hash checking only (`supabase/functions/document-vision/index.ts:12-24,316-356,693-704`); it never verifies fields against the application. The master prompt principle is AI advisory-only and data minimization: storing raw extracted text from government IDs and guardian selfies (`extracted_text` is free text) increases sensitive-PII footprint and breach exposure, and OCR accuracy on Philippine IDs/screenshots is uneven.

**Options:**
- **A — Keep dormant for the next release (recommended).** Leave the table in place, write nothing to it, keep `ocr_status = 'not_run'`. Pros: zero new PII storage, no new AI cost/quota surface, focuses effort on deterministic workflow. Cons: staff still read ID fields manually.
- **B — Advisory OCR in the next release.** Edge Function extracts candidate fields (name, ID number pattern, birthdate, account name/number for LandBank), compares with the application, and shows "possible mismatch — verify" only as advisory; staff decision never automated. Store only matched field keys and confidence in `document_security_assessments.detected_indicators` (or minimal `extracted_fields`), not full text. Requires per-user quota, prompt/privacy copy review, and retention aligned with D13.
- **C — Drop `document_ocr_results` now.** Cleanup only; requires backed-up migration and approval per change control; can be done in the later schema-cleanup phase regardless of A/B.

**Recommendation — APPROVED by NEAP (2026-12-18):** Option A for the next release. Decide B only if NEAP explicitly wants field-mismatch assistance and accepts storing derived fields under advisory-only, quota-limited, retention-limited conditions. In either case, no OCR output is ever shown to the student as proof of fraud or used to auto-reject, consistent with `document-vision` advisory wording.

**Decision record:**
- Chosen option (A/B/C): A — keep `document_ocr_results` dormant for the next release (do not drop); vision remains advisory classification only; `ocr_status = 'not_run'`.
- If B: fields to extract, max retention, who reviews mismatches: not in scope for the next release.
- Notes: no new OCR PII storage; any future OCR option must be advisory-only, quota-limited and retention-limited.
- Date: 2026-12-18
- Decided by: NEAP (Jumyr M. Moreno)

---

## D11 — Capture evidence policy

**Status:** ANSWERED (approved as proposed, 2026-12-18)
**Question:** Should server-issued capture sessions become mandatory immediately (client fallback rejected), or dual-run for one release?

**Why it matters / evidence:**
- The SPA inserts and updates `document_capture_sessions` directly as the owner: `capture_sessions_owner_insert` / `capture_sessions_owner_update` RLS (`init_neap.sql:1105-1114`). A modified client can fabricate tokens, timestamps, `integrity_check_results` and device data. The Laravel path validates token ownership and expiry server-side (audit A3; proposal §6.3).
- There is no RPC layer yet for capture; the SPA `submitCapturedDocument` writes session, upload, document and version as separate client calls (`supabase-app/src/lib/data.js:453-600`).
- Audit rating: High risk (security table §9.2, "forged capture sessions"); roadmap P1 item 5 includes server capture sessions + atomic `submit_document_version`.

**Options:**
- **A — Mandatory server-issued sessions immediately for all new submissions (recommended).** Add `start_capture_session` and `submit_document_version` RPCs (server-generated token/expiry/nonce, one-time use, owner + expiry checks, atomic document/version insert); revoke owner insert/update on `document_capture_sessions`; SPA capture modal starts only after session issuance. Keep a single settings toggle (`capture_evidence_policy = 'server_required' | 'dual_run'`) for rollback only; legacy sessions are flagged `client_asserted` and shown as such to staff, never as new evidence. Pros: closes the High-risk gap at once, simpler invariants. Cons: capture requires connectivity to start (already required to upload) and a careful deploy order (RPCs before SPA switch).
- **B — Dual-run for one release.** SPA uses the RPC when available; if it fails, records a client-asserted session marked with an `evidence_level` flag in the session row; staff queue distinguishes the two. After one release, flip to mandatory. Pros: lower rollout risk. Cons: leaves the forgery gap open for an entire release and invites inconsistent evidence.
- **C — Keep client-asserted sessions.** No change; contradicts the audit finding; not recommended.

**Recommendation — APPROVED by NEAP (2026-12-18):** Option A, shipped with the rollback toggle defaulted to `server_required` and documented in the deployment notes. Deploy order: migration (RPCs + new column + revoked owner write) in a maintenance window or with the toggle set to dual-run for hours, then SPA release, then remove fallback code after verification. This is a technical sequencing detail; NEAP only needs to confirm there is no requirement to support offline capture start, which the current upload flow does not support anyway.

**Decision record:**
- Chosen option (A/B/C): A — server-issued capture sessions mandatory immediately for new submissions (`start_capture_session` + `submit_document_version` RPCs), with one admin rollback toggle (`capture.require_server_session`); legacy/client-asserted sessions flagged and never treated as official evidence for new submissions.
- Notes (e.g. rollout window): deploy order — migration (RPCs + columns + revoked owner writes), then SPA release; fallback code removed after verification.
- Date: 2026-12-18
- Decided by: NEAP (Jumyr M. Moreno)

---

## D12 — Separation of duties

**Status:** ANSWERED (approved as proposed, 2026-12-18)
**Question:** Must the evaluator, endorser and final approver always be different staff, or is this configurable per program?

**Why it matters / evidence:**
- Today there is no separation at all: all staff writes are gated by `is_staff()` (`init_neap.sql:166-180`), applied uniformly to applications, documents, versions and releases (e.g. `init_neap.sql:1046-1058,1268-1272`). Laravel accepts `evaluate`, `forward`, and any status change from any staff user (`StaffController.php:234-339`). Endorsement is a boolean (`forwarded_to_head`), not a distinct actor.
- The proposal folds "Endorsement" into the evaluator's hand-off (`for_approval` queue, `workflow-reengineering-proposal.md` §3.2, §6.2 note), so in practice the separation question is between **evaluator** and **final approver** (and optionally between screener/verifier and approver).
- Small municipal offices often have one or two staff who can cover all roles on busy days; a hard-coded separation can stall processing. Conversely, financial/accounting controls expect at least the approver not to be the sole evaluator when staffing allows.

**Options:**
- **A — Always distinct evaluator, endorser and final approver (hard rule).** RPC rejects approval by the evaluator, and requires a third person for endorsement if that stage is kept. Pros: strongest control. Cons: stalls when only one authorized approver is on duty; needs at least three staff in the workflow.
- **B — Configurable per program/period, default distinct evaluator and approver (recommended).** A policy row per period (`workflow_policies` or period config): `require_distinct_evaluator_approver` default **true**; `require_distinct_screener_evaluator` default false; `require_distinct_endorser` not applicable unless NEAP keeps a separate endorsement step (default false — endorsement is the hand-off). When true, the decision RPC rejects self-approval with a clear message and logs the attempt; the admin console warns if the period has fewer than two accounts holding `evaluate_applications` + `approve_applications`. Pros: enforces the norm, adapts to small-office exceptions by an explicit audited admin change. Cons: one more config surface.
- **C — No separation (status quo).** Single staff can evaluate and approve; not recommended beyond emergency override.

**Recommendation — APPROVED by NEAP (2026-12-18):** Option B. Default `require_distinct_evaluator_approver = true`; admin can set it false for a specific period with a recorded reason (audited). The combined "evaluate & decide" shortcut in the proposal is then allowed only when the policy is false or when the approving account is a different person. Approver and backup approver per D2 should be different people to avoid lockout in the final step.

**Decision record:**
- Chosen option (A/B/C): B — configurable per program/period (`sod.evaluator_not_decider` default true, `sod.decider_not_endorser` etc. per Phase 3 §5.3); endorsement folded into the evaluator's hand-off; admin can disable a flag with a recorded reason (audited).
- If B: default separation on? (yes/no) — other role pairs to separate: yes, evaluator ≠ final approver by default; other pairs default off.
- Notes: admin console warns if a period has fewer than two accounts holding evaluate + decide capabilities.
- Date: 2026-12-18
- Decided by: NEAP (Jumyr M. Moreno)

---

## D13 — Retention period for documents, capture data and audit logs

**Status:** ANSWERED (approved as proposed, 2026-12-18)
**Question:** How long should NEAP keep documents, capture data (session metadata, device info, IP), screening assessments, notifications and audit logs?

**Why it matters / evidence:**
- Documents live in the private `documents` bucket with no client delete policy; "captured files stay for the audit trail; cleanup is done with the service role" (`init_neap.sql:1348-1349`). Every version is preserved in `document_versions` (`init_neap.sql:615-631`) and every decision in `document_verifications` (`init_neap.sql:652-662`). `activity_logs` is append-only for all clients (`init_neap.sql:1547-1548`).
- `document_capture_sessions` stores `device_information`, `integrity_check_results` and `ip_address` (`init_neap.sql:586-601`), and `activity_logs` stores `ip_address` and `user_agent` (`init_neap.sql:709-724`). Documents include government IDs and guardian selfies — sensitive personal information under the Data Privacy Act 2012; audit finding D4 notes there is no retention/erasure schedule, no consent version, and no DSAR workflow.
- `settings` is readable by anonymous users (`settings_public_read … using (true)`, `init_neap.sql:1240-1243`), so retention configuration should live in a dedicated admin-only table, not in `settings`.
- Audit D5 notes some audit properties include remarks/reasons; retention must cover both files and log rows.

**Concrete configurable schema proposal:**

```
retention_policies (
  id, data_category text unique,     -- documents, document_versions, capture_sessions,
                                     -- screening_assessments, activity_logs,
                                     -- notifications, application_records
  retention_months int not null,
  anchor text not null,              -- e.g. 'application_final_decision', 'created_at'
  action text not null check (action in ('purge_files','delete_rows','anonymize_fields','none')),
  fields_to_anonymize text[],        -- e.g. ip_address, user_agent, device_information
  legal_basis_note text,
  active boolean default true,
  updated_by uuid, updated_at timestamptz
)
```

A scheduled purge job (service-role SQL/Edge function) reads this table; it never runs until NEAP signs off. Before any purge: verified backup, dry-run count report, and a documented restore check.

**Recommended defaults (all editable by admin; **needs NEAP confirmation**):**

| Data category | Suggested retention | Anchor | Action on expiry |
|---|---|---|---|
| Document files + `document_versions` (private bucket, incl. guardian ID/selfie) | 5 years | Final application decision | Delete files via service role; keep metadata hashes/verification rows |
| Verification/status history metadata (`document_verifications`, `application_documents`) | 10 years | Final decision | Keep (audit evidence, no image content) |
| Capture sessions (device info, integrity results, IP) | 24 months | Session created | Anonymize `device_information`, `ip_address`; keep status/timestamps |
| Screening assessments (AI advisory results) | 24 months | Assessment date | Delete rows |
| `activity_logs` (incl. IP/user-agent) | 5 years | Created | Delete; anonymize IP after 12 months if NEAP prefers |
| `notifications` | 12 months | Created | Delete rows |
| Application records + evaluations/decisions (structured) | 10 years | Final decision | Keep (or anonymize personal fields per NEAP policy) |

**Options:**
- **A — Minimal retention (1–2 years).** Pros: lowest breach exposure. Cons: may conflict with government audit/COA and scholarship record-keeping expectations; difficult to defend past decisions.
- **B — Moderate, audit-aligned defaults as in the table above (recommended).** 5 years for images/audit, 24 months for technical capture/advisory data, 10 years for decision metadata. Pros: balances DPA minimization with accountability, separates sensitive images from durable decision records. Cons: purge job needed; must pick an owner and schedule.
- **C — Permanent retention of everything.** Pros: no purge work. Cons: maximum breach impact; conflicts with DPA storage-limitation principle; not recommended.

**Recommendation — APPROVED by NEAP (2026-12-18):** Option B with the table above seeded into `retention_policies` (admin-only, audited edits). Until NEAP confirms and a backup/restore drill is documented, no automatic purge runs; the policy table is visible to admins with a "pending confirmation" banner. Coordinate with the DPA work in P2 (consent version, privacy notice, DSAR/export).

**Decision record:**
- Chosen option (A/B/C): B — `retention_policies` configurable table (admin-only, audited) seeded with the recommended defaults; no automatic purge until NEAP signs off with a documented backup/restore drill.
- Final periods per category (documents / versions / capture / screening / audit logs / notifications / application records): documents + versions 5 years (final-decision anchor); verification/history metadata 10 years; capture device/IP 24 months (anonymize); advisory screening 24 months; activity logs 5 years; notifications 12 months; application records 10 years.
- Purge owner and schedule: TBD by NEAP; dry-run count report + verified backup required before first purge.
- Notes: retention table lives outside `settings` (which is publicly readable); coordinate with DPA consent version and DSAR export in P2.
- Date: 2026-12-18
- Decided by: NEAP (Jumyr M. Moreno)

---

## Open items summary for NEAP

- **No blocking decisions remain.** All of D1–D13 were answered by NEAP on 2026-12-18: D1 = waitlist with rank per period; D2–D13 = approved as recommended above.
- **Phase mapping (from `docs/phase3-technical-architecture.md`):**
  - P0: D2 approver capability + D11 server capture sessions groundwork + admin safety invariants.
  - P1: D1 waitlist (enum `waitlisted`, ranked waitlist RPCs, promote/close), D3 document rule/waivers, D6 reopen policy, D9 notifications table + push, D12 separation-of-duties flags.
  - P2: D4 evaluation criteria and thresholds, D5 re-application gate per period, D7 Beneficiaries/Releases then Service/Reports in SPA, D8 Laravel maintenance mode, D13 `retention_policies`.
  - D10 (OCR dormant) is a non-action recorded for future scope.
- **Configuration parameters NEAP still fills in the admin console (not blocking code):** income ceiling and academic-standing thresholds (D4), which physical requirements may be `received` and the waiver toggle (D3), named approver/backup accounts (D2), retention purge owner/schedule (D13), period dates/slots (program periods config).
