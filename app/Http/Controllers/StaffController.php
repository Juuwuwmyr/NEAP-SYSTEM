<?php

namespace App\Http\Controllers;

use App\Models\Application;
use App\Models\ApplicationDocument;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class StaffController extends Controller
{
    /**
     * Staff dashboard — counts grouped by application status.
     */
    public function dashboard(): Response
    {
        $counts = Application::selectRaw('status, count(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        $recentApplications = Application::with('user.applicantProfile')
            ->latest()
            ->limit(10)
            ->get();

        return Inertia::render('Staff/Dashboard', [
            'counts'              => $counts,
            'recentApplications'  => $recentApplications,
        ]);
    }

    /**
     * Paginated, filterable list of applications.
     */
    public function applications(Request $request): Response
    {
        $query = Application::with('user')
            ->latest();

        if ($request->filled('status')) {
            $query->where('status', $request->input('status'));
        }

        if ($request->filled('search')) {
            $search = $request->input('search');
            $query->whereHas('user', function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                  ->orWhere('email', 'like', "%{$search}%");
            })->orWhere('reference_no', 'like', "%{$search}%");
        }

        $applications = $query->paginate(15)->withQueryString();

        return Inertia::render('Staff/Applications', [
            'applications' => $applications,
            'filters'      => $request->only('status', 'search'),
        ]);
    }

    /**
     * Full application detail including documents.
     */
    public function show(int $id): Response
    {
        $application = Application::with([
            'user',
            'user.applicantProfile',
            'user.educationalBackground',
            'user.familyBackground',
            'documents',
        ])->findOrFail($id);

        $user = $application->user;

        return Inertia::render('Staff/ApplicationDetail', [
            'application' => $application,
            'profile'     => $user?->applicantProfile,
            'education'   => $user?->educationalBackground,
            'family'      => $user?->familyBackground,
            'documents'   => $application->documents,
            'auth'        => ['user' => auth()->user()],
        ]);
    }

    /**
     * Update the status and optional remarks of an application.
     */
    public function updateStatus(Request $request, int $id): RedirectResponse
    {
        $data = $request->validate([
            'status'  => 'required|string|in:draft,submitted,under_review,approved,rejected',
            'remarks' => 'nullable|string',
        ]);

        $application = Application::findOrFail($id);
        $application->update([
            'status'      => $data['status'],
            'remarks'     => $data['remarks'] ?? $application->remarks,
            'reviewed_by' => auth()->id(),
            'reviewed_at' => now(),
        ]);

        return redirect()->back();
    }

    /**
     * Toggle verification status of a document.
     */
    public function verifyDocument(Request $request, int $id): RedirectResponse
    {
        $document = ApplicationDocument::findOrFail($id);

        $document->update([
            'is_verified' => ! $document->is_verified,
            'verified_by' => auth()->id(),
            'verified_at' => now(),
        ]);

        return redirect()->back();
    }
}
