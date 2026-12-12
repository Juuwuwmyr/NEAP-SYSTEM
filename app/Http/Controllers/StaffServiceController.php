<?php

namespace App\Http\Controllers;

use App\Models\Application;
use App\Models\ActivityLog;
use App\Models\ServiceActivity;
use App\Models\ServiceParticipation;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class StaffServiceController extends Controller
{
    /**
     * Service activities with participation progress and pending scholars.
     */
    public function index(): Response
    {
        $activities = ServiceActivity::withCount([
            'participations',
            'participations as completed_count' => fn ($q) => $q->where('status', 'completed'),
            'participations as attended_count'  => fn ($q) => $q->where('status', 'attended'),
        ])
            ->orderByDesc('activity_date')
            ->orderByDesc('id')
            ->get();

        $pendingStudents = $this->beneficiaryQuery()
            ->whereDoesntHave('serviceParticipations', fn ($q) => $q->where('status', 'completed'))
            ->with(['applicantProfile', 'educationalBackground', 'serviceParticipations'])
            ->get()
            ->map(fn (User $user) => [
                'id'         => $user->id,
                'name'       => $this->nameOf($user),
                'barangay'   => $user->applicantProfile->barangay ?? null,
                'school'     => $user->educationalBackground->school_name ?? null,
                'assigned'   => $user->serviceParticipations->count(),
                'last_status' => $user->serviceParticipations->sortByDesc('id')->first()?->status,
            ])
            ->sortBy('name')
            ->values();

        return Inertia::render('Staff/Service/Index', [
            'activities'      => $activities,
            'pendingStudents' => $pendingStudents,
            'summary'         => [
                'activities'   => $activities->count(),
                'participants' => $activities->sum('participations_count'),
                'completed'    => $activities->sum('completed_count'),
                'pendingStudents' => $pendingStudents->count(),
            ],
        ]);
    }

    /**
     * Create a service activity.
     */
    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'title'           => 'required|string|max:191',
            'description'     => 'nullable|string',
            'location'        => 'nullable|string|max:191',
            'activity_date'   => 'nullable|date',
            'obligation_type' => 'nullable|string|max:60',
            'status'          => 'required|in:planned,ongoing,completed,cancelled',
        ]);

        $activity = ServiceActivity::create($data + ['created_by' => auth()->id()]);

        ActivityLog::record(
            'service.created',
            'service',
            "Created service activity “{$activity->title}”.",
            $activity,
            [
                'title'         => $activity->title,
                'status'        => $activity->status,
                'activity_date' => $activity->activity_date?->toDateString(),
                'location'      => $activity->location,
            ]
        );

        return redirect()->route('staff.service.index')->with('success', 'Service activity created.');
    }

    /**
     * Single activity with its roster and assignable beneficiaries.
     */
    public function show(int $id): Response
    {
        $activity = ServiceActivity::with([
            'participations.user.applicantProfile',
            'participations.user.educationalBackground',
            'participations.verifier',
        ])->findOrFail($id);

        $assignedIds = $activity->participations->pluck('user_id')->all();

        $available = $this->beneficiaryQuery()
            ->whereNotIn('id', $assignedIds)
            ->with('applicantProfile')
            ->get()
            ->map(fn (User $user) => [
                'id'       => $user->id,
                'name'     => $this->nameOf($user),
                'barangay' => $user->applicantProfile->barangay ?? null,
            ])
            ->sortBy('name')
            ->values();

        return Inertia::render('Staff/Service/Show', [
            'activity'  => $activity,
            'available' => $available,
        ]);
    }

    /**
     * Update an activity (including its status).
     */
    public function update(Request $request, int $id): RedirectResponse
    {
        $data = $request->validate([
            'title'           => 'required|string|max:191',
            'description'     => 'nullable|string',
            'location'        => 'nullable|string|max:191',
            'activity_date'   => 'nullable|date',
            'obligation_type' => 'nullable|string|max:60',
            'status'          => 'required|in:planned,ongoing,completed,cancelled',
        ]);

        $activity = ServiceActivity::findOrFail($id);
        $activity->update($data);

        ActivityLog::record(
            'service.updated',
            'service',
            "Updated service activity “{$activity->title}” (status: {$activity->status}).",
            $activity,
            [
                'title'  => $activity->title,
                'status' => $activity->status,
                'location' => $activity->location,
                'activity_date' => $activity->activity_date?->toDateString(),
            ]
        );

        return redirect()->back()->with('success', 'Activity updated.');
    }

    /**
     * Assign a beneficiary to an activity.
     */
    public function assign(Request $request, int $id): RedirectResponse
    {
        $data = $request->validate([
            'user_id' => 'required|exists:users,id',
        ]);

        $activity = ServiceActivity::findOrFail($id);
        $user = User::findOrFail($data['user_id']);

        $application = Application::where('user_id', $user->id)
            ->where('status', 'approved')
            ->latest()
            ->first();

        ServiceParticipation::firstOrCreate(
            ['service_activity_id' => $activity->id, 'user_id' => $user->id],
            ['application_id' => $application?->id, 'status' => 'assigned']
        );

        ActivityLog::record(
            'service.assigned',
            'service',
            "Assigned {$user->name} to service activity “{$activity->title}”.",
            $activity,
            [
                'activity_id'   => $activity->id,
                'activity'      => $activity->title,
                'student_id'    => $user->id,
                'student_name'  => $user->name,
            ]
        );

        return redirect()->back()->with('success', 'Beneficiary assigned to the activity.');
    }

    /**
     * Record attendance / completion of a participation.
     */
    public function updateParticipation(Request $request, int $id): RedirectResponse
    {
        $data = $request->validate([
            'status'  => 'required|in:assigned,attended,completed,absent',
            'remarks' => 'nullable|string|max:1000',
        ]);

        $participation = ServiceParticipation::with(['activity:id,title', 'user:id,name'])->findOrFail($id);
        $participation->update([
            'status'      => $data['status'],
            'remarks'     => $data['remarks'] ?? null,
            'verified_by' => $data['status'] === 'completed' ? auth()->id() : null,
            'verified_at' => $data['status'] === 'completed' ? now() : null,
        ]);

        ActivityLog::record(
            'service.participation_updated',
            'service',
            "Marked {$participation->user?->name}'s participation in “{$participation->activity?->title}” as {$data['status']}.",
            $participation,
            [
                'activity'     => $participation->activity?->title,
                'student_name' => $participation->user?->name,
                'status'       => $data['status'],
                'remarks'      => $data['remarks'] ?? null,
            ]
        );

        return redirect()->back()->with('success', 'Participation updated.');
    }

    /**
     * Remove a participant from an activity.
     */
    public function removeParticipation(int $id): RedirectResponse
    {
        $participation = ServiceParticipation::with(['activity:id,title', 'user:id,name'])->findOrFail($id);
        $activityTitle = $participation->activity?->title;
        $studentName   = $participation->user?->name;

        $participation->delete();

        ActivityLog::record(
            'service.participant_removed',
            'service',
            "Removed {$studentName} from service activity “{$activityTitle}”.",
            null,
            [
                'activity'     => $activityTitle,
                'student_name' => $studentName,
            ]
        );

        return redirect()->back()->with('success', 'Participant removed.');
    }

    private function beneficiaryQuery()
    {
        return User::query()
            ->where('role', 'student')
            ->whereHas('applications', fn ($q) => $q->where('status', 'approved'));
    }

    private function nameOf(User $user): string
    {
        $profile = $user->applicantProfile;

        return $profile
            ? trim(implode(' ', array_filter([$profile->given_name, $profile->middle_name, $profile->last_name])))
            : $user->name;
    }
}
