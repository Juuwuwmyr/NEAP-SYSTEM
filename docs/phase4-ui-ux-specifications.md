# E-NEAP — Phase 4 UI/UX Improvement Specifications

**Date:** 2026-12-18
**Scope:** `supabase-app/` (React 18 + Vite + Tailwind SPA — the production product). Laravel mirror parity is out of scope for this document (see `[D7 pending]`).
**Inputs:** `docs/system-audit-phase1.md` (findings + §10–§13), `docs/workflow-reengineering-proposal.md` (§4–§6, §8), `docs/student-document-ux-redesign.md`, and the live SPA source.
**Mode:** Specification only. No source code, migration or database change is made or implied by this file.
**Answers already in force:** Decision 1 — **waitlist WITH ranking**. The student dashboard/tracking show a waitlisted state (explanation + rank only if configured) and staff/admin surfaces carry **Promote** / **Close** actions. All other decisions `D2–D13` remain open and are rendered as parameterised, labelled controls (`[D2 pending]` etc.) — no policy is invented here.

### Conventions used in this document

| Tag | Meaning |
|---|---|
| `[Dn pending]` | UI is specified but the label/visibility/value depends on open decision `Dn` (register in §7). Ship behind config, label the config field "Pending NEAP decision". |
| `CAP` | Control is capability-gated (see audit §4.2 capability names). Hidden when the page itself is inaccessible; **disabled with a one-sentence reason** when only the action is gated. |
| `NEW` | Page, route or component that does not exist in the SPA yet. |
| `KEEP` / `REFINE` | Existing element kept as-is / kept with the listed adjustments. |
| "Status chip" | One of the two canonical chip registries in §1.6. Never hand-rolled per page. |

**Decision register mapping (used for every `[Dn pending]` label).** `D1–D7` are the seven decisions in `workflow-reengineering-proposal.md`; `D8–D13` are the six open decisions in `system-audit-phase1.md` §Open decisions. `D1` is answered. This mapping is derived from the two documents; confirm it when the decisions are formally numbered.

| ID | Decision | UI touchpoints in this spec |
|---|---|---|
| D1 | Waitlist (answered: **with ranking**) | Student dashboard/tracking `waitlisted`, staff waitlist tab, rank display toggle |
| D2 | Authorized approver / capability model | Endorsement card + stage, decision capability labels, staff permission matrix |
| D3 | Document rule (all verified before evaluation? waivers?) | "Pass to evaluation" disabled reason list, eligibility screening block |
| D4 | Official evaluation criteria | Evaluation form fields, criteria config, student visibility of criteria |
| D5 | Rejected applicant re-application timing | "Apply Again" CTA on Rejected state, re-application gate copy |
| D6 | Re-verification of verified documents | "Reopen document" action + reason form |
| D7 | SPA/Laravel parity scope | Nav visibility of Beneficiaries/Releases/Service/Reports |
| D8 | Laravel database role | none (backend) |
| D9 | Notification channels (in-app + push vs email) | Announcement composer channel row, notification preferences |
| D10 | OCR data extraction | Advisory panel "Data match" row (hidden while dormant) |
| D11 | Capture evidence policy | Capture modal evidence notice only |
| D12 | Separation of duties | Evaluator/approver conflict warnings, permission matrix toggle |
| D13 | Retention period | Profile "Privacy & consent" block, audit export note |

---

## 1. Design system guardrails

The SPA already has an institutional governmental language. This spec **refines** it: no decorative redesign, no new colour families, no illustration work. The guardrails below are binding for every new screen in §2–§4.

### 1.1 Typography

| Role | Classes (existing usage) |
|---|---|
| Page title (desktop shell heading) | `text-xl sm:text-2xl font-extrabold tracking-tight text-[#0E254B]` (rendered by `PanelLayout` from `title`/`subtitle`) |
| Section title (`SectionCard`) | `text-sm font-extrabold text-[#0E254B]` |
| Card title (`RecordCard`) | `text-[16px] font-extrabold leading-snug text-slate-900` |
| Body | `text-sm leading-relaxed text-slate-600` / `text-[13px] text-slate-500` |
| Meta / overline | `text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400` |
| Numerals in stats | `font-extrabold tabular-nums` |
| Codes (reference no.) | `font-mono tracking-tight` inside the `RecordCard` code chip |

Rules: one `<h1>` per page (the shell heading; pages using `hideHeading` supply their own). No new font families. Muted text below 12px must not be the only carrier of meaningful information (see §5.2 contrast row).

### 1.2 Spacing and page frame

- Page container, owned by `PanelLayout`: `px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8` with a mobile `.panel-page` bottom padding of `calc(112px + env(safe-area-inset-bottom, 0px))` so content clears the bottom nav.
- Vertical rhythm between blocks: `space-y-4 sm:space-y-5`; grid gaps `gap-4 sm:gap-5`.
- Cards: `rounded-2xl border border-slate-200/80 bg-white shadow-sm` (`SectionCard`, `StatCard`, `RecordCard`).
- Form grids: `grid grid-cols-1 gap-4 sm:grid-cols-2`; long text spans `sm:col-span-2`.
- Staff institutional pages (`pages/staff/Dashboard.jsx`) keep their own frame (`bg-[#F3F5F8]`, max width `1400px`, `rounded-xl` cards, `#DDE3EC` hairlines). New staff pages follow that frame; student/admin pages follow the shell frame.
- Do not introduce oversized hero cards. The student dashboard hero (`page-hero`) and staff "Program summary" band are the **only** dark bands per page.

### 1.3 Colour palette (existing values only)

| Token | Value / classes | Use |
|---|---|---|
| Primary navy | `#0E254B` | headings, primary button, active nav underline context |
| Navy hover | `#143D73` | primary button hover |
| Header navy | `#10294F` | panel header bar, staff institutional headings |
| Institutional gold | `#D5A52C` | header rule, active underline on navy (student/staff), gold CTA on navy band |
| Admin accent | `#C92A2A` | admin panel active underline + `Avatar` accent; danger actions use Tailwind `red-600` |
| Page background | `#F4F6F9` (staff pages `#F3F5F8`) | app canvas |
| Neutrals | Tailwind `slate-*` | borders, body, meta |
| Semantic | `emerald` (done/approved/verified), `amber` (in review/pending), `orange` (correction), `red` (rejected/danger), `blue` (submitted/info), `slate` (neutral/draft) | chips, banners, `StatCard` tones (`navy, blue, amber, green, emerald, red, orange, violet, slate`) |
| Code chip | `bg-indigo-50 text-indigo-600 ring-indigo-100` (`RecordCard`) | reference numbers only |

Rules: no new gradients in new work (where an existing block uses `bg-gradient-to-b from-[#0E254B] to-[#12305C]` or `ProgressBar`'s navy→`#2C6BA8`, leave it; new progress bars use a solid `bg-[#0E254B]` fill on `bg-slate-100`). At most **one** accent tone per screen besides navy. Gold is reserved for emphasis on navy surfaces and the staff primary CTA.

### 1.4 Buttons

| Type | Component | Spec |
|---|---|---|
| Primary | `PrimaryButton` (`Form.jsx`) | `rounded-xl bg-[#0E254B] px-4 py-2.5 text-sm font-bold text-white`, `hover:bg-[#143D73]`, `busy` shows `Spinner` + keeps width, disabled `opacity-60` |
| Secondary | `SecondaryButton` | white + `border-slate-300`, `font-semibold text-slate-600` |
| Danger | `PrimaryButton` + `bg-red-600 hover:bg-red-700` (as in `ConfirmDialog`) | destructive confirmations only inside a modal |
| Gold on navy | `h-11 sm:h-9 rounded-md bg-[#D5A52C] text-[#10294F] font-bold` (staff hero) | one per navy band |
| Icon button | `rounded-full p-2` / `rounded-lg p-2` | minimum 44×44 hit area on touch (`p-2.5` or `min-h-11 min-w-11`) |
| Link action | `text-xs font-bold text-[#0E254B] hover:underline` with `→` | inline "View checklist →" style |

Rules: one primary action per view/region; button text is a verb ("Save evaluation", "Assign to me", "Record decision"). No icon-only buttons without `aria-label`. Every busy state shows `Spinner` and a present-participle label ("Saving…", "Signing out…").

### 1.5 Form fields

`Field` (`Form.jsx`) wraps `TextInput`, `Select`, `Textarea`: `rounded-xl border-slate-300 px-3.5 py-2.5 text-sm`, focus `border-[#0E254B] ring-[#0E254B]/20`, error text `text-[11px] font-semibold text-red-600` under the control, hint on the label row, required asterisk.

Rules: labels are always visible (no placeholder-as-label). Native `<select>` for enumerations up to ~12 items; radio cards for decisions with 2–4 mutually exclusive consequences; toggle switch (`role="switch"` + `aria-checked`) for booleans, as in `admin/Settings.jsx`. Date inputs use `type="date"` / `datetime-local`. Required-field hints appear before submit, not only after. Disabled controls carry `disabled` **and** an adjacent one-sentence reason (§5.4).

### 1.6 Status chip registries

Both registries live in one module (proposed `src/lib/status.js`); existing maps in `src/lib/format.js` (`APPLICATION_STATUS`, `DOCUMENT_STATUS`, `ELIGIBILITY_STATUS`) delegate to it. Chips render through `StatusChip` (`ui.jsx`) or `RecordCard`'s status prop with identical tokens.

**Application / scholar state (10 states + baseline).**

| State (stored) | Chip label | Token (`cls`) |
|---|---|---|
| `draft` | Draft | `bg-slate-100 text-slate-600 ring-slate-200` |
| `submitted` | Submitted | `bg-blue-50 text-blue-700 ring-blue-200` |
| `under_screening` | Under Screening | `bg-sky-50 text-sky-700 ring-sky-200` |
| `for_correction` (legacy `incomplete`) | For Correction | `bg-orange-50 text-orange-700 ring-orange-200` |
| `under_evaluation` (legacy `under_review`) | Under Evaluation | `bg-amber-50 text-amber-700 ring-amber-200` |
| `for_approval` (incl. legacy `forwarded_to_head`) | For Endorsement | `bg-indigo-50 text-indigo-700 ring-indigo-200` |
| `approved` | Approved | `bg-emerald-50 text-emerald-700 ring-emerald-200` |
| `rejected` | Not Approved | `bg-red-50 text-red-700 ring-red-200` |
| `waitlisted` | Waitlisted | `bg-violet-50 text-violet-700 ring-violet-200` |
| Active Beneficiary (derived: approved + beneficiary/release record) | Active Beneficiary | `bg-emerald-50 text-emerald-800 ring-emerald-300` |

**Document state (6).** `not_uploaded` is derived (no row) — label "Not uploaded", `bg-slate-100 text-slate-600 ring-slate-200`. Stored values map to the existing enum: `submitted` → "Submitted" (`bg-sky-50 text-sky-700 ring-sky-200`; replaces the old "Pending verification" wording), `under_verification` → "Under verification" (`bg-amber-50 text-amber-700 ring-amber-200`), `verified` → "Verified" (`bg-emerald-50 text-emerald-700 ring-emerald-200`), `for_correction` → "For correction" (`bg-orange-50 text-orange-700 ring-orange-200`), `rejected` → "Rejected" (`bg-red-50 text-red-700 ring-red-200`).

**Advisory chips** are visually different from both registries: outlined, no dot, label prefixed "Advisory ·" (e.g. `border border-slate-300 bg-white text-slate-600`). Advisory indicators never reuse an official status token.

### 1.7 Icons

Use `Icon` + `ICONS` from `src/components/icons.jsx` only (dashboard, edit, folder, list, user, users, gift, heart, bell, doc, cog, megaphone, clipboard, camera, download, upload, shareBox, logout, check, x, chevronDown, chevronRight, more, search, filter, alert, info, shield, print, plus, eye, lock, refresh, money, calendar, chart, tag, arrowLeft, mail, chat, send, phone, monitor, location, archive, trash, restore, minus, expand, collapse, rotateLeft, rotateRight). Missing glyphs (e.g. a help/question icon) are added to `ICONS` as new 24×24 outline paths at `strokeWidth 1.6–2`; no icon fonts, no emoji. Sizes: `h-[18px] w-[18px]` nav, `h-4 w-4` inline/meta, `h-5 w-5` header actions, `h-6 w-6` empty states.

### 1.8 Layout and overlay patterns (existing shared components, verified names)

| Component | File | Pattern |
|---|---|---|
| `PanelLayout` | `src/layouts/PanelLayout.jsx` | Fixed header (`z-40`), internal scroll `#panel-scroll`, floating bottom bar, bell/account menus, `SlideOver` panels (notifications, profile, settings, sessions), `Messaging` launcher |
| `StudentLayout` / `StaffLayout` / `AdminLayout` | `src/layouts/*` | Publish `title`/`subtitle`/`hideHeading` into the shell; `StaffLayout` nav = Dashboard, Applications, Document Verification (+ dead `ADMIN_LINK` to remove) |
| `Modal` + `ConfirmDialog` | `src/components/Modal.jsx` | Bottom sheet on mobile (`rounded-t-3xl`, `max-h-[92dvh]`), centred dialog `sm:`; Escape + backdrop close |
| `SlideOver` | `src/components/SlideOver.jsx` | Right drawer `max-w-md`, header + scroll body + optional footer |
| `StatCard` | `src/components/StatCard.jsx` | Label/icon/value/hint/thin bar; optional `to` link |
| `RecordCard` | `src/components/RecordCard.jsx` | Mobile/list record: code chip, status, title, subtitle, meta rows, actions |
| `SectionCard`, `StatusChip`, `EmptyState`, `ProgressBar` | `src/components/ui.jsx` | Detail sections, chips, empty state, thin bar |
| `Field`, `TextInput`, `Select`, `Textarea`, `Spinner`, `PrimaryButton`, `SecondaryButton`, `FormError`, `SuccessNote` | `src/components/Form.jsx` | Forms and feedback |
| `PageSkeleton` | `src/components/PageSkeleton.jsx` | Route-derived skeleton (`dashboard` / `list` / `detail` / `form`), 150 ms delay, `role="status"` |
| `DocumentScreening` | `src/components/DocumentScreening.jsx` | "Automated Document Assistance" advisory panel |
| `DocumentPreviewModal` (`DocumentViewer`) | `src/components/DocumentPreviewModal.jsx` | Signed-URL image viewer modal |
| `CameraCaptureModal` | `src/components/CameraCaptureModal.jsx` | Capture flow incl. 3-step guardian ID and LandBank gallery path |
| `Messaging` | `src/components/Messaging.jsx` | Portal launcher in `#panel-messages-slot`, floating panel, realtime |
| `Sessions` (`SessionsContent`), `PushNotifications` (`PushNotificationsCard`), `InstallApp`, `IosInstallHint`, `Avatar`, `AvatarUploader` | `src/components/*` | Header/panel utilities |

**Note (verified):** there is **no** shared `FilterPanel` component. Filter panels are inline per page using a local `filtersOpen` boolean plus an "active filter count" badge (`staff/Applications.jsx`, `staff/Documents.jsx`, `admin/Announcements.jsx`, `admin/ActivityLogs.jsx`). §3.2 specifies extracting this into a single `QueueToolbar` + `FilterPanel` (NEW) component; until then new pages copy the existing pattern exactly.

### 1.9 Loading, empty, error, success

| State | Requirement |
|---|---|
| Loading (page) | `PageSkeleton` variant chosen by route; never a bare spinner full-page |
| Loading (section/queue rows) | 5 skeleton rows inside the list panel (mirror `ListSkeleton`) |
| Loading (button) | `Spinner` + present-participle label; button keeps width |
| Empty | `EmptyState` with a next step: title, one-line message, one action where an action exists ("No documents match — Clear filters") |
| Error | `FormError` at the top of the affected panel with a **Retry** button; page-level load failure keeps the shell and retries in place |
| Success | `SuccessNote` inline, auto-clears after navigation, never a blocking alert |
| Offline / failed fetch | Section degrades silently only for the notification bell (existing behaviour); all work queues and forms show the error banner |

### 1.10 Accessibility guardrails (applies to all new UI)

- Touch targets ≥ 44×44 px (`min-h-11`), ≥ 8 px spacing between adjacent targets.
- Text contrast ≥ 4.5:1: `text-slate-500` is the **lightest** allowed for informative text on white; `text-slate-400` is restricted to decorative overlines and non-essential meta.
- Visible focus: `focus-visible:ring-2 focus-visible:ring-[#0E254B]/40` (or `ring-white/40` on navy); never remove outlines without a replacement ring.
- Every overlay (`Modal`, `ConfirmDialog`, `SlideOver`, More sheet) traps focus, closes on Escape, returns focus to its trigger, and locks body scroll.
- Motion: `prefers-reduced-motion: reduce` disables `sheet-up`, `drawer-in`, `fade-in`, `page-enter` (already in `index.css`) **and** all new drag/spring animation; new animation durations stay in 180–280 ms with `cubic-bezier(0.22, 1, 0.36, 1)`.
- Status is always text + colour, never colour alone. Progress bars carry `aria-hidden` and a numeric label nearby; real progress is announced in text.
- Page-level skip link to `#panel-scroll` (NEW, first focusable element in the shell).
- Forms: `Field` label bound by `htmlFor`; errors linked with `aria-describedby`; error summary (`FormError`, `role="alert"`) placed above the submitting button group.

---

## 2. Student portal specifications

Existing routes (verified in `src/App.jsx`): `/dashboard`, `/apply`, `/student/requirements`, `/student/tracking`, `/student/profile`, `/student/benefits`, `/student/obligations`, `/student/notifications`, `/student/affidavit`, `/student/settings`, `/student/application/print`. New: `/student/help` (Help and Support).

**Copy rules for the whole portal:** student labels never use internal vocabulary ("screening", "advisory", "verification status", "secure capture", "possible manipulation") in *official* status positions; preliminary checks are always prefixed "Preliminary check — not an official decision". Remove every renewal reference: `isRenewal` / `application_type === 'renewal'` branches, `RENEWAL_DOCUMENTS` labels, the transcript description "required for renewals", the approved CTA line "No renewal form — …", and "before benefits are renewed" on Obligations.

### 2.1 Mobile bottom navigation and the More bottom sheet

**Bottom bar (KEEP, `MobileBottomNav.jsx`):** floating pill, `md:hidden`, `pb-[calc(env(safe-area-inset-bottom)+10px)]`, active pill `bg-slate-200/90`, `min-h-[46px]` rows, `aria-current="page"`. Five items only, in this order:

| Slot | Visible label | Route | Icon | Notes |
|---|---|---|---|---|
| 1 | Dashboard | `/dashboard` | `ICONS.dashboard` | |
| 2 | Application | `/apply` | `ICONS.edit` | Label changes from the current short label "Apply" to **Application**; during a correction window the label stays and a dot indicator is shown |
| 3 | Requirements | `/student/requirements` | `ICONS.folder` | Label changes from "My Docs" to **Requirements**; a small amber dot shows when any document is `for_correction`/`rejected` or a document request is open (dot is `aria-hidden`; the accessible name appends "action needed") |
| 4 | Tracking | `/student/tracking` | `ICONS.list` | |
| 5 | More | button (opens sheet) | `ICONS.more` | Active pill while the sheet is open (`already implemented`) or when the current route is a More item |

Label overflow: at `text-[clamp(8.5px,2.7vw,9.5px)]` with `tracking-tight` the five labels fit a 320 px viewport; never wrap or truncate to an ellipsis — if a label still overflows, fall back to `shortLabel` and keep the full name in `aria-label`.

**More sheet (REFINE to a designed, fixed list).** Today the sheet is derived from non-primary `NAV` entries and holds only Benefits, Obligations, Affidavit; Notifications/Profile are header-only and there is no Help or Sign Out. The sheet becomes an explicit configuration:

| Order | Item | Icon | Target | Row behaviour |
|---|---|---|---|---|
| 1 | Scholarship Benefits | `gift` | `/student/benefits` | navigate |
| 2 | Service Obligations | `heart` | `/student/obligations` | navigate |
| 3 | Digital Affidavit | `doc` | `/student/affidavit` | navigate |
| 4 | Notifications | `bell` | `/student/notifications` | shows unread count chip (right side, `bg-[#C92A2A] text-white`, "9+" cap); row label appends "· N unread" for screen readers |
| 5 | My Profile | `user` | `/student/profile` | navigate |
| 6 | Help and Support `NEW` | `info` | `/student/help` | navigate |
| — | divider `border-t border-slate-100` | | | |
| 7 | Sign Out | `logout` | — | danger row `text-red-600`, shows `Spinner` + "Signing out…" while busy, disabled while signing out; full-width button (not a link) |
| (hidden) | Install app | — | — | keep `InstallAppMenuItem` above Sign Out when the app is installable |

*Sheet structure and interaction spec:*

| Aspect | Specification |
|---|---|
| Markup | `role="dialog" aria-modal="true" aria-labelledby="more-sheet-title"`; backdrop `aria-hidden`, `bg-slate-900/45 backdrop-blur-sm`; panel `rounded-t-[28px] max-h-[86dvh] bg-white`; handle `mx-auto h-1.5 w-10 rounded-full bg-slate-200`; title bar "All features" (uppercase overline) + close button (`aria-label="Close menu"`, 44 px target); scroll body `min-h-0 flex-1 overflow-y-auto overscroll-contain` with `paddingBottom: calc(1rem + env(safe-area-inset-bottom))` |
| Rows | `min-h-12` (48 px), `rounded-xl px-2.5`, icon tile `h-9 w-9 rounded-xl`, label `text-[13px] font-semibold`, chevron `ICONS.chevronRight`; active row `bg-slate-100` + bold + `aria-current="page"`; pressed state `active:bg-slate-50` |
| Open | Enter: `sheet-up` 260 ms (transform `translateY(100%) → 0`) with backdrop `fade-in` 180 ms; on open, focus moves to the dialog container (`tabIndex={-1}`) so the first Tab lands on the close button; body scroll locked; underlying panel scroll position preserved |
| Close | Five paths: (1) backdrop tap; (2) close button; (3) Escape; (4) swipe down (below); (5) route change (link tap or external navigation) — all animate out in 200 ms then unmount; focus returns to the More button |
| Swipe-to-dismiss (NEW, closes audit E1) | Pointer Events (`pointerdown/move/up` with `setPointerCapture`). Drag begins on the handle/header region always, and on the list region only when `scrollTop === 0` and the gesture is downward. `touch-action: none` is applied only while a drag is active on the header, and on the list only after downward intent is detected (so normal scrolling is never blocked). Panel translates with the finger clamped to `translateY ≥ 0` (`transform` only, no layout); backdrop opacity tracks `1 − progress`. Dismiss when drag distance > 25% of sheet height **or** release velocity > 0.5 px/ms; otherwise animate back to 0 in 200 ms. A drag never triggers a row tap (`click` suppressed if movement > 8 px) |
| Focus trap | Tab/Shift+Tab cycle within the sheet (handle, close button, rows, Sign Out); `focusin` outside the panel is pulled back; trap removed on close |
| Safe area | Bottom padding includes `env(safe-area-inset-bottom)`; sheet never overlaps the home indicator; the bottom bar stays visible beneath the backdrop (backdrop sits above it at `z-50`) |
| Reduced motion | Open/close become instant; drag still tracks the finger but release snaps without animation |
| Active states summary | Closed / Opening / Open / Dragging / Snapping-back / Closing (`inert` on the sheet during closing) — the More button keeps the active pill while open or while on a More route; a sheet row is active only for its own route |
| Hidden at `md+` | Sheet and bottom bar are `md:hidden`; the same destinations exist in the desktop nav (§2.2) |

### 2.2 Desktop navigation (student, and shared by staff/admin)

- `header` `z-40`, `nav aria-label="Main navigation"` visible from `md`; links are `rounded-lg px-3 py-2 text-[13px] font-semibold whitespace-nowrap` with `aria-current="page"` and the gold (student/staff) or red (admin) underline on the active item (existing `linkClass`).
- **Hard rule:** the `<nav>` and its parent flex row must **never** carry `overflow-x-auto`, `overflow-hidden` or `overflow-y-*`. The More dropdown is `absolute top-full` inside the nav; any overflow clipping hides it. Use `min-w-0 flex-1` on the nav and `whitespace-nowrap` on links; if items do not fit at a given width, move the lowest-priority item into the More dropdown by breakpoint rather than allowing horizontal scroll.
- Student desktop items: Dashboard · Application · Requirements · Tracking · More (Benefits, Obligations, Affidavit, Help and Support). Notifications, Profile, Settings, Sessions stay in the header (bell + account menu) at every width and are never duplicated in the desktop More.
- More dropdown (`role="menu"`, `fade-in`, `w-64 rounded-2xl border-slate-200/80`): trigger has `aria-haspopup="menu" aria-expanded`; opens on click/Enter/Space/ArrowDown with focus on the first item; ArrowUp/ArrowDown move, Home/End jump, Escape closes and returns focus to the trigger, outside click closes via the `fixed inset-0 z-30` backdrop; items `role="menuitem"` with active `bg-[#0E254B]/[0.06] text-[#0E254B]`.
- Windows inline mode (`data-os="windows"` + `min-width: 1024px`, existing in `PanelLayout`): keep all items inline with **no** More dropdown and still no overflow container.

### 2.3 Student dashboard — state matrix

The dashboard keeps the existing structure: navy hero (welcome, status badge, reference + copy, grant allocation, period, deadline when relevant), overlapping **real-data** progress card (stages derived from saved records — never hardcoded percentages), then period / requirements / action blocks. The matrix below defines the copy, the single primary CTA and which blocks appear for each of the ten required states. Progress and counts always come from records (stages from `applicant_profile`/`education`/`family`/documents/declaration, as `doneByStep` already does); waitlisted rank is shown only when a rank value exists.

| # | State | Hero badge + headline | Primary CTA (secondary) | Info blocks, in order | Never shown |
|---|---|---|---|---|---|
| 1 | **Draft** (`draft`, app exists) | "Draft / In Progress" · "In progress · Next: {step label}" | **Continue Your Application** → `/apply?step={n}` | Real stage progress (n of 6, next stage hint); requirements summary (draft uploads marked "Private — not yet submitted to NEAP"); deadline chip if the period is open | Track Application; benefits/release blocks; any "approved" language |
| 2 | **Incomplete** (legacy `incomplete`) | "Returned as Incomplete" · "Action needed — complete the requested items" | **Complete Your Application** → `/apply?step={n}` (+ "Review corrections") | "What to correct" list: one row per flagged document/request with the staff remark verbatim and what to do; what is preserved (submitted data, verified documents); deadline for corrections if configured | New-application CTA; tracking-only CTA |
| 3 | **Submitted** (`submitted`) | "Submitted" · "Submitted — awaiting screening" | **Track Application** → `/student/tracking` (+ "View Requirements") | Reference + copy; period line; document readiness "n of m verified" from records; "What happens next" (3 short lines: NEAP checks your documents → evaluation → final decision) | Edit/submit actions; deadline countdown for this application |
| 4 | **Under Evaluation** (`under_evaluation`; `under_screening` uses headline "Under screening — NEAP is checking your documents") | "Under Evaluation" · "Under evaluation by NEAP staff" | **Track Application** | Timeline snapshot (current stage + date); verified documents count; evaluation criteria note only if configured for display `[D4 pending]` | Upload actions (unless a document is in `for_correction`); deadline countdown |
| 5 | **For Correction** (`for_correction`) | "Action Needed" · "Action needed — {n} item(s) to correct" | **Review Required Corrections** → `/student/requirements` (+ "Resubmit Application" once items are fixed) | Correction list: document label, staff remark verbatim, one-line instruction, per-item status chip; application-level remarks; correction deadline if configured; "verified documents stay valid" note | Generic track-only CTA; new-application CTA; benefits blocks |
| 6 | **For Endorsement** (`for_approval`, incl. legacy forward flag) | "For Endorsement" · "Evaluation complete — awaiting final decision" | **Track Application** | Timeline showing evaluation complete; readiness snapshot; office contact line | Internal evaluation findings/recommendation (hidden unless NEAP enables publication); document upload |
| 7 | **Approved** (`approved`, no beneficiary record yet) | "Approved" · "Application approved — scholar" | **View Scholarship Benefits** (secondary "Submit New Application" only when re-application is open) | Grant entitlement per period from grant config (or "To be announced"); next steps (beneficiary registration, release schedule); service obligation reminder link | Correction UI; draft progress |
| 8 | **Rejected** (`rejected`) | "Not Approved" · "Application not approved" | **View Decision Details** → `/student/tracking` (secondary "Apply Again" **only** when allowed `[D5 pending]`, otherwise the CTA is omitted and a note explains when a new application may be filed) | Decision reason (mandatory remark, verbatim); date of decision; help link ("Need help? Contact the NEAP Office") | Edit/resubmit of the rejected application; benefits blocks; waitlist rank |
| 9 | **Active Beneficiary** (`approved` + beneficiary/release or obligation records) | "Active Beneficiary" · headline "Active NEAP scholar" | **View Scholarship Benefits** (secondary "View Service Obligations") | Release summary from records (scheduled / released / claimed totals); service obligation progress (completed of assigned); re-application gate card (open → "Submit New Application"; closed → locked button "Applications Closed" with explanation); grant allocation stays in the hero | New-applicant onboarding copy; draft progress; deadline countdown unless re-application is open |
| 10 | **Waitlisted** (`waitlisted`) | "Waitlisted" · "Waitlisted — qualified, awaiting an available slot" | **Track Application** | Explanation (you met the evaluation; a slot is not yet available; NEAP will contact you if one opens; keep your contact details current); **rank row only when configured**: "Waitlist rank: {rank} of {total}" (or "Position: {rank}" when total is not configured) `[D1 answered]`; decision note if present; "What you can do now" (update profile, watch notifications) | Resubmit/upload actions; benefits blocks; any statement that implies rejection |

*Baseline (no application at all):* existing hero "No Application" state, primary CTA **Apply for NEAP Scholarship**, period message (± deadline countdown), and either "Application periods are closed" (locked) or the open-period message. Suppress the progress card (no fake 0% bar).

*Dashboard blocks retained:* period card (`academic_year`, `semester`, deadline status), reopened "Applications Closed" locked state for approved scholars, reference copy button, quick links to Requirements/Tracking. Remove duplicated figures between hero and cards (mobile repeats the allocations once; never twice).

### 2.4 Application wizard (`/apply`)

- Six steps from `APPLICATION_STEPS` (Personal Information; Educational Background; Family & Financial Background; Documentary Requirements; Applicant's Declaration; Review & Submit Application) — labels come from the **active period's requirement/step configuration** once configuration exists (audit E2), falling back to the constant.
- Resume where left: keep `?step=` deep link and the existing "furthest incomplete step" logic.
- **Autosave indicator (NEW):** a line in the step header showing `Saved 2 min ago` / `Saving…` (Spinner) / `Not saved — Retry`. Each step saves on Next and on a debounced 1.5 s idle save; the indicator is `aria-live="polite"`.
- Inline validation under each field (`Field error`), error summary at the step footer; blocking errors are stated in plain English (current messages like "Type your full name (letters only) to sign the declaration." are the standard).
- **Locked state:** for any status other than `draft`/`for_correction` the wizard renders read-only with a banner: "Your application is locked while NEAP processes it. Track progress in Application Tracking." plus a Tracking link. During `for_correction` only the flagged fields/steps are editable; verified documents remain locked with the existing message.
- Declaration: three required statements (declaration, service agreement, privacy notice) + typed full name (letters only). The privacy statement records the consent version on submit (audit P2 #13); show "Privacy notice version {v}" in small meta once recorded.
- Review & Submit: summary of completed sections and document count; on submit show a confirm (`ConfirmDialog`) stating what is submitted and that the reference number stays the same for future corrections; success → `SuccessNote` + redirect to Dashboard (`submitted` state). Backend validation errors are shown verbatim (§5.4).
- Document requirements step links to `/student/requirements` for captures; uploads made while drafting are private and never enter staff queues (BR1/BR13) — the step copy says so.

### 2.5 My Requirements (`/student/requirements`)

Keep the existing layout refinements (progress header card, "Online requirements" group, "In person at the NEAP Office" group, guardian ID card with its two rows for steps 1–2 and step 3). Bindings from the 6-status registry (§1.6):

| Document status | Student chip text | Card action |
|---|---|---|
| Not uploaded | Not uploaded | Primary: Capture / Upload (camera; LandBank gallery only) or "Submit in person" note for physical items |
| Submitted | Submitted — awaiting NEAP review | Preview; “Replace” only while the application is editable (draft / correction window) |
| Under verification | Under verification | Preview; note "NEAP Staff are reviewing this submission." |
| For correction | For correction | Correction box: staff remark verbatim + one-line "what to do" + **Retake / Upload new version** (creates a new version, never overwrites) |
| Rejected | Rejected | Correction box: reason verbatim + **Submit a new copy** |
| Verified | Verified | Locked note "This document is verified and locked. Visit the NEAP Office if it needs to be replaced."; Preview only |

**Advisory indicators are separated from official status.** On each card the official chip sits in the header. A collapsed disclosure titled "Preliminary check" (not "Status") may show capture-quality and possible-duplicate findings with the standing sentence "Preliminary checks are automatic hints for NEAP Staff — they are not an official decision and never approve or reject a document on their own." Never render internal fields (`camera_security_status`, `authenticity_assessment`, screening verdicts) as chips. Optional data-match row hidden while OCR is dormant `[D10 pending]`.

Progress header: reference number, "n of m verified" with counts per bucket (Submitted, Verified, Action required, Not yet submitted), thin bar. Open document requests banner compact, one line per request with the request message. Version line ("Version 2 · submitted 12 Dec 2026") and "Version N is your current submission; earlier versions stay on record." where `current_version > 1`. Camera flow (`CameraCaptureModal`) is unchanged in structure; its intro keeps the short guidance list and the advisory-only wording.

### 2.6 Application Tracking (`/student/tracking`)

- Timeline is driven by real history rows (`application_status_history`, `application_decisions`, `application_evaluations` visibility per policy, `document_verifications` summaries) — **not** the `getStepIndex()` status→index map in the current file. Until history tables exist, render only entries derivable from timestamps actually present, and show a "history recorded from {date}" note rather than synthesising steps.
- Stage list: Account → Application Submitted → Screening → Document Verification → Evaluation → Final Decision (→ Beneficiary/Release when approved). Corrections render as a return loop on the Screening stage ("Returned for correction · {date} · Resubmitted · {date}"), never as a final decision.
- Each entry: stage title, one-line plain description, office-level actor ("NEAP Staff" — not personal names), timestamp (`formatDateTime`), optional remark shown verbatim inside a neutral box (amber for correction, red for rejection, violet for waitlist, emerald for approval).
- Right column: reference + period card; status-specific banner — Submitted/"Under screening": "Waiting for NEAP personnel to evaluate the application."; Waitlisted: explanation + rank when configured `[D1 answered]`; Rejected: decision reason; For Correction: link to Requirements; Requirements summary (n of m on file, verified count, open requests); "Need help?" link to `/student/help`.
- Progress bar and "Step x of y" are removed in favour of the history-derived stage list (audit E2: no fixed index mapping). Empty state (no application): existing "Start Application" card pointing to `/student/apply`.
- Print/export: "Print tracking summary" uses `window.print()` with print-hidden chrome `NEW` (optional, low priority).

### 2.7 Notifications inbox (`/student/notifications`)

- Source becomes the central `notifications` table (type, title, body, link, read_at, created_at) with per-item **read/unread synced across devices** (replaces `localStorage` markers in `lib/notifications.js`); the header bell `SlideOver` reads the same data.
- Layout: `RecordCard` list with status "New"/"Read"; header shows unread count chip, `mark all as read`; a filter row (All / Unread); announcements remain a separate section beneath ("Announcements from NEAP") — they are never mixed into the personal feed.
- Item tap marks read and follows the deep link: Requirements (correction/request), Tracking (decision/waitlist), Benefits (release), Affidavit, Help. Missing link → item stays static.
- Empty state: "No updates yet — Decisions, document requests and announcements will appear here."
- Delivery note under the list: in-app + push only; email listed only if enabled `[D9 pending]`. `PushNotificationsCard` remains above the list.

### 2.8 Scholarship Benefits (`/student/benefits`)

Three `StatCard`s computed from records (Released to you, Claimed, Scheduled); entitlement block ("Grant allocation: ₱X per semester" from grant config for the active period, or "To be announced"); release records list (amount, period, status chip scheduled/released/claimed/cancelled, release date, notes) as `RecordCard` on mobile and table on desktop; empty state "No releases yet — Releases recorded by the NEAP Office will appear here." No renewal language; no entitlement text when no grant configuration exists for the student's period `[grant config pending]`.

### 2.9 Service Obligations (`/student/obligations`)

Assigned activities from `service_activities` / `service_participations`: counts (completed / upcoming), list rows with activity title, type, date, location, participation status chip, and who verified. Subtitle reworded to "Every NEAP scholar renders one service obligation per semester." (drop "before benefits are renewed"). Empty state "No activities assigned yet"; explanation that NEAP schedules activities and that participation appears here once assigned.

### 2.10 Digital Affidavit (`/student/affidavit`)

Existing PDF preview (`public/pdf` template via `fillPdf.mjs`) in an `<iframe>` with **Print** action; add loading skeleton for PDF generation and an error state with Retry when generation fails; instructions block kept ("Print this affidavit, sign it by hand, and submit it in person at the NEAP Office…"). Print stylesheet hides shell chrome.

### 2.11 Profile and Settings (`/student/profile`, `/student/settings`)

- Profile: existing editable personal/address/educational fields with `Field`s; header block shows avatar (`AvatarUploader`), full name, email, role, Student ID/LRN; email, Student ID and name are read-only with the office note (already in the profile `SlideOver`). Add: "Profile edits update your account; applications you already submitted keep the details you submitted them with." (snapshot rule).
- Settings: password & security card (current/new/confirm, ≥ 8 chars, mismatch message, re-auth before update), Active Sessions (`SessionsContent`), Push notifications card, Install app entry. Add a **Privacy & consent** block `NEW`: privacy notice version, consent recorded date (shown once the consent record exists — audit P2 #13), retention note placeholder `[D13 pending]` — read-only.

### 2.12 Re-application gate

- Approved scholars / active beneficiaries: the gate is `settings.reapplication_open` today and becomes the active period's re-application window. Closed → locked CTA "Applications Closed" + "NEAP will announce when the next application period opens." Open → "Submit New Application" (a new application and reference; the previous approved application and beneficiary record stay intact).
- Rejected applicants: "Apply Again" only per `[D5 pending]`; until decided, the control is hidden (not shown disabled with a policy statement).
- One active application per user per period: if a draft exists, the CTA always resumes that draft.

### 2.13 Help and Support (`/student/help`) `NEW`

Reached from the More sheet and from "Need help?" links on Tracking, Requirements, Rejected/Waitlisted blocks. Calm, text-first page (no cards grid of icons):

1. **Contact the NEAP Office** — office location (Municipal Hall, Santiago, Naujan), office hours from settings, phone/email if configured, and a "Message the NEAP Office" button that opens the existing `Messaging` launcher.
2. **Where am I in the process?** — a plain-language list of the ten states with one sentence each and the action expected from the student (mirrors §2.3 wording, no internal terms).
3. **Document tips** — what makes a capture acceptable (all four corners, no glare, readable name/date, original documents only) and when to submit in person.
4. **Frequently asked questions** — native `<details>` accordions: correction vs rejection, why a verified document is locked, resubmission keeps the same reference, waitlist meaning, how benefits are released, what a service obligation is.
5. **Accessibility / printing** — how to print the application and affidavit, how to request help from the office.

No ticket system, no chat bot, no form that creates a record. Empty/hidden blocks: sections whose data is unconfigured (phone/email) are omitted, not shown as "—".

### 2.14 Print (`/student/application/print`)

Print template fills the official PDF; the page shows a compact preview frame, a **Print / Save as PDF** primary button, and a short instruction line. Shell chrome (header, bottom nav, overlays, Messaging) is `print:hidden`. Disabled (with reason) until the application has the fields the template needs.

---

## 3. Staff portal specifications

Routes today: `/staff`, `/staff/applications`, `/staff/applications/:id`, `/staff/documents`. `NEW`: `/staff/queues/:queue` for the four application queues (optional alias), `/staff/documents/:id` (deep-linkable verification workspace), `/staff/beneficiaries`, `/staff/beneficiaries/:id`, `/staff/releases`, `/staff/service`, `/staff/reports`.

Capability helper (proposed `useCapability()`): every action below is rendered via `can('<capability>')`. If the actor lacks the capability the control is **disabled with one sentence** (e.g. "You do not have permission to record final decisions."); if a whole page is out of reach, the nav entry is hidden. Remove the dead `ADMIN_LINK` from `StaffLayout` (admin cannot open `/staff/*`; audit E7/E8).

### 3.1 Navigation and work-queue dashboard (`/staff`)

Nav: **Dashboard · Applications · Document Verification · Beneficiaries · Releases**, with More holding Service Obligations, Reports, Activity History. Beneficiaries/Releases/Service/Reports remain visible only when the SPA parity decision keeps them in the SPA `[D7 pending]`; otherwise their cards link to the office procedure note instead of a dead route.

Dashboard keeps the institutional navy "Program summary" band (welcome, program name, two actions: Review Applications, Verify Documents) reduced to **four** figures on the band (Pending applications, Documents awaiting verification, Evaluations due, Awaiting final decision) — the beneficiaries/released figures move into their cards. Below the band, the page is a **work-queue grid**: one `StatCard`-style card per queue, each a link, each showing count, oldest age, overdue badge when applicable, and "Open queue →".

| Card | Scope (server query, drafts excluded — BR1) | Links to | Capability |
|---|---|---|---|
| Pending Applications | `applications.status = submitted` (unassigned first) | Applications queue, filter "Submitted" | `application.review` |
| Documents Awaiting Verification | documents `submitted` / `under_verification` on non-draft applications | Document Verification queue | `document.verify` |
| Applications for Evaluation | `under_evaluation` | Evaluation queue | `application.review` |
| Applications for Endorsement | `for_approval` where the endorsement step is enabled and not yet endorsed `[D2 pending]` | Endorsement queue | `application.endorse` (card hidden if step disabled) |
| Applications Awaiting Final Decision | `for_approval` ready for decision; includes a secondary line "n waitlisted" when any are waitlisted (links to the Waitlist tab) | Final Decision queue | `application.decide` `[D2 pending]` |
| Active Beneficiaries | beneficiaries of the active period | Beneficiaries | `report.view` / `release.manage` `[D7 pending]` |
| Grant Release Monitoring | releases by status (scheduled / released / claimed) | Releases | `release.manage` |

Remove: the retired `renewalsPending` metric and its hint, the duplicated mobile "Applications" stat grid (the band already shows counts), and `evaluation progress %` unless it is derived from final decisions and no longer duplicates the cards. Period selector chip (AY + semester) top-right, defaulting to the active period; changing it re-scopes all cards.

### 3.2 The five queues

All five share one chrome — **`QueueToolbar` + `FilterPanel` `NEW`** (extracted from the existing inline `filtersOpen` pattern): search input (`ICONS.search`, debounced 300 ms, server-side), Filters button with active-count badge, collapsible filter panel (`filtersOpen`, outside click + Escape close, `aria-expanded`), sort `<select>`, page size 20 with keyset pagination (`Previous` / `Next`, "Showing 1–20 of 143"), skeleton rows, empty state with "Clear filters", error banner with Retry. Desktop shows a table (sticky header row, 48 px rows); below `md` each row renders as a `RecordCard` with the same primary action. Saved views (named filter sets per user) are a P3 nicety — do not build in P0–P2.

| Queue | Default scope | Desktop columns (mobile card fields) | Filters | Sort (default first) | Row primary action |
|---|---|---|---|---|---|
| 1. **Document Verification** `/staff/documents` | `document_status ∈ {submitted, under_verification}` on non-draft applications | Student · Reference · Requirement · Document chip · Version · Advisory flag (Advisory chip when present) · Submitted / age · Assignee | Status, requirement, submission mode (camera/gallery/in person), advisory flag, assigned (me / unassigned / anyone), date range | Oldest submitted first · newest · student name · requirement | **Open review** (workspace §3.4) |
| 2. **Evaluation** `/staff/queues/evaluation` | `under_evaluation` | Applicant · Reference · Readiness "n of m verified" · Level/School · Assignee · Days in queue · Priority | Assigned (me / unassigned / anyone), priority, level, date range | Oldest first · readiness complete first · priority | **Open evaluation** → workspace §3.3, Evaluation |
| 3. **Endorsement** `/staff/queues/endorsement` | `for_approval` pending endorsement `[D2 pending]` | Applicant · Reference · Evaluator · Recommendation (chip) · Evaluated date · Days waiting | Assigned, recommendation, date range | Oldest first · recommendation recommended-first | **Open endorsement** → workspace Endorsement |
| 4. **Final Decision** `/staff/queues/final-decision` | `for_approval` ready for decision; tabs: **Awaiting decision** / **Waitlisted** | Applicant · Reference · Evaluated by · Recommendation · Readiness · Days waiting · Assignee | Tab (awaiting / waitlisted), assigned, recommendation, date range | Oldest first · recommendation recommended-first | Awaiting: **Decide** → decision modal. Waitlisted: **Promote to Approved** (primary), overflow **Close as Rejected** |
| 5. **Beneficiary Monitoring** `/staff/beneficiaries` | Beneficiaries of the selected period | Scholar · Reference · Level · Standing chip · Latest release (status chip) · Service obligation · Assignee | Period, level, standing, release status, obligation status, assigned | Scholar name · release status · obligation outstanding | **Open beneficiary** |

*Cross-queue row features:*

| Feature | Specification |
|---|---|
| Assignment | `Assign to me` / `Assign to…` (staff picker limited to accounts with the queue's capability) / `Unassign`. Assignee chip: `bg-[#0E254B]/[0.06] text-[#0E254B]` for me, `bg-slate-100 text-slate-600` for others. Assigned to someone else → row opens read-only; the action that is blocked reads "This item is assigned to {name}." `[D-permission pending — override capability]` |
| Priority | `Normal` / `High` / `Urgent` set from the row overflow (capability inherited from the queue action); chips `slate` / `amber` / `red`; default sort always places high/urgent above normal of the same age |
| Overdue indicator | Shown only when a queue's ageing limit is configured (per queue, admin-configurable, `[SLA pending]` — no default is invented). Renders a red `Overdue · {n}d` pill next to the age and adds an "Overdue only" filter. Before configuration, the age is shown in plain text with no colour |
| Processing history | Row hover/expand shows "In queue since {date} · {n} prior transitions" (read-only). Full history lives in the workspace's Application History section |
| Bulk actions (Document queue only) | Checkbox selection + "Mark under verification" for selected documents (safe, reversible); bulk verify/for-correction/rejection is **not** offered — those require the per-document decision form |
| Realtime | Short polling (30 s) while the queue is visible, plus refresh on focus; no websocket dependency |

### 3.3 Application Processing Workspace (`/staff/applications/:id`)

Replaces the single long page with modal-everything layout (current file has "Document verification", "Evaluation report" and "Application decision" modals and a `quickVerify` shortcut). Structure:

1. **Sticky header** (sticks to `#panel-scroll` top, `bg-white/95 backdrop-blur border-b border-slate-200`, 56–64 px): back link ("← {queue name}"), applicant name, reference (mono), current status chip, readiness "n of m required verified", **one** contextual primary action, overflow menu (`ICONS.more`) with the secondary actions. On mobile the same bar collapses to name + chip + primary button; the rest moves into the overflow.
2. **Six-stage progress indicator** (read-only, `ol aria-label="Application progress"`): Submission → Screening → Documents → Evaluation → Final Decision → Beneficiary/Release. Each stage is `done` / `current` / `pending` from real status and records (e.g. Documents is `done` when all required document rows are `verified` or waived `[D3 pending]`; Final Decision `done` when `application_decisions` has a row). Documents is a readiness gate, not an application status. No percentages.
3. **Section anchor navigation**: desktop right-rail (sticky) list of the eight sections with the current section highlighted; mobile a horizontally scrollable chip row **inside its own `overflow-x-auto` container** (safe — it is not the nav) that hides below the sticky header.
4. **Sections** (stacked cards on mobile, two-column on desktop):

| # | Section | Contents | Editable when |
|---|---|---|---|
| 1 | Applicant Information | Name, LRN/Student ID, contact, address/barangay/municipality/province, birth details, civil status, guardian summary. Source: application snapshot once submitted; live profile only for drafts | read-only (snapshot) |
| 2 | Academic Information | School, school type, year level, course/major, academic standing | read-only |
| 3 | Family & Financial Information | Parents/guardians, occupations, household annual income, siblings, contacts as recorded | read-only |
| 4 | Documentary Requirements | One row per required key from the period configuration (label, status chip from the 6-status registry, version + count, submitted/verified dates, latest remarks verbatim, assignee). Actions: **Preview** (`DocumentViewer`), **Review** (opens the same decision form as §3.4, gated `CAP document.verify`), **Mark received** (in-person keys only, `CAP document.receive_f2f`), **Request document** (missing requirement → creates a document request). Guardian requirement renders as the combined row with the selfie sub-row. Link "Open in Document Verification" | actions only; no inline one-click verify |
| 5 | Eligibility Screening | Checklist computed from configured criteria with the application's values; result read-only from the latest evaluation; document-rule readiness summary ("{k} of {m} required documents verified — rule: …" `[D3 pending]`); waiver record if used `[D3 pending]`; screening entry info (who started screening, when) | read-only (evaluation is entered in §6) |
| 6 | Evaluation | Latest evaluation record: outcome (eligible/ineligible/…), findings, recommendation, evaluator, date; collapsible earlier evaluations (`application_evaluations`). When `under_evaluation` and `CAP application.review`: **Evaluate** opens the evaluation form — criteria checklist from the period's criteria `[D4 pending]`, findings textarea (required), recommendation radio (recommend approval / recommend disapproval), save. An evaluator who also holds `application.decide` sees "Save & decide" `[D12 pending]` (separation-of-duties toggle) | form only in `under_evaluation` |
| 7 | Final Decision | When `for_approval` and `CAP application.decide`: decision bar **Approve / Reject / Waitlist** with consequence text per option; remarks rules; confirmation step. Otherwise the latest decision record (decision, approver, date, remarks verbatim, waitlist rank if any) and prior decisions. When `waitlisted`: **Promote to approved** and **Close as rejected** actions with mandatory reason for closing `[D1 answered]` | per action matrix |
| 8 | Application History | Unified chronological timeline, newest first, merging status transitions, document verification summaries (linking to the document's history), evaluations, endorsements, decisions, corrections/resubmissions, beneficiary registration, releases. Each entry: actor, role/capability, timestamp, `from → to`, remarks. Backed by structured tables; when a history table is not yet populated the timeline shows only the sources that exist and labels the section "History (partial — structured history not yet recorded)" | read-only |

**Contextual action matrix** (`draft` is never visible to staff):

| Status | Primary action | Secondary (overflow / section tools) | Gate & disabled reason |
|---|---|---|---|
| `submitted` | **Start screening** | Preview snapshot & documents; Assign to me | `application.review` — "You do not have permission to screen applications." |
| `under_screening` | **Pass to evaluation** | Request missing document; Return for correction; Verify documents (section 4) | Disabled until the document rule is met `[D3 pending]`; reason list e.g. "3 required documents are not yet verified: Birth Certificate, Certificate of Enrollment, LandBank Account Screenshot." |
| `for_correction` | *none* — banner "Waiting for the applicant to resubmit" | View remarks; Request another document; Cancel return and resume screening (logged) | Primary slot shows the banner instead of a dead button |
| `under_evaluation` | **Save evaluation** | Return for correction; "Save & decide" `[D12 pending]` | `application.review` |
| `for_approval` (endorsement enabled, pending `[D2 pending]`) | **Endorse** | View evaluation; preview documents | `application.endorse`; disabled while readiness gate unmet or recommendation ≠ recommend approval |
| `for_approval` (ready) | **Record decision** (Approve / Reject / Waitlist) | View evaluation; preview documents | `application.decide`; Reject requires remarks; Waitlist shows rank field only when ranking is configured (rank optional, note recommended) `[D1 answered]`; Approve disabled when a hard rule is unmet (eligibility ≠ eligible, or endorsement required and missing `[D2/D3 pending]`) with the exact reason |
| `approved` | **Open beneficiary** (or "Record release" when `CAP release.manage`) | Exceptional reopen decision (approver, mandatory reason; logged) | `release.manage` for releases |
| `waitlisted` | **Promote to approved** | **Close as rejected** (mandatory reason); View decision notes | `application.decide`. Promote disabled with "No available slot for this period" when slots are configured and filled `[grant config pending]`; otherwise allowed and logged |
| `rejected` | *none* | View decision reason | — |

Modal rules: every state-changing modal shows the required-remark hint **before** submission, disables the confirm button until mandatory remarks are non-empty, shows a final `ConfirmDialog` summarising the change (status from → to, remarks excerpt), renders backend validation errors verbatim in `FormError`, and never closes silently on failure.

### 3.4 Document Verification workspace (`/staff/documents` queue + `/staff/documents/:id` or a right-side drawer)

Desktop: two-pane (queue list left, verification workspace right, deep-linkable `:id`); mobile: full-screen page with a sticky bottom action bar. Replaces the current `Modal` review (`staff/Documents.jsx`) and removes `quickVerify` (`staff/ApplicationDetail.jsx`) in favour of a deliberate confirm.

| Region | Contents |
|---|---|
| Header | Student name, reference (link to the application workspace), requirement label, document status chip, assignee, "In queue since" / age, overdue pill if configured |
| Image viewer | `DocumentViewer` (signed URL), zoom, rotate (`ICONS.rotateLeft` / `rotateRight`), expand; for gallery uploads (LandBank) render image inline; loading/expired-link state with Retry; keyboard: `+`/`-` zoom, arrows rotate when focused |
| Metadata strip | Submitted at, version (current of total), submission mode (camera / gallery / in person at NEAP Office), received-by for physical rows, student-declared ID type for guardian ID |
| **Advisory panel** | Existing `DocumentScreening` ("Automated Document Assistance") — heading carries an "Advisory only" chip; standing sentence: "Automatic checks are preliminary hints. They never approve, reject or penalise a document; the decision below is recorded by NEAP Staff." Rows for capture quality, possible duplicate, and risk indicators use Advisory chips, never status chips. `[D10 pending]` data-match row hidden while OCR is dormant. A collapsed "Technical screening details" shows raw checks for staff only |
| Version history | List of `document_versions`: version number, submitted date, submission mode, status (current / superseded), Preview per version. Resubmission creates a new version; earlier versions remain previewable |
| Verification history | `document_verifications` rows: decision, staff member, date, remarks — append-only, newest first |
| Decision form | Radio cards: **Verified** · **For correction** · **Rejected** · **Under investigation** (stored values `verified / for_correction / rejected / investigation`). Remarks textarea, required for correction and rejection (inline error "Remarks are required when returning or rejecting a document."), optional for verification; character counter at 500. **Inspection checklist** (required before Verified can be selected): document type matches the requirement; name and details legible; not expired where applicable; no signs of editing; all corners/required sides present |
| Confirm step | "Review decision" opens `ConfirmDialog` (or a bottom sheet on mobile): decision, remarks excerpt, student-facing consequence ("The applicant will be asked to submit a new version." / "The document becomes locked and cannot be edited by the applicant."). Confirm button `busy` → RPC → success `SuccessNote`, list row updates, next item in queue offered ("Open next in queue") |
| Reopen verified | `CAP document.reopen` `[D6 pending]` — button "Reopen for re-verification" with mandatory reason; hidden while the decision is `D6 pending`. Reopening records a new decision; history is never mutated |

Capability gating: `document.verify` for the decision form; `document.receive_f2f` for "Mark received"; document actions on drafts are impossible because drafts never enter the queue (BR1).

### 3.5 Beneficiaries (`/staff/beneficiaries` `NEW`)

- Header: period selector, search, level filter (All / College / SHS), standing filter, "n scholars · m with outstanding obligation".
- List (`RecordCard` mobile / table desktop): scholar, reference, level, standing chip, latest release chip, service obligation status, assignee; primary action Open.
- Detail (`/staff/beneficiaries/:id`): scholar summary, linked approved application (link), grants received (releases list), service participations, quick actions: **Record release** (`CAP release.manage`) and **Assign to service activity** (`CAP service.manage`).
- Empty state: "No beneficiaries for this period yet — Approved applications appear here after approval."
- Registration: automatic on approval `[policy pending: automatic vs explicit confirmation]`; manual **Register beneficiary** button only if the decision is explicit confirmation.

### 3.6 Releases and grant monitoring (`/staff/releases` `NEW`)

- List: scholar, reference, period, amount (`formatMoney`), status chip (scheduled / released / claimed / cancelled), release date, notes; filters period, status, level, search; sort oldest/amount; pagination.
- **Record release** modal: beneficiary (picker limited to approved beneficiaries), period (default active), amount prefilled from the grant configuration and editable `[grant config pending]`, status (scheduled / released / claimed), release date, notes. Validation: amount > 0, date required when status is released/claimed.
- Transitions: scheduled → released → claimed; cancel allowed from scheduled/released with mandatory reason. Each transition confirms and is audited.
- Capability `release.manage`; without it the page is hidden from nav and cards show "Releases are managed by authorised finance staff."

### 3.7 Service obligations (`/staff/service` `NEW`)

- Activities list: title, type, date, location, participants (completed / assigned), status; create/edit modal (title, obligation type from the configured list — replacing the hardcoded `SERVICE_OBLIGATIONS` constant — date, location, description).
- Participants: assign scholars (beneficiaries of the period), update participation status (assigned / attended / completed / not completed), verified by/at. Mandatory remarks when marking not completed.
- Capability `service.manage`.

### 3.8 Reports (`/staff/reports` `NEW`)

- Report cards, each with a period selector and **Export CSV** (`CAP report.export`) + **Print**: Applications by status and period; Document verification summary (submitted / verified / for correction / rejected, by requirement); Beneficiaries per period/level; Released amounts (scheduled vs released vs claimed); Service obligation completion.
- All figures computed from records for the selected period; empty state "No data recorded for this period yet." Loading skeletons; export shows a busy state.

### 3.9 Notifications and activity history

- Bell `SlideOver` reads the `notifications` table for staff: assignment, resubmission after correction, document awaiting verification (batched, not per document), decision recorded, grant release recorded. Each item deep links to the queue or workspace. Same read/mark-all behaviour as §2.7. Subtitle: "Tasks and updates from the NEAP Office."
- Activity history (staff view) is read-only, filtered to their own actions or the categories they may see `[D-permission pending]`; admin page covers the full log (§4.11).

---

## 4. Admin portal specifications

Routes today: `/admin`, `/admin/users`, `/admin/announcements`, `/admin/settings`, `/admin/activity-logs`. `NEW`: `/admin/periods`, `/admin/requirements`, `/admin/criteria`, `/admin/grants`, `/admin/permissions`, `/admin/reports`, `/admin/settings/system`.

Admin uses the `accent="red"` shell (`#C92A2A` active underline, header `#10294F`) — the same guardrails, no separate visual style.

### 4.1 Navigation

Primary: **Dashboard · Periods · Requirements · Accounts · Announcements**. More (desktop dropdown / mobile More sheet, same interaction rules as §2.1–§2.2): Eligibility Criteria, Grant Configuration, Staff Permissions, Reports, Audit Logs, System Settings. The desktop More dropdown must not sit inside an overflow-clipping nav (same hard rule as §2.2). Items are hidden when their capability is absent (admin implicitly holds all). Every More destination also appears on mobile.

### 4.2 Dashboard (`/admin`)

- Period selector top-right (active period default). Hero stays (`bg-[#10294F]` band with program name + period).
- One row of four `StatCard`s only: Applications (total for period), Under Evaluation, Approved, Waitlisted `[D1 answered]`. Each links to an **admin-accessible** destination (e.g. Reports prefiltered) — never to `/staff/*` (fixes audit E7; the current "Open Requests" and "Documents to Verify" cards link to `/staff/documents`).
- **Configuration health** card: Period status (Open until {date} / Closed / Not configured); Requirements configured for this period (yes / missing); Eligibility criteria count; Grant configured (amount + slots used of total); Waitlisted scholars (count, with a note that rank display is on/off); Unverified documents (count → Reports or the staff queue note "Requires staff capability").
- Secondary list: recent announcements, recent admin actions (last 5 from `activity_logs`), quick links (Create period, Manage requirements, Create account).
- No duplicates of the same number in two places; no extra stat rows.

### 4.3 Academic Year and Application Periods (`/admin/periods` `NEW`)

List (desktop table / mobile cards): Academic Year · Semester · Status chip (Draft / Open / Closed / Archived) · Opens · Closes · Re-application opens · Applications (count) · Actions. Filters: status, academic year. Empty state: "No application periods yet — Create the first period to open applications."

| Field | Control | Validation / behaviour |
|---|---|---|
| Academic year | `Select` of configured years or text with pattern `YYYY–YYYY` (en dash, as in existing `SCHOOL_YEARS` placeholder "2026–2027") | Required; end year = start + 1; unique with semester |
| Semester | `Select` (from the configured semester set, replacing the hardcoded `SEMESTERS` constant) | Required |
| Status | Read-only chip; changed only via actions | Draft → Open → Closed → Archived |
| Opens at / Closes at | `datetime-local` | Both required to open; Closes > Opens; cannot Open with a past Closes |
| Re-application opens at | `datetime-local`, optional | May be after Closes; used for the approved-scholar gate |
| Announcement banner note | `Textarea`, optional | Shown on the student dashboard period card |

Actions: **Open period** (confirm: "Students will be able to start and submit applications."), **Close period** (confirm: "New submissions will be rejected; drafts can no longer be submitted." — in-flight applications are unaffected), **Archive** (confirm; makes the period read-only everywhere), **Duplicate** (creates a Draft period copying requirements, criteria and grant levels for editing). No **Delete** once any application exists; a Draft period with no applications may be deleted with confirmation.

### 4.4 Requirements configuration (`/admin/requirements` `NEW`)

Select the period first (Draft/Open editable; Closed editable with warning; Archived read-only). Table of the period's requirement set, ordered: drag handle / up-down buttons · Label · Key (immutable after creation, mono) · Submission mode · Required toggle · Applies to · Instructions (truncated, opens editor) · Active toggle · Actions (Edit, Deactivate).

| Field | Control | Validation |
|---|---|---|
| Label | `TextInput` | Required, ≤ 90 chars |
| Key | `TextInput` (disabled on edit) | Required, snake_case, unique per period |
| Instructions | `Textarea` | Required for camera/gallery modes |
| Submission mode | `Select`: Live camera · Gallery upload · In person at the NEAP Office | Required |
| Required | toggle | At least one required requirement must remain (blocking confirm if the last one is switched off) |
| Applies to | `Select`: All applicants · College only · SHS only | Required |
| Accepted ID types | multi-select (guardian ID requirement only) | Optional; defaults from the existing 12 configured ID types |
| Sort order | number / arrows | Integer ≥ 1 |
| Active | toggle | Deactivating keeps the row for history; it stops appearing for new applications |

**Historical preservation (binding copy):** saving shows a notice above the buttons: "Changes apply to applications submitted after you save. {n} submitted application(s) keep the requirements they were submitted with." Requirements for a period that is Closed or has submissions are edited only for future submissions; archived periods are read-only; a requirement referenced by submitted applications can be deactivated but not deleted. Applications already submitted render their snapshotted requirement set, so staff workspaces and student checklists never change retroactively.

### 4.5 Eligibility criteria configuration (`/admin/criteria` `NEW`)

Per period and program level. Table: order · code · label · type · required · active · used in evaluations (count). Editor modal: code, label, description shown to evaluators, type (`Pass / fail` or `Scored` — depends on `[D4 pending]`), pass/fail expected value if pass/fail, weight if scored `[D4 pending]`, required, order, active. Preview panel "How this appears to the evaluator". Snapshots: criteria are copied into each evaluation record at save time; editing a criterion never alters recorded evaluations. Empty state: "No criteria configured for this period — evaluations will show the free-text findings form only." `[D4 pending]` final criteria set comes from NEAP; the screen is functional with any set.

### 4.6 Grant configuration and slots (`/admin/grants` `NEW`)

Per period, one row per level (College, SHS): amount (₱), slots, active toggle, "Awarded" (read-only count), "Remaining" (computed), plus waitlist settings: **Waitlist enabled** (on — Decision 1), **Show waitlist rank to students** (toggle; when on, the student waitlisted state shows the rank row), **Show total waitlist size** (toggle, default off).

| Field | Validation |
|---|---|
| Amount | Required, > 0, two decimals, currency prefix ₱ (input pattern from `admin/Settings.jsx`) |
| Slots | Integer ≥ 0; blank means "no configured limit" (displayed as "Not limited") — no policy invented beyond the field being optional |
| Active | toggle; an inactive level shows "Not offered this period" to students instead of an amount |

Historical preservation: sub-heading "Amount changes never alter releases already recorded. Released and claimed records keep the amount recorded at the time." Changes to slots only affect remaining capacity shown for waitlist promotion.

### 4.7 Staff permissions / capability matrix (`/admin/permissions` `NEW`)

- Table: rows = active non-admin staff accounts (search by name/email); columns = the capability set from audit §4.2: `application.review`, `application.endorse` `[D2 pending]`, `application.decide` `[D2 pending]`, `document.verify`, `document.receive_f2f`, `release.manage`, `service.manage`, `report.view`, `report.export`, `audit.view`. Cells are checkboxes with `aria-label="{capability} for {name}"`. A default-granted cell shows a subtle "default" marker; overrides are plain checks. Admin accounts are not editable here ("Administrators hold all permissions.").
- Saving collects a diff and opens a confirmation listing each grant/revoke with a required **Reason** field; each change is audited and the account's next notification mentions the change. Changes take effect on the next request.
- A short legend explains each capability in one sentence. A row link "Open account" jumps to Accounts.
- Separation-of-duties toggle `[D12 pending]`: "Evaluator and final approver must be different people" — disabled control labelled "Pending NEAP decision" until answered.

### 4.8 Accounts (`/admin/users`, REFINE)

- List: search (name/email/Student ID), filters Role · Status (Active / Deactivated / Archived), pagination; `RecordCard` on mobile; role chip, status chip, last sign-in.
- **Create account** `NEW` (Capability `account.manage`): modal fields Full name (required), Email (required, valid), Role (`Staff` / `Admin`), Initial capabilities (staff only: default set pre-checked, same list as §4.7), Reason (required). Submits via an admin RPC/invite; success shows "Invitation sent to {email}." Errors verbatim (e.g. existing email).
- **Manage account** modal (existing): role change (`Student` / `Staff` / `Admin`), activate/deactivate toggle, Student ID/LRN, archive/restore, password-reset email, delete. Additions: role change requires confirmation stating the access gained/lost and a reason; deactivating an admin requires confirmation.
- **Last-admin guard:** for the final active administrator, Deactivate, Archive, Delete and demote-to-staff are disabled with the sentence "At least one active administrator must remain." (server RPC is the authority; the UI simply reflects the same rule and shows the server's message if it refuses).
- **Records guard:** Delete opens a check; when the account has any applications, releases or participations, the delete button is disabled with "This account has records that must be kept. Archive the account instead." and **Archive account** is offered as the primary action in the same dialog. Archive requires a **Reason** (required).
- **Archive vs delete:** Archive is reversible (Restore), keeps all records, blocks sign-in. Permanent delete is only available for accounts with no records, requires typing the account email to confirm, and states that audit log entries are kept.
- Deactivated/archived rows show status chips and read-only actions (Reactivate / Restore).

### 4.9 Announcements (`/admin/announcements`, REFINE)

- Composer (`Modal`): Title (required, ≤ 120), Category (select from existing categories), Body (textarea, required, plain text with paragraph breaks), Audience (All students — the only audience today; staff/everyone options shown only if notification channels/audience are configured `[D9 pending]`), delivery: In-app notification (always on, read-only on) · Web push (toggle) · Email (disabled, labelled "[D9 pending]"). **Preview** tab renders how the announcement appears in the student inbox (`RecordCard`). Actions: Save draft, Publish now, Schedule `[D9 pending]`.
- Publishing confirm: "Publish to all students now? It will appear in Notifications and may send a push." On publish the success note shows the recipient count (delivery summary) once notification rows exist.
- List: status filter (All / Published / Draft / Archived), category filter, search; row actions Edit, Publish/Unpublish, Archive (confirm), Restore; archived rows are read-only.

### 4.10 Reports (`/admin/reports` `NEW`)

Program-wide reports with period selector and CSV/print export: Applications by status and period (with waitlisted and approved counts), Document verification summary, Beneficiaries by level, Released amounts, Service obligation completion, Accounts by role and status. All derived from records; each card states its period and generation time. Empty state per report.

### 4.11 Audit logs (`/admin/activity-logs`, REFINE)

- Read-only: no edit/delete controls anywhere; a persistent chip "Read-only record" in the header.
- Server-side filters replacing the client-side filter over 300 rows: date range (presets Today / 7 days / 30 days / Custom), actor (search by name/email), role, category/action, entity type; free-text search on description; keyset pagination 50 per page; export CSV.
- Row expands to show properties JSON (existing behaviour) with the note that message bodies are never stored. "Open related record" link where an entity link exists (e.g. application workspace for staff/admin, audit-only timeline).
- PII minimisation pass on displayed properties `[D13 pending]`.

### 4.12 System settings (`/admin/settings` → `/admin/settings/system`, REFINE)

Retire the six-key form; move period fields to §4.3, grant amounts to §4.6 and re-application to §4.3. Remaining public settings on one page, grouped cards, each with its own Save:

| Group | Fields |
|---|---|
| Office information | Office hours (required), office address (read-only text), contact phone (optional), contact email (optional) — feeds student Help & Support |
| Notifications | In-app notifications (on, read-only) · Web push (toggle) · Email (disabled, `[D9 pending]`) |
| Data & privacy | Privacy notice version (text) `[D13 pending]`; retention summary (read-only text once decided `[D13 pending]`) |
| Appearance of public pages | Announcement banner note for landing (optional), if retained |

Each save confirms ("Visible to all users immediately."), is audited, and shows backend validation errors verbatim.

### 4.13 Historical preservation rules (cross-admin)

| Object | Snapshot / immutability | UI statement |
|---|---|---|
| Application profile data | Snapshot at submission; profile edits never alter submitted applications | Shown on staff workspace ("Data as submitted") and student Profile |
| Requirements per period | Copied onto each application at submission | "Changes apply to new submissions only" notice in §4.4 |
| Eligibility criteria | Copied into each evaluation record | "Recorded evaluations keep the criteria used at the time" in §4.5 |
| Grant amounts/slots | Releases store their own amount | §4.6 notice |
| Periods | Archive = read-only; no delete with applications | Actions disabled with reason |
| Announcements | Archive hides, never deletes rows | Restore available |
| Accounts | Archive keeps records; delete only without records | §4.8 |
| Audit log | Append-only, read-only view | "Read-only record" chip |

---

## 5. Cross-cutting responsive and interaction standards

### 5.1 Responsive behaviour

| Element | Mobile (< 640) | Tablet (640–1023) | Desktop (≥ 1024) |
|---|---|---|---|
| Shell nav | Bottom bar (5 items) + More sheet | Header + primary links + More dropdown (bottom bar hidden at `md`) | Header inline links + More dropdown (or all inline on Windows ≥1024 — no overflow container) |
| Lists / queues | `RecordCard` stack, filters in collapsible panel, pagination Previous/Next | Cards or table, filters collapsible | Table with sticky header, rows 48 px, filter bar |
| Detail / workspace | Stacked `SectionCard`s, anchor chips in their own scroll strip, sticky bottom action bar | Two-column where space allows | Two-column + sticky right-rail anchors + sticky top header |
| Modals | Bottom sheet `rounded-t-3xl`, `max-h-[92dvh]` | Centred dialog | Centred dialog, `max-w-lg` / `max-w-2xl` |
| Side panels | Full-width `SlideOver` (`w-full max-w-md`) | Same | Same |
| Forms | Single column, actions full width in footer | 2 columns | 2 columns, footer right-aligned |

### 5.2 Accessibility checks

| Area | Requirement | Verification |
|---|---|---|
| Touch targets | ≥ 44×44 px for every interactive element in mobile layouts (nav tabs already 46 px; sheet rows 48 px; icon buttons `p-2.5`) | Manual measure at 360×640 |
| Contrast | Body ≥ 4.5:1; muted informative text uses `slate-500` minimum on white; white/70 on `#10294F` only for ≥ 12 px | Contrast check per new token |
| Keyboard | Full path to every action; overlays trap focus; Escape closes; focus returns to trigger; dropdown arrow-key navigation | Keyboard-only pass per screen |
| Screen reader | `aria-current="page"`, `aria-expanded`, `aria-haspopup`, `aria-modal`, `aria-labelledby`, live regions for autosave/errors/success, tables use `<th scope>` | VoiceOver/NVDA spot pass |
| Reduced motion | No transform animations; drag still functional | OS setting on |
| Zoom / reflow | 200% zoom without horizontal scroll on student and staff public forms; tables scroll inside their own container | Browser zoom test |
| Status not colour-only | Every chip and dot has text | Code review |

### 5.3 Notification bell and inbox behaviour

- Bell button (`aria-label="Notifications, {n} unread"`), badge `9+` cap, opens the `SlideOver` "Notifications" (existing shell) — reading the `notifications` table for all three roles; announcements are a separate `Announcement · ` labelled group; `PushNotificationsCard` stays at the top of the panel.
- Opening an item marks it read (server write); "Mark all as read" in the footer; unread count on the bell and the More sheet Notifications row read the same query. Deep links: student → requirements/tracking/benefits/affidavit/help; staff → queue or workspace; admin → accounts/announcements/periods.
- If the feed fails to load, the bell silently degrades (existing comment: never break the panel); in-page inbox pages show the error banner with Retry instead.
- Staff/admin inbox items are task-oriented (assignment, resubmission, decision recorded) with the same row anatomy as student items.

### 5.4 Error-message standards

1. Backend/server validation messages are displayed **verbatim** in `FormError` (or the field's `Field error`) — never reworded, never hidden behind a generic toast.
2. Client-side validation is inline under the field, in sentence case, stating what to do.
3. A disabled action always explains the missing prerequisite in **one sentence** next to the control (or in the overflow menu item's helper line). Examples: "All required documents must be verified before evaluation.", "Remarks are required to return a document for correction.", "This account has records — archive it instead.", "Other sign-in methods are managed in Account Settings.", "At least one active administrator must remain."
4. Prerequisite lists for multi-item gates are rendered as a short list (document labels) rather than a generic failure.
5. No raw error codes, no stack traces, no "Something went wrong" alone; include a Retry where the action is repeatable.
6. Success states are confirmations of what changed ("Status changed to Under Evaluation.") with the new state visible in the header.

### 5.5 Mobile stacked cards and sticky primary action

- Detail pages (application workspace, document workspace, beneficiary detail, admin account modal) use stacked `SectionCard`s with 16 px gaps; the single primary action lives in a **sticky bar** at the bottom of the scroll container: `sticky bottom-[calc(env(safe-area-inset-bottom)+84px+8px)]` on mobile so it floats above the bottom nav, `z-20`, white with `border-t border-slate-200`, full-width primary button `h-11`, secondary actions in an overflow button. On desktop the same action sits in the sticky top header instead (no duplicated primary button on either breakpoint).
- Sticky top header inside the workspace: `sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200`.
- Long lists paginate rather than infinite-scroll; the bottom nav never hides behind a sticky bar (the bar sits above it), and content bottom padding keeps the last card clear of both.

---

## 6. Implementation order (mapped to roadmap P0–P4 in `system-audit-phase1.md` §13)

| Phase | UI work in this document | Depends on |
|---|---|---|
| **P0** | §1.6 status registry module + chip unification; §5.4 disabled-reason and verbatim-error standard; removal of renewal copy/branches across student UI; §4.8 last-admin and records guards (disabled states + reason), archive-reason field, delete confirmation typing the email; remove dead `ADMIN_LINK` and fix admin dashboard links away from `/staff/*` (§4.2); §3.4 remove `quickVerify`, add confirm step + mandatory-remarks hints and confirm dialog on the existing document modal; confirm dialogs on application status modal remarks | Existing tables only; P0 RPCs/RPC shims |
| **P1** | §1.6 ten-state application chips + staff dashboard card relabelling (status names from the workflow proposal); §3.3 workspace structure (sticky header, six-stage, sections, action matrix incl. waitlisted) and §3.2 queue chrome (`QueueToolbar`/`FilterPanel`, assignment, priority, pagination); §3.4 full verification workspace (version + verification history, advisory separation, inspection checklist); §2.3 waitlisted state and correction list; §2.6 tracking from real history; §2.4 autosave indicator and locked state; §5.3 bell/inbox from the notifications table; capability gating `CAP` everywhere; section 5.1 mobile patterns | History tables, capability model, notification table, transactional RPCs (P0/P1 items 3–8) |
| **P2** | §4.1 admin nav + §4.3–§4.6 configuration console (periods, requirements, criteria, grants) with historical-preservation notices; §4.7 capability matrix; §4.11 server-side audit filters; §3.5–§3.8 Beneficiaries, Releases, Service, Reports; student §2.8 entitlement from grant config; §2.11 privacy & consent block; list pagination everywhere | `program_periods`, requirements snapshot, criteria, grant levels, beneficiaries/releases linkage, keyset pagination |
| **P3** | §2.1 More bottom sheet (final item list, swipe-to-dismiss, focus trap, safe area); §2.2 desktop nav overflow rule verification; §2.5 dashboard stages from configured requirement sets; §2.12 Help & Support page; §2.13/§2.14 print refinements; accessibility pass (contrast, targets, reduced motion) per §5.2 & §5.1; admin console polish; saved queue views | P1/P2 data shapes in place |
| **P4** | QA matrix per §5: student matrix for the ten states and six document statuses, staff action matrix per status incl. waitlisted promote/close, admin guard dialogs, focus-trap and keyboard checks on all overlays, 360 px and 768 px viewports, print/PDF, reduced-motion run | All of the above; no scope change |

No item above expands scope beyond Phase 1 §13: everything is UI for capabilities, tables and modules already listed there. Controls whose policy is unresolved remain labelled `[Dn pending]` and are not enabled in any phase until NEAP answers.

---

## 7. Summary of `[Dn pending]` markers to resolve

| Marker | Where it blocks UI | Current behaviour until answered |
|---|---|---|
| `[D2 pending]` | Endorsement card/queue/stage, `application.endorse`/`application.decide` labelling, permission matrix | Both shown behind the capability system, labelled with the pending note |
| `[D3 pending]` | "Pass to evaluation" reason list, waiver record, readiness rule copy | Gate shows the document list; rule wording reads "All required documents must be verified" with a "Pending NEAP decision" tooltip on the waiver note |
| `[D4 pending]` | Evaluation form, criteria configuration, student criteria note | Free-text findings + recommendation remain available; criteria editor functional with any set |
| `[D5 pending]` | "Apply Again" CTA on Rejected | Hidden |
| `[D6 pending]` | "Reopen for re-verification" | Hidden |
| `[D7 pending]` | Staff nav entries for Beneficiaries/Releases/Service/Reports | Shown only if the modules are brought into the SPA |
| `[D9 pending]` | Email channel everywhere, announcement audience | Email controls disabled and labelled; audience = students |
| `[D10 pending]` | Advisory "Data match" row | Hidden |
| `[D11 pending]` | Capture-evidence notice in `CameraCaptureModal` | Existing notice wording kept |
| `[D12 pending]` | Separation-of-duties toggle, "Save & decide" | Toggle disabled; combined action hidden |
| `[D13 pending]` | Privacy/retention text in Profile, System settings, audit export | Placeholder text labelled as pending |

`D1` is answered (waitlist with ranking): the waitlisted state, rank row (only when rank is configured), staff waitlist tab and Promote/Close actions are specified without a pending marker.
