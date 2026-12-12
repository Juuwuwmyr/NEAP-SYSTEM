<?php

namespace App\Http\Controllers;

use App\Models\Application;
use App\Models\ActivityLog;
use App\Models\ScholarshipRelease;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class StaffReleaseController extends Controller
{
    /**
     * Educational assistance release records with filters and totals.
     */
    public function index(Request $request): Response
    {
        $query = ScholarshipRelease::with(['user.applicantProfile', 'application', 'recorder'])
            ->latest('release_date')
            ->latest('id');

        if ($request->filled('school_year')) {
            $query->where('school_year', $request->input('school_year'));
        }

        if ($request->filled('semester')) {
            $query->where('semester', $request->input('semester'));
        }

        if ($request->filled('status')) {
            $query->where('status', $request->input('status'));
        }

        if ($request->filled('search')) {
            $search = $request->input('search');
            $query->whereHas('user', function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                  ->orWhere('email', 'like', "%{$search}%")
                  ->orWhereHas('applicantProfile', function ($profileQuery) use ($search) {
                      $profileQuery->where('last_name', 'like', "%{$search}%")
                                   ->orWhere('given_name', 'like', "%{$search}%");
                  });
            });
        }

        $releases = $query->get();

        $beneficiaries = User::query()
            ->where('role', 'student')
            ->whereHas('applications', fn ($q) => $q->where('status', 'approved'))
            ->with('applicantProfile')
            ->get()
            ->map(function (User $user) {
                $profile = $user->applicantProfile;

                return [
                    'id'       => $user->id,
                    'name'     => $profile
                        ? trim(implode(' ', array_filter([$profile->given_name, $profile->middle_name, $profile->last_name])))
                        : $user->name,
                    'barangay' => $profile->barangay ?? null,
                ];
            })
            ->sortBy('name')
            ->values();

        return Inertia::render('Staff/Releases/Index', [
            'releases'      => $releases,
            'beneficiaries' => $beneficiaries,
            'filters'       => $request->only('school_year', 'semester', 'status', 'search'),
            'summary'       => [
                'count'   => $releases->count(),
                'released' => (float) $releases->whereIn('status', ['released', 'claimed'])->sum('amount'),
                'scheduled' => (float) $releases->where('status', 'scheduled')->sum('amount'),
            ],
        ]);
    }

    /**
     * Record a scholarship release.
     */
    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'user_id'      => 'required|exists:users,id',
            'school_year'  => 'required|string|max:20',
            'semester'     => 'required|string|max:30',
            'amount'       => 'required|numeric|min:0',
            'status'       => 'required|in:scheduled,released,claimed,cancelled',
            'release_date' => 'nullable|date',
            'notes'        => 'nullable|string|max:500',
        ]);

        $application = Application::where('user_id', $data['user_id'])
            ->where('status', 'approved')
            ->latest()
            ->first();

        $release = ScholarshipRelease::create([
            'user_id'        => $data['user_id'],
            'application_id' => $application?->id,
            'school_year'    => $data['school_year'],
            'semester'       => $data['semester'],
            'amount'         => $data['amount'],
            'status'         => $data['status'],
            'release_date'   => $data['release_date'] ?? null,
            'notes'          => $data['notes'] ?? null,
            'recorded_by'    => auth()->id(),
        ]);

        $release->loadMissing('user:id,name');

        ActivityLog::record(
            'release.created',
            'releases',
            'Recorded a ₱'.number_format((float) $release->amount, 2).
                " {$release->semester} {$release->school_year} release for {$release->user?->name} ({$release->status}).",
            $release,
            [
                'student_name' => $release->user?->name,
                'school_year'  => $release->school_year,
                'semester'     => $release->semester,
                'amount'       => (float) $release->amount,
                'status'       => $release->status,
            ]
        );

        return redirect()->back()->with('success', 'Scholarship release recorded.');
    }

    /**
     * Update a release record or its status.
     */
    public function update(Request $request, int $id): RedirectResponse
    {
        $data = $request->validate([
            'amount'       => 'sometimes|numeric|min:0',
            'status'       => 'sometimes|in:scheduled,released,claimed,cancelled',
            'release_date' => 'nullable|date',
            'notes'        => 'nullable|string|max:500',
        ]);

        $release = ScholarshipRelease::findOrFail($id);
        $before  = ['amount' => (float) $release->amount, 'status' => $release->status];

        $release->update(array_filter($data, fn ($value) => $value !== null));

        if (($data['status'] ?? null) && in_array($data['status'], ['released', 'claimed'], true) && ! $release->release_date) {
            $release->update(['release_date' => now()]);
        }

        $release->loadMissing('user:id,name');

        $changes = [];
        if (array_key_exists('amount', $data)) {
            $changes[] = 'amount to ₱'.number_format((float) $release->amount, 2);
        }
        if (array_key_exists('status', $data)) {
            $changes[] = "status from {$before['status']} to {$release->status}";
        }
        if (array_key_exists('notes', $data)) {
            $changes[] = 'notes';
        }
        if (array_key_exists('release_date', $data)) {
            $changes[] = 'release date';
        }

        ActivityLog::record(
            'release.updated',
            'releases',
            "Updated the {$release->semester} {$release->school_year} release for {$release->user?->name}: ".
                (empty($changes) ? 'details saved' : implode(', ', $changes)).'.',
            $release,
            [
                'student_name' => $release->user?->name,
                'school_year'  => $release->school_year,
                'semester'     => $release->semester,
                'amount'       => (float) $release->amount,
                'status'       => $release->status,
                'before'       => $before,
            ]
        );

        return redirect()->back()->with('success', 'Release updated.');
    }
}
