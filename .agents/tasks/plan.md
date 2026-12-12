# Implementation Plan — NEAP Student Application System

This plan is implemented as four sequential FEATs.
Artifact root: `C:\Users\moren\Desktop\NEAP-SYSTEM\.agents\tasks\task-student-application-system\`

---

## FEAT-001 — Database layer (foundation)

- [ ] 1. Create migration `database/migrations/2024_01_01_000001_add_role_to_users_table.php`.
      Add `role` enum('student','staff','admin') default 'student' after the email column.
      Files: `database/migrations/2024_01_01_000001_add_role_to_users_table.php`
      Verify: `php artisan migrate --force` — runs with no errors.

- [ ] 2. Create five new migration files for applicant_profiles, educational_backgrounds, family_backgrounds, parents_guardians, applications, and application_documents tables (migrations 000002–000007).
      Files:
        `database/migrations/2024_01_01_000002_create_applicant_profiles_table.php`
        `database/migrations/2024_01_01_000003_create_educational_backgrounds_table.php`
        `database/migrations/2024_01_01_000004_create_family_backgrounds_table.php`
        `database/migrations/2024_01_01_000005_create_parents_guardians_table.php`
        `database/migrations/2024_01_01_000006_create_applications_table.php`
        `database/migrations/2024_01_01_000007_create_application_documents_table.php`
      Verify: `php artisan migrate --force` — all 6 tables created.

- [ ] 3. Update `app/Models/User.php` — add 'role' to `#[Fillable]`, add `hasOne`/`hasMany` relationships to the five new models, add `isAdmin()`, `isStaff()`, `isStudent()` helpers, cast role as string.
      Files: `app/Models/User.php`
      Verify: `php artisan test` — all existing tests pass.

- [ ] 4. Create models ApplicantProfile, EducationalBackground, FamilyBackground, ParentGuardian, Application, ApplicationDocument. Application uses `boot()` to auto-generate NEAP-YYYY-XXXXX reference_no. FamilyBackground casts siblings as array. Application casts booleans and timestamps.
      Files:
        `app/Models/ApplicantProfile.php`
        `app/Models/EducationalBackground.php`
        `app/Models/FamilyBackground.php`
        `app/Models/ParentGuardian.php`
        `app/Models/Application.php`
        `app/Models/ApplicationDocument.php`
      Verify: `php artisan test` — passes.

- [ ] 5. Create `database/seeders/RolesSeeder.php` using `User::updateOrCreate` for admin@neap.gov.ph (role=admin) and staff@neap.gov.ph (role=staff). Update `DatabaseSeeder.php` to call it.
      Files: `database/seeders/RolesSeeder.php`, `database/seeders/DatabaseSeeder.php`
      Verify: `php artisan db:seed` — both accounts exist in users table.

---

## FEAT-002 — Backend layer (middleware, routes, controllers)
*Depends on FEAT-001.*

- [ ] 6. Create `app/Http/Middleware/CheckRole.php`. Checks `auth()->user()->role` against variadic `$roles` argument. Redirects guests to login, aborts 403 on role mismatch.
      Files: `app/Http/Middleware/CheckRole.php`
      Verify: `php artisan test` — no errors.

- [ ] 7. Register `role` alias in `bootstrap/app.php` using `$middleware->alias([...])`. Update `HandleInertiaRequests::share()` to include `auth.user.role` in shared props.
      Files: `bootstrap/app.php`, `app/Http/Middleware/HandleInertiaRequests.php`
      Verify: `php artisan route:list` — runs without error.

- [ ] 8. Update `AuthenticatedSessionController::store()` for role-based redirect: admin → `/admin/dashboard`, staff → `/staff/dashboard`, student with existing application → `/dashboard`, student without → `/apply`. Update `RegisteredUserController::store()` to redirect to `/apply`.
      Files:
        `app/Http/Controllers/Auth/AuthenticatedSessionController.php`
        `app/Http/Controllers/Auth/RegisteredUserController.php`
      Verify: `php artisan test` — all auth tests pass.

- [ ] 9. Create `ApplicationController`, `StaffController`, `AdminController` with all methods as specified (index, saveProfile, saveEducation, saveFamily, saveGuardian, saveEssay, saveDocuments, submit, printForm; dashboard, applications, show, updateStatus, verifyDocument; dashboard).
      Files:
        `app/Http/Controllers/ApplicationController.php`
        `app/Http/Controllers/StaffController.php`
        `app/Http/Controllers/AdminController.php`
      Verify: `php artisan test` — passes.

- [ ] 10. Update `routes/web.php` with student, staff/admin, and admin route groups. Replace the generic `/dashboard` route with `Route::redirect('/dashboard', '/apply')->name('dashboard')` so existing nav links resolve. Add all named routes: apply.index, apply.print, apply.save*, apply.submit, student.dashboard, staff.dashboard, staff.applications, staff.show, staff.updateStatus, staff.verifyDocument, admin.dashboard. Run `php artisan storage:link`.
      Files: `routes/web.php`
      Verify: `php artisan route:list` — all routes listed; `php artisan test` — passes; `npm run build` — no errors.

---

## FEAT-003 — Student React pages
*Depends on FEAT-002.*

- [ ] 11. Replace `resources/js/Pages/Dashboard.jsx` with the Student Dashboard showing: welcome message, application status card with color-coded badge, Continue/Print buttons, navy/red palette, AuthenticatedLayout.
      Files: `resources/js/Pages/Dashboard.jsx`
      Verify: `npm run build` — no compile errors.

- [ ] 12. Create `resources/js/Pages/Apply/Index.jsx` — 6-step sequential wizard (Personal Info, Education, Family, Guardian, Essay+Service, Documents). Step progress bar at top. Steps locked until previous step saved. `useForm` per step. Sibling rows dynamic add/remove. Document upload with per-type fields. Confirm dialog before final submit.
      Files: `resources/js/Pages/Apply/Index.jsx`
      Verify: `npm run build` — no compile errors.

- [ ] 13. Create `resources/js/Pages/Apply/Print.jsx` — printable government form layout. Header with logo, all data sections, signature lines. `window.print()` button hidden on print via `print:hidden` utility.
      Files: `resources/js/Pages/Apply/Print.jsx`
      Verify: `npm run build` — no compile errors.

---

## FEAT-004 — Staff and Admin React pages
*Depends on FEAT-002. Independent of FEAT-003.*

- [ ] 14. Create `resources/js/Pages/Staff/Dashboard.jsx` — 4 stat cards, recent applications table, link to all applications. AuthenticatedLayout, navy/red palette.
      Files: `resources/js/Pages/Staff/Dashboard.jsx`
      Verify: `npm run build` — no compile errors.

- [ ] 15. Create `resources/js/Pages/Staff/Applications.jsx` — status filter tabs, paginated applications table, links to detail view.
      Files: `resources/js/Pages/Staff/Applications.jsx`
      Verify: `npm run build` — no compile errors.

- [ ] 16. Create `resources/js/Pages/Staff/ApplicationDetail.jsx` — breadcrumb, status update form (PATCH), tabbed sections for all data, document verify buttons (PATCH).
      Files: `resources/js/Pages/Staff/ApplicationDetail.jsx`
      Verify: `npm run build` — no compile errors.

- [ ] 17. Create `resources/js/Pages/Admin/Dashboard.jsx` — read-only stats overview, 4 stat cards, recent applications table.
      Files: `resources/js/Pages/Admin/Dashboard.jsx`
      Verify: `npm run build` — no compile errors.

- [ ] 18. Update `resources/js/Layouts/AuthenticatedLayout.jsx` — add role-conditional nav links: staff/admin see Applications + Staff Dashboard; admin additionally sees Admin link; students see My Application. Read `auth.user.role` from `usePage().props`.
      Files: `resources/js/Layouts/AuthenticatedLayout.jsx`
      Verify: `npm run build` — no compile errors; `php artisan test` — passes.
