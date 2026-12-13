# E-NEAP role-transition simulation

Generated: 2026-12-13T05:48:30.783Z

Source of truth:

- Route guards parsed from `src/App.jsx` (`ProtectedRoute allow={[...]}`).
- Redirect helpers imported from `src/lib/roles.js`.
- 21 protected routes, 3 roles.

## 1. Cross-panel access attempts

| Transition | Role | Target URL | Route guard | Result | Lands on | roles.js agrees |
| --- | --- | --- | --- | --- | --- | --- |
| student → staff | student | `/staff` | staff + admin | 🚫 blocked | `/dashboard` | yes |
| student → staff | student | `/staff/applications` | staff + admin | 🚫 blocked | `/dashboard` | yes |
| student → staff | student | `/staff/applications/NEAP-2026-00004` | staff + admin | 🚫 blocked | `/dashboard` | yes |
| student → staff | student | `/staff/documents` | staff + admin | 🚫 blocked | `/dashboard` | yes |
| staff → student | staff | `/dashboard` | student | 🚫 blocked | `/staff` | yes |
| staff → student | staff | `/apply` | student | 🚫 blocked | `/staff` | yes |
| staff → student | staff | `/student/requirements` | student | 🚫 blocked | `/staff` | yes |
| staff → student | staff | `/student/tracking` | student | 🚫 blocked | `/staff` | yes |
| staff → student | staff | `/student/benefits` | student | 🚫 blocked | `/staff` | yes |
| staff → student | staff | `/student/settings` | student | 🚫 blocked | `/staff` | yes |
| student → admin | student | `/admin` | admin | 🚫 blocked | `/dashboard` | yes |
| student → admin | student | `/admin/users` | admin | 🚫 blocked | `/dashboard` | yes |
| student → admin | student | `/admin/announcements` | admin | 🚫 blocked | `/dashboard` | yes |
| student → admin | student | `/admin/settings` | admin | 🚫 blocked | `/dashboard` | yes |
| student → admin | student | `/admin/activity-logs` | admin | 🚫 blocked | `/dashboard` | yes |
| admin → student | admin | `/dashboard` | student | 🚫 blocked | `/admin` | yes |
| admin → student | admin | `/apply` | student | 🚫 blocked | `/admin` | yes |
| admin → student | admin | `/student/profile` | student | 🚫 blocked | `/admin` | yes |
| admin → student | admin | `/student/tracking` | student | 🚫 blocked | `/admin` | yes |
| admin → staff | admin | `/staff` | staff + admin | ✅ allowed | `/staff` | yes |
| admin → staff | admin | `/staff/applications` | staff + admin | ✅ allowed | `/staff/applications` | yes |
| admin → staff | admin | `/staff/documents` | staff + admin | ✅ allowed | `/staff/documents` | yes |
| staff → admin | staff | `/admin` | admin | 🚫 blocked | `/staff` | yes |
| staff → admin | staff | `/admin/users` | admin | 🚫 blocked | `/staff` | yes |
| staff → admin | staff | `/admin/settings` | admin | 🚫 blocked | `/staff` | yes |
| staff → admin | staff | `/admin/activity-logs` | admin | 🚫 blocked | `/staff` | yes |

## 2. Database role changed while signed in

| Old role | New role | Page left open | Next guard result |
| --- | --- | --- | --- |
| student | staff | `/dashboard` | redirected to `/staff` |
| student | admin | `/dashboard` | redirected to `/admin` |
| staff | student | `/staff/applications` | redirected to `/dashboard` |
| staff | admin | `/staff` | stays (still allowed) |
| admin | student | `/admin/users` | redirected to `/dashboard` |
| admin | staff | `/admin` | redirected to `/staff` |

## 3. Cross-panel navigation links

| Role | Can reach another panel from its own nav? | Detail |
| --- | --- | --- |
| student | no | StudentLayout has no /staff or /admin entries. |
| staff | no | StaffLayout has /admin only inside the role === "admin" conditional (ADMIN_LINK). |
| admin | yes | AdminLayout always renders the "Staff Workspace" link; StaffLayout adds "Admin Console" back when the role is admin. |

## 4. Verdict

- Route-guard checks: 26
- Blocks/redirects that behaved as designed: 26/26
- App.jsx ↔ roles.js mismatches: 0
- No mismatch between the route table and the shared role helpers.
- No unexpected outcome.

## 5. Live browser checks

| Session | URL | Observed |
| --- | --- | --- |
| signed-in student (earlier run) | `/dashboard` | student dashboard rendered with saved application data |
| signed-in student (earlier run) | `/staff`, `/staff/documents`, `/admin` | redirected to `/dashboard` |
| signed-in student (earlier run) | `/apply` | resumed at the saved step (Step 6) |
| signed-out (this run) | `/staff`, `/admin`, `/dashboard` | redirected to `/#signin` (landing sign-in modal) |

> The in-app browser session was revoked near the end of this run (no code error, no signed-out
> action taken by the app), after which the signed-out redirects above were verified. Staff and
> admin sign-in was not exercised because no credentials for those accounts are stored here.
