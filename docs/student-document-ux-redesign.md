# E-NEAP Student Portal — Document Submission UX & AI Capture Re-engineering

Date: 2026-12-18 · Scope: Supabase SPA student portal (`supabase-app`). Staff verification, storage, schema and the Laravel mirror are preserved.

## 1. Analysis of the current student-side workflow

What already works and must stay: live-camera capture (`CameraCaptureModal`), gallery upload only for LandBank, three-step guardian ID (front → back → selfie), the Edge Function screening verdict, capture sessions with device info + integrity results, SHA-256 hashing, `document_versions` history, staff verification decisions and audit logging.

Problems found in `src/pages/student/Requirements.jsx` and `src/components/CameraCaptureModal.jsx`:

- Every requirement card is tall. It shows a 4-item internal status grid (Camera security, Document authenticity, Capture screening, Staff verification), quality indicator lists and a full `DocumentScreening` panel. Students see technical staff vocabulary on every card.
- The top of the page has a long blue paragraph explaining the whole policy before the student can act.
- The progress card only reports "verified / submitted". It does not separate verified, awaiting review, action required and not yet submitted.
- Status labels mix internal and student wording ("Secure capture", "Review required", "Possible manipulation", "Pending verification", "Step 3 pending").
- The next action is not visually prioritised: action buttons sit at the bottom of a tall card after technical panels.
- Correction remarks are shown as small text under status grids; there is no dedicated "what to fix" block and no clear resubmit path.
- The camera modal intro shows six long instruction bullets. The live view has a dashed rectangle only, no real-time quality guidance, no tap-to-focus feedback and no auto boundary suggestion. Corner adjustment starts from a fixed inset every time.
- On the preview step a capture failing basic quality checks (too dark / harsh glare / severe blur) can still be submitted with only a warning. Screening copy ("Screening both sides for screens, edits, AI-generated images…") reads technical.
- In-person requirements have no explicit "Pending physical submission / Received by NEAP" wording.

## 2. Proposed student journey

1. **See what is needed** — My Requirements opens with a progress header (required, submitted, verified, action required, not yet submitted) and a 3-item "how this works" strip: live camera, gallery upload (LandBank only), in person at the NEAP Office.
2. **Pick the next requirement** — requirements are grouped into "Online requirements" (6 cards; the guardian ID holds steps 1–3) and "In person at the NEAP Office" (3 rows). Each row states the method, one-line description, student-facing status and one clear next action.
3. **Capture with guidance** — camera modal: short intro → live camera with framing guide, live lighting/steadiness hints, tap-to-focus → corner check (auto-detected boundary, editable) → preview (quality check + photo check) → submit.
4. **Inspect and confirm** — preview shows the final image, plain-language readiness message, and blocks submit only for a failed basic quality check or a screening rejection that already blocks (screen photo / screenshot / AI / edited / duplicate). Everything else is submittable and goes to staff review.
5. **Track and correct** — status moves Submitted for review → Under review → Verified. If staff request a correction, the card shows the staff remark, what to change and a resubmit button. Resubmitting creates a new version and returns the document to the staff queue; earlier versions stay on record. No new application is required.

## 3. Recommended UI layout

- **Progress header card**: reference number line + "X of N verified" + thin bar + four small tiles (Submitted, Verified, Action required, Not yet submitted). Total N counts the same checklist used by Tracking/Dashboard (online keys incl. guardian selfie step + 3 in-person items).
- **Open requests banner**: kept compact when the NEAP Office has requested a specific document.
- **Online requirements**: compact card per requirement
  - status circle (check / alert / number), title, one-line description, status chip
  - method + submitted date/version line
  - short how-to (2 lines max) only when not submitted
  - correction box (staff remark + what to do) only when action is required
  - actions: primary next action, Preview, subtle Replace before verification, Details toggle
  - Details expands to full instructions, version history note and lock note — never internal screening data
  - guardian ID card contains two rows: "Steps 1–2 · ID front & back" and "Step 3 · Selfie holding the ID", each with its own status/actions; finishing the ID auto-continues to the selfie
- **In person at the NEAP Office**: 3 compact rows with "Pending physical submission", "Received by NEAP", "Verified", "Action required" or "Rejected", plus date and any staff remark; one short location/hours line.
- **Preview modal**: unchanged viewer, actions reworded ("Replace before NEAP Staff verifies" / locked note).

## 4. Camera capture improvements

- **Intro**: 3–4 short steps instead of six long bullets; full ID list tucked into a collapsible "Accepted IDs and photo tips".
- **Live camera**:
  - framing guide with viewfinder corners + dashed document outline
  - live guidance pill refreshed ~every 0.7 s from sampled frames: "Improve lighting…", "Avoid glare…", "Too bright…", "Hold your phone steady and tap to focus.", otherwise "Fit the whole document inside the frame — all four corners visible."
  - tap-to-focus reticle; continuous focus requested when the device track supports it
  - large thumb-friendly shutter button; front/back side badge for the guardian ID
- **Corner check**: automatic document boundary suggestion (bright document vs. surface heuristic), falls back to the default inset when unsure; larger drag handles; warning when the detected document touches the frame edge (may be cut off).
- **Quality checks (`analyseCanvas`)**: brightness, contrast, sharpness and glare (near-white clipped pixel ratio). Severe darkness/overexposure/blur marks the capture `failed`; failed captures cannot be submitted — the primary action becomes Retake.
- **Preview**: student-friendly screening messages; no model names; plain reasons + "Retake with the camera" for rejected captures; quality-failed captures blocked before submit.

## 5. AI validation improvements

- Existing pipeline preserved: `document-vision` Edge Function (Gemini) returns document detection, type/ID checks, screen/screenshot/edited/AI indicators, print-paper allowance, duplicate hash check, advisory verdict stored in the capture session + audit log.
- Student-facing presentation is now a single plain status line with actionable reasons. Staff-only fields (`camera_security_status`, `authenticity_assessment`, screening chip, quality metrics) are no longer rendered on the student page; the page also stops fetching assessments/capture sessions.
- No automatic approval/rejection by AI: the only submit block is the existing policy rejection (screen/screenshot/AI/edited/not-a-document/duplicate) plus the local basic-quality failure; `review_required` and `unavailable` stay submittable and route to staff review.
- No confidence percentages or model names are shown to students. Different policies per method: live camera = full screening; gallery (LandBank) = no capture session/screening, hashed and versioned; in person = no student upload.
- Live camera is described as a guided secure capture; copy never claims it guarantees authenticity — every document still says NEAP Staff verify the final decision.

## 6. Student-facing ↔ internal status mapping

| Student sees | Internal source | Tone |
| --- | --- | --- |
| Not submitted | no `application_documents` row | slate |
| Processing | transient upload/screening state only | blue |
| Step 3 pending | guardian ID saved, step-3 selfie not yet submitted | amber |
| Submitted for review | `document_status = submitted` | sky |
| Under review | `document_status = under_verification` | indigo |
| Verified | `document_status = verified` (locked) | emerald |
| Action required | `document_status = for_correction` | orange |
| Rejected | `document_status = rejected` | red |
| Pending physical submission / Received by NEAP | in-person doc missing / row recorded | slate / sky |

Hidden from students (staff-side only): camera security status, authenticity assessment, capture screening chip, quality indicator arrays, duplicate status, vision summary, confidence/model fields.

## 7. Database and backend changes

None required for this pass. The schema, triggers (`protect_document_fields`, `protect_document_version_fields`), RLS, storage paths, version table, capture sessions and audit logs are unchanged; `submitCapturedDocument` / `submitGalleryUpload` are untouched and continue to write the same records.

Recommended follow-ups (not implemented here):

- Server-side timestamp trigger on `document_capture_sessions.capture_submitted_at` / `application_documents.submitted_at` so client clocks cannot backdate submissions.
- Server-generated capture session token (issue session when camera opens, verify on submit).
- Run pending service-role grants so the duplicate-hash lookup in the Edge Function works.
- Persist local quality metrics into `image_quality_status` / `document_security_assessments` for staff dashboards; OCR results into `document_ocr_results`.

Pending manual migrations by the project owner remain: `20261215120000_messaging.sql`, `20261216000000_message_deletions.sql`, `20261218120000_document_version_staff.sql`, service-role grants, avatar migration.

## 8. Files touched

- `supabase-app/src/pages/student/Requirements.jsx` — guided requirements dashboard, student status mapping, correction/resubmit flow.
- `supabase-app/src/components/CameraCaptureModal.jsx` — concise intro, live guidance + tap-to-focus, auto boundary suggestion, glare detection + failed-quality gate, simplified screening copy.
