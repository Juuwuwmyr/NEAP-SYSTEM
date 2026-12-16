<?php

namespace App\Http\Controllers;

use App\Models\Announcement;
use App\Models\ActivityLog;
use App\Models\Application;
use App\Models\ApplicationDocument;
use App\Models\DocumentRequest;
use App\Models\ScholarshipRelease;
use App\Models\Setting;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class AdminController extends Controller
{
    /**
     * Admin dashboard — system-wide overview of applications, accounts and operations.
     */
    public function dashboard(): Response
    {
        $applicationCounts = Application::selectRaw('status, count(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        $userCounts = User::selectRaw('role, count(*) as total')
            ->groupBy('role')
            ->pluck('total', 'role');

        $recentApplications = Application::with('user.applicantProfile')
            ->latest()
            ->limit(8)
            ->get();

        $releasedTotal = (float) ScholarshipRelease::whereIn('status', ['released', 'claimed'])->sum('amount');

        $documentsToVerify = ApplicationDocument::where('verification_status', 'pending')
            ->where(fn ($query) => $query->whereNotNull('received_at')->orWhereNotNull('file_path'))
            ->count();

        return Inertia::render('Admin/Dashboard', [
            'applicationCounts'  => $applicationCounts,
            'userCounts'         => $userCounts,
            'recentApplications' => $recentApplications,
            'announcements'      => Announcement::with('creator:id,name')->latest()->limit(4)->get(),
            'summary'            => [
                'released_total'      => $releasedTotal,
                'documents_to_verify' => $documentsToVerify,
                'open_requests'       => DocumentRequest::where('status', 'requested')->count(),
                'announcements'       => Announcement::published()->count(),
                'inactive_users'      => User::where('is_active', false)->count(),
                'deadline'            => Setting::get('application_deadline'),
                'academic_year'       => Setting::get('academic_year'),
                'semester'            => Setting::get('semester'),
            ],
        ]);
    }

    /**
     * User account directory with search and role filtering.
     */
    public function users(Request $request): Response
    {
        $search = trim((string) $request->query('search', ''));
        $role   = (string) $request->query('role', '');
        $status = (string) $request->query('status', '');

        $users = User::withCount(['applications', 'scholarshipReleases'])
            ->when($search !== '', function ($query) use ($search) {
                $query->where(fn ($q) => $q
                    ->where('name', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%")
                    ->orWhere('student_id_no', 'like', "%{$search}%"));
            })
            ->when(in_array($role, ['student', 'staff', 'admin'], true), fn ($q) => $q->where('role', $role))
            ->when($status === 'inactive', fn ($q) => $q->where('is_active', false))
            ->when($status === 'active', fn ($q) => $q->where('is_active', true))
            ->latest()
            ->paginate(12)
            ->withQueryString();

        return Inertia::render('Admin/Users', [
            'users'   => $users,
            'filters' => ['search' => $search, 'role' => $role, 'status' => $status],
            'counts'  => [
                'total'    => User::count(),
                'students' => User::where('role', 'student')->count(),
                'staff'    => User::where('role', 'staff')->count(),
                'admins'   => User::where('role', 'admin')->count(),
                'inactive' => User::where('is_active', false)->count(),
            ],
        ]);
    }

    public function storeUser(Request $request): RedirectResponse
    {
        $request->merge([
            'student_id_no' => $request->filled('student_id_no')
                ? strtoupper(trim((string) $request->input('student_id_no')))
                : null,
        ]);

        $data = $request->validate([
            'name'          => 'required|string|max:255',
            'email'         => ['required', 'string', 'email', 'max:255', Rule::unique('users', 'email')],
            'student_id_no' => ['nullable', 'string', 'min:6', 'max:20', 'regex:/^[A-Z0-9-]+$/', Rule::unique('users', 'student_id_no')],
            'role'          => ['required', Rule::in(['student', 'staff', 'admin'])],
            'password'      => 'required|string|min:8|confirmed',
        ], [
            'student_id_no.unique' => 'This Student ID / LRN is already linked to another account.',
        ]);

        if ($data['role'] !== 'student') {
            $data['student_id_no'] = null;
        }

        $user = User::create([
            'name'          => $data['name'],
            'email'         => $data['email'],
            'student_id_no' => $data['student_id_no'],
            'role'          => $data['role'],
            'password'      => $data['password'],
            'is_active'     => true,
        ]);

        ActivityLog::record(
            'account.created',
            'accounts',
            "Created a {$user->role} account for {$user->name} ({$user->email}).",
            $user,
            ['name' => $user->name, 'email' => $user->email, 'role' => $user->role, 'student_id_no' => $user->student_id_no]
        );

        return back()->with('success', 'Account created for '.$data['name'].'.');
    }

    public function updateUser(Request $request, User $user): RedirectResponse
    {
        $request->merge([
            'student_id_no' => $request->filled('student_id_no')
                ? strtoupper(trim((string) $request->input('student_id_no')))
                : null,
        ]);

        $data = $request->validate([
            'name'          => 'required|string|max:255',
            'email'         => ['required', 'string', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user->id)],
            'student_id_no' => ['nullable', 'string', 'min:6', 'max:20', 'regex:/^[A-Z0-9-]+$/', Rule::unique('users', 'student_id_no')->ignore($user->id)],
            'role'          => ['required', Rule::in(['student', 'staff', 'admin'])],
        ], [
            'student_id_no.unique' => 'This Student ID / LRN is already linked to another account.',
        ]);

        if ($data['role'] !== 'student') {
            $data['student_id_no'] = null;
        }

        if ($user->id === $request->user()->id && $data['role'] !== $user->role) {
            return back()->with('error', 'You cannot change your own role.');
        }

        if ($this->wouldRemoveLastAdmin($user, $data['role'], $user->is_active)) {
            return back()->with('error', 'At least one active admin account is required.');
        }

        $before = $user->only(['name', 'email', 'student_id_no', 'role']);

        $user->update($data);

        ActivityLog::record(
            'account.updated',
            'accounts',
            "Updated the account of {$user->name} ({$user->role}).",
            $user,
            ['before' => $before, 'after' => $user->only(['name', 'email', 'student_id_no', 'role'])]
        );

        return back()->with('success', 'Account updated.');
    }

    public function toggleUser(Request $request, User $user): RedirectResponse
    {
        if ($user->id === $request->user()->id) {
            return back()->with('error', 'You cannot deactivate your own account.');
        }

        if ($user->is_active && $this->wouldRemoveLastAdmin($user, $user->role, false)) {
            return back()->with('error', 'At least one active admin account is required.');
        }

        $user->update(['is_active' => ! $user->is_active]);

        ActivityLog::record(
            $user->is_active ? 'account.reactivated' : 'account.deactivated',
            'accounts',
            $user->is_active
                ? "Reactivated the account of {$user->name} ({$user->email})."
                : "Deactivated the account of {$user->name} ({$user->email}).",
            $user,
            ['is_active' => $user->is_active]
        );

        return back()->with('success', $user->is_active
            ? $user->name.' can sign in again.'
            : $user->name.' has been deactivated.');
    }

    public function resetUserPassword(Request $request, User $user): RedirectResponse
    {
        $data = $request->validate([
            'password' => 'required|string|min:8|confirmed',
        ]);

        $user->update(['password' => $data['password']]);

        ActivityLog::record(
            'account.password_reset',
            'accounts',
            "Reset the password of {$user->name} ({$user->email}).",
            $user,
            ['email' => $user->email]
        );

        return back()->with('success', 'Password reset for '.$user->name.'.');
    }

    public function destroyUser(Request $request, User $user): RedirectResponse
    {
        if ($user->id === $request->user()->id) {
            return back()->with('error', 'You cannot delete your own account.');
        }

        if ($this->wouldRemoveLastAdmin($user, null, false)) {
            return back()->with('error', 'At least one active admin account is required.');
        }

        $hasRecords = $user->applications()->exists()
            || $user->scholarshipReleases()->exists()
            || $user->serviceParticipations()->exists();

        if ($hasRecords) {
            return back()->with('error', 'This account has application or release records. Deactivate it instead to preserve history.');
        }

        $name  = $user->name;
        $email = $user->email;
        $role  = $user->role;

        $user->delete();

        ActivityLog::record(
            'account.deleted',
            'accounts',
            "Deleted the {$role} account of {$name} ({$email}).",
            null,
            ['name' => $name, 'email' => $email, 'role' => $role]
        );

        return back()->with('success', $name.'’s account was deleted.');
    }

    /**
     * Announcement feed management.
     */
    public function announcements(): Response
    {
        return Inertia::render('Admin/Announcements', [
            'announcements' => Announcement::with('creator:id,name')
                ->latest()
                ->paginate(10)
                ->withQueryString(),
            'categories' => Announcement::CATEGORIES,
        ]);
    }

    public function storeAnnouncement(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'title'    => 'required|string|max:255',
            'body'     => 'required|string|max:3000',
            'category' => ['required', Rule::in(Announcement::CATEGORIES)],
        ]);

        $announcement = Announcement::create([
            'title'        => $data['title'],
            'body'         => $data['body'],
            'category'     => $data['category'],
            'is_published' => true,
            'published_at' => now(),
            'created_by'   => $request->user()->id,
        ]);

        ActivityLog::record(
            'announcement.created',
            'announcements',
            "Published the {$announcement->category} announcement “{$announcement->title}”.",
            $announcement,
            ['title' => $announcement->title, 'category' => $announcement->category]
        );

        return back()->with('success', 'Announcement published to students.');
    }

    public function updateAnnouncement(Request $request, Announcement $announcement): RedirectResponse
    {
        $data = $request->validate([
            'title'    => 'required|string|max:255',
            'body'     => 'required|string|max:3000',
            'category' => ['required', Rule::in(Announcement::CATEGORIES)],
        ]);

        $announcement->update($data);

        ActivityLog::record(
            'announcement.updated',
            'announcements',
            "Updated the announcement “{$announcement->title}”.",
            $announcement,
            ['title' => $announcement->title, 'category' => $announcement->category]
        );

        return back()->with('success', 'Announcement updated.');
    }

    public function toggleAnnouncement(Announcement $announcement): RedirectResponse
    {
        $announcement->update([
            'is_published' => ! $announcement->is_published,
            'published_at' => $announcement->is_published ? null : ($announcement->published_at ?? now()),
        ]);

        ActivityLog::record(
            'announcement.toggled',
            'announcements',
            ($announcement->is_published ? 'Published' : 'Hid')." the announcement “{$announcement->title}”.",
            $announcement,
            ['title' => $announcement->title, 'is_published' => $announcement->is_published]
        );

        return back()->with('success', $announcement->is_published
            ? 'Announcement is visible to students.'
            : 'Announcement hidden from students.');
    }

    public function destroyAnnouncement(Announcement $announcement): RedirectResponse
    {
        $title = $announcement->title;
        $announcement->delete();

        ActivityLog::record(
            'announcement.deleted',
            'announcements',
            "Deleted the announcement “{$title}”.",
            null,
            ['title' => $title]
        );

        return back()->with('success', 'Announcement deleted.');
    }

    /**
     * Scholarship settings shared by the student portal.
     */
    public function settings(): Response
    {
        return Inertia::render('Admin/Settings', [
            'settings' => Setting::allWithDefaults(),
            'semesters' => ['1st Semester', '2nd Semester', 'Summer'],
        ]);
    }

    public function updateSettings(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'academic_year'        => 'required|string|max:20',
            'semester'             => ['required', Rule::in(['1st Semester', '2nd Semester', 'Summer'])],
            'application_deadline' => 'required|date',
            'college_benefit'      => 'required|numeric|min:0|max:1000000',
            'office_hours'         => 'nullable|string|max:120',
            'reapplication_open'   => 'nullable|boolean',
        ]);

        $data['reapplication_open'] = $request->boolean('reapplication_open') ? '1' : '0';

        foreach ($data as $key => $value) {
            Setting::put($key, (string) ($value ?? ''));
        }

        ActivityLog::record(
            'settings.updated',
            'settings',
            "Updated scholarship settings for {$data['academic_year']} {$data['semester']}.",
            null,
            $data
        );

        return back()->with('success', 'Scholarship settings saved.');
    }

    /**
     * System-wide audit trail of activity across all roles.
     */
    public function activityLogs(Request $request): Response
    {
        $search   = trim((string) $request->query('search', ''));
        $category = (string) $request->query('category', '');
        $role     = (string) $request->query('role', '');
        $from     = (string) $request->query('from', '');
        $to       = (string) $request->query('to', '');

        $logs = ActivityLog::query()
            ->when($search !== '', function ($query) use ($search) {
                $query->where(fn ($q) => $q
                    ->where('description', 'like', "%{$search}%")
                    ->orWhere('user_name', 'like', "%{$search}%")
                    ->orWhere('action', 'like', "%{$search}%")
                    ->orWhere('ip_address', 'like', "%{$search}%"));
            })
            ->when(array_key_exists($category, ActivityLog::CATEGORIES), fn ($q) => $q->where('category', $category))
            ->when(in_array($role, ['student', 'staff', 'admin'], true), fn ($q) => $q->where('user_role', $role))
            ->when($from !== '', fn ($q) => $q->whereDate('created_at', '>=', $from))
            ->when($to !== '', fn ($q) => $q->whereDate('created_at', '<=', $to))
            ->latest()
            ->paginate(20)
            ->withQueryString()
            ->through(fn (ActivityLog $log) => [
                'id'           => $log->id,
                'user_id'      => $log->user_id,
                'user_name'    => $log->user_name ?? 'System',
                'user_role'    => $log->user_role,
                'action'       => $log->action,
                'category'     => $log->category,
                'description'  => $log->description,
                'subject_type' => $log->subject_type,
                'subject_id'   => $log->subject_id,
                'properties'   => $log->properties,
                'ip_address'   => $log->ip_address,
                'user_agent'   => $log->user_agent,
                'created_at'   => $log->created_at?->toIso8601String(),
            ]);

        return Inertia::render('Admin/ActivityLogs', [
            'logs'       => $logs,
            'filters'    => compact('search', 'category', 'role', 'from', 'to'),
            'categories' => ActivityLog::CATEGORIES,
            'counts'     => [
                'total'  => ActivityLog::count(),
                'today'  => ActivityLog::where('created_at', '>=', now()->startOfDay())->count(),
                'week'   => ActivityLog::where('created_at', '>=', now()->subDays(7))->count(),
                'actors' => ActivityLog::where('created_at', '>=', now()->subDays(30))
                    ->whereNotNull('user_id')
                    ->distinct()
                    ->count('user_id'),
            ],
        ]);
    }

    /**
     * Would this change leave the system without an active admin?
     */
    private function wouldRemoveLastAdmin(User $user, ?string $newRole, bool $newActive): bool
    {
        if ($user->role !== 'admin') {
            return false;
        }

        $staysAdmin = ($newRole ?? $user->role) === 'admin' && $newActive;

        if ($staysAdmin) {
            return false;
        }

        return User::where('role', 'admin')
            ->where('is_active', true)
            ->whereKeyNot($user->id)
            ->doesntExist();
    }
}
