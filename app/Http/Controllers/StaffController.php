<?php

namespace App\Http\Controllers;

use App\Models\Application;
use App\Models\ActivityLog;
use App\Models\ApplicationDocument;
use App\Models\DocumentRequest;
use App\Models\ScholarshipRelease;
use App\Models\ServiceActivity;
use App\Models\Setting;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class StaffController extends Controller
{
    /**
     * Document types accepted by the application form.
     */
    public const DOCUMENT_TYPES = [
        'application_form',
        'affidavit',
        'birth_certificate',
        'residency_cert',
        'parent_id',
        'enrollment_cert',
        'good_moral',
        'transcript',
        'photo',
        'others',
    ];

    /**
     * Documentary requirements for a first-time (new) application.
     */
    public const APPLICATION_DOCUMENT_TYPES = [
        'application_form',
        'affidavit',
        'photo',
        'parent_id',
        'birth_certificate',
        'residency_cert',
        'enrollment_cert',
        'good_moral',
    ];

    /**
     * Documentary requirements for a semester renewal.
     */
    public const RENEWAL_DOCUMENT_TYPES = [
        'application_form',
        'birth_certificate',
        'residency_cert',
        'enrollment_cert',
        'good_moral',
        'transcript',
    ];

    /**
     * Staff dashboard — application counts plus operational summaries.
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

        $beneficiaries = User::query()
            ->where('role', 'student')
            ->whereHas('applications', fn ($q) => $q->where('status', 'approved'))
            ->count();

        $pendingDocuments = ApplicationDocument::where('verification_status', 'pending')
            ->whereHas('application', fn ($q) => $q->whereIn('status', ['submitted', 'under_review']))
            ->count();

        $openRequests = DocumentRequest::where('status', 'requested')->count();

        $upcomingActivities = ServiceActivity::whereIn('status', ['planned', 'ongoing'])
            ->withCount('participations')
            ->orderBy('activity_date')
            ->limit(5)
            ->get();

        $releases = ScholarshipRelease::query()
            ->selectRaw('status, count(*) as total, coalesce(sum(amount),0) as amount')
            ->groupBy('status')
            ->get();

        $recentReleases = ScholarshipRelease::with(['user.applicantProfile'])
            ->latest()
            ->limit(5)
            ->get();

        return Inertia::render('Staff/Dashboard', [
            'counts'            => $counts,
            'recentApplications' => $recentApplications,
            'summary'           => [
                'beneficiaries'   => $beneficiaries,
                'pendingDocuments' => $pendingDocuments,
                'openRequests'    => $openRequests,
                'releases'        => $releases,
                'released_total'  => (float) ScholarshipRelease::whereIn('status', ['released', 'claimed'])->sum('amount'),
                'renewal_pending' => Application::where('application_type', 'renewal')
                    ->whereIn('status', ['submitted', 'under_review'])
                    ->count(),
                'deadline'        => Setting::get('application_deadline'),
                'academic_year'   => Setting::get('academic_year'),
                'semester'        => Setting::get('semester'),
            ],
            'upcomingActivities' => $upcomingActivities,
            'recentReleases'     => $recentReleases,
        ]);
    }

    /**
     * Paginated, filterable list of applications.
     */
    public function applications(Request $request): Response
    {
        $query = Application::with('user.applicantProfile')
            ->withCount([
                'documents',
                'documents as verified_documents_count' => fn ($q) => $q->where('verification_status', 'verified'),
            ])
            ->latest();

        if ($request->filled('status')) {
            $query->where('status', $request->input('status'));
        }

        if ($request->filled('type')) {
            $query->where('application_type', $request->input('type'));
        }

        if ($request->filled('search')) {
            $search = $request->input('search');
            $query->where(function ($q) use ($search) {
                $q->where('reference_no', 'like', "%{$search}%")
                  ->orWhereHas('user', function ($userQuery) use ($search) {
                      $userQuery->where('name', 'like', "%{$search}%")
                                ->orWhere('email', 'like', "%{$search}%");
                  })
                  ->orWhereHas('user.applicantProfile', function ($profileQuery) use ($search) {
                      $profileQuery->where('last_name', 'like', "%{$search}%")
                                   ->orWhere('given_name', 'like', "%{$search}%");
                  });
            });
        }

        $applications = $query->paginate(15)->withQueryString();

        return Inertia::render('Staff/Applications', [
            'applications' => $applications,
            'filters'      => $request->only('status', 'search', 'type'),
            'counts'       => Application::selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status'),
        ]);
    }

    /**
     * Full application detail including documents, guardian and evaluation.
     */
    public function show(int $id): Response
    {
        $application = Application::with([
            'user',
            'user.applicantProfile',
            'user.educationalBackground',
            'user.familyBackground',
            'user.parentsGuardians',
            'documents.receiver',
            'documentRequests.requester',
            'evaluator',
            'reviewer',
        ])->findOrFail($id);

        $user = $application->user;

        $requiredTypes = $application->application_type === 'renewal'
            ? self::RENEWAL_DOCUMENT_TYPES
            : self::APPLICATION_DOCUMENT_TYPES;

        return Inertia::render('Staff/ApplicationDetail', [
            'application' => $application,
            'profile'     => $user?->applicantProfile,
            'education'   => $user?->educationalBackground,
            'family'      => $user?->familyBackground,
            'guardian'    => $user?->parentsGuardians?->first(),
            'documents'   => $application->documents,
            'requests'    => $application->documentRequests,
            'required_document_types' => $requiredTypes,
        ]);
    }

    /**
     * Accept a submitted application for evaluation.
     */
    public function accept(int $id): RedirectResponse
    {
        $application = Application::findOrFail($id);

        if (! in_array($application->status, ['submitted', 'incomplete'], true)) {
            return redirect()->back()->with('error', 'Only submitted applications can be accepted for evaluation.');
        }

        $application->update([
            'status'      => 'under_review',
            'reviewed_by' => auth()->id(),
            'reviewed_at' => now(),
        ]);

        ActivityLog::record(
            'application.accepted',
            'application',
            "Accepted application {$application->reference_no} for evaluation.",
            $application,
            ['reference_no' => $application->reference_no, 'status' => 'under_review']
        );

        return redirect()->back()->with('success', "Application {$application->reference_no} accepted for evaluation.");
    }

    /**
     * Update the status and optional remarks of an application.
     */
    public function updateStatus(Request $request, int $id): RedirectResponse
    {
        $data = $request->validate([
            'status'  => 'required|string|in:draft,submitted,under_review,approved,rejected,incomplete',
            'remarks' => 'nullable|string',
        ]);

        $application = Application::findOrFail($id);
        $previousStatus = $application->status;

        $application->update([
            'status'      => $data['status'],
            'remarks'     => $data['remarks'] ?? $application->remarks,
            'reviewed_by' => auth()->id(),
            'reviewed_at' => now(),
        ]);

        $label = fn (string $status) => ucfirst(str_replace('_', ' ', $status));

        ActivityLog::record(
            'application.status_updated',
            'application',
            "Set application {$application->reference_no} status from {$label($previousStatus)} to {$label($data['status'])}.",
            $application,
            [
                'reference_no' => $application->reference_no,
                'from'         => $previousStatus,
                'to'           => $data['status'],
                'remarks'      => $data['remarks'] ?? null,
            ]
        );

        return redirect()->back()->with('success', 'Application status updated.');
    }

    /**
     * Record the eligibility evaluation and recommendation.
     */
    public function evaluate(Request $request, int $id): RedirectResponse
    {
        $data = $request->validate([
            'eligibility'              => 'required|in:pending,eligible,ineligible',
            'evaluation_remarks'       => 'nullable|string',
            'recommended_for_approval' => 'boolean',
            'forward_to_head'          => 'boolean',
        ]);

        $application = Application::findOrFail($id);

        $application->update([
            'eligibility'              => $data['eligibility'],
            'evaluation_remarks'       => $data['evaluation_remarks'] ?? null,
            'recommended_for_approval' => (bool) ($data['recommended_for_approval'] ?? false),
            'forwarded_to_head'        => (bool) ($data['forward_to_head'] ?? false) ?: $application->forwarded_to_head,
            'forwarded_at'             => ($data['forward_to_head'] ?? false) ? now() : $application->forwarded_at,
            'evaluated_by'             => auth()->id(),
            'evaluated_at'             => now(),
        ]);

        if ($application->status === 'submitted') {
            $application->update(['status' => 'under_review']);
        }

        ActivityLog::record(
            'application.evaluated',
            'application',
            "Saved evaluation for {$application->reference_no}: {$data['eligibility']}".
                ((bool) ($data['recommended_for_approval'] ?? false) ? ', recommended for approval' : '').
                ((bool) ($data['forward_to_head'] ?? false) ? ', forwarded to the NEAP Head' : '').'.',
            $application,
            [
                'reference_no'             => $application->reference_no,
                'eligibility'              => $data['eligibility'],
                'recommended_for_approval' => (bool) ($data['recommended_for_approval'] ?? false),
                'forward_to_head'          => (bool) ($data['forward_to_head'] ?? false),
            ]
        );

        return redirect()->back()->with('success', 'Evaluation saved.');
    }

    /**
     * Forward a recommended application to the NEAP Head.
     */
    public function forward(int $id): RedirectResponse
    {
        $application = Application::findOrFail($id);

        if (! $application->recommended_for_approval) {
            return redirect()->back()->with('error', 'Only recommended applications can be forwarded to the NEAP Head.');
        }

        $application->update([
            'forwarded_to_head' => true,
            'forwarded_at'      => now(),
        ]);

        ActivityLog::record(
            'application.forwarded',
            'application',
            "Forwarded application {$application->reference_no} to the NEAP Head for final approval.",
            $application,
            ['reference_no' => $application->reference_no]
        );

        return redirect()->back()->with('success', 'Application forwarded to the NEAP Head for final approval.');
    }

    /**
     * Record a physical document received at the NEAP Office (face-to-face).
     */
    public function receiveDocument(Request $request, int $id): RedirectResponse
    {
        $data = $request->validate([
            'document_type' => 'required|string|in:'.implode(',', self::DOCUMENT_TYPES),
            'remarks'       => 'nullable|string|max:1000',
        ]);

        $application = Application::findOrFail($id);

        $document = ApplicationDocument::firstOrNew([
            'application_id' => $application->id,
            'document_type'  => $data['document_type'],
        ]);

        // Camera submissions keep their own review flow (versions, hashes, audit).
        if ($document->exists && ($document->submission_type === 'camera' || $document->sha256_hash)) {
            return redirect()->back()->with(
                'error',
                'This document was captured with the camera. Review it from the Document Verification queue.'
            );
        }

        if (! $document->exists) {
            $document->verification_status = 'pending';
            $document->is_verified         = false;
            $document->remarks             = $data['remarks'] ?? null;
        }

        $document->submission_type = $document->file_path ? 'upload' : 'f2f';
        $document->received_at     = $document->received_at ?? now();
        $document->received_by     = auth()->id();
        $document->save();

        // The requirement is now on file — close any open request for it.
        DocumentRequest::where('application_id', $application->id)
            ->where('document_type', $data['document_type'])
            ->where('status', 'requested')
            ->update(['status' => 'submitted']);

        $documentLabel = ucfirst(str_replace('_', ' ', $data['document_type']));

        ActivityLog::record(
            'document.received',
            'documents',
            "Recorded {$documentLabel} as received at the NEAP Office for {$application->reference_no}.",
            $application,
            [
                'reference_no'  => $application->reference_no,
                'document_type' => $data['document_type'],
                'remarks'       => $data['remarks'] ?? null,
            ]
        );

        return redirect()->back()->with('success', 'Document recorded as received at the NEAP Office.');
    }

    /**
     * Mark a document verified / invalid, with optional remarks.
     */
    public function updateDocument(Request $request, int $id): RedirectResponse
    {
        $data = $request->validate([
            'verification_status' => 'required|in:pending,verified,invalid',
            'remarks'             => 'nullable|string|max:1000',
        ]);

        $document = ApplicationDocument::findOrFail($id);

        if ($document->submission_type === 'camera' || $document->sha256_hash) {
            return redirect()->back()->with(
                'error',
                'Camera-submitted documents must be verified from the Document Verification queue so the version history and audit trail stay intact.'
            );
        }

        // Any document verified by staff is considered physically received.
        $document->update([
            'verification_status' => $data['verification_status'],
            'is_verified'         => $data['verification_status'] === 'verified',
            'remarks'             => $data['remarks'] ?? null,
            'received_at'         => $document->received_at ?? now(),
            'received_by'         => $document->received_by ?? auth()->id(),
            'verified_by'         => auth()->id(),
            'verified_at'         => now(),
        ]);

        if ($data['verification_status'] === 'verified') {
            DocumentRequest::where('application_id', $document->application_id)
                ->where('document_type', $document->document_type)
                ->where('status', 'requested')
                ->update(['status' => 'resolved', 'resolved_at' => now()]);
        }

        $document->loadMissing('application');

        $documentLabel = ucfirst(str_replace('_', ' ', $document->document_type));
        $statusLabel   = ucfirst($data['verification_status']);
        $reference     = $document->application?->reference_no;

        ActivityLog::record(
            'document.status_updated',
            'documents',
            "Marked {$documentLabel} as {$statusLabel}".
                ($reference ? " for {$reference}" : '').'.',
            $document,
            [
                'reference_no'        => $reference,
                'document_type'       => $document->document_type,
                'verification_status' => $data['verification_status'],
                'remarks'             => $data['remarks'] ?? null,
            ]
        );

        return redirect()->back()->with('success', 'Document verification updated.');
    }

    /**
     * Request a missing or corrected document from the applicant.
     */
    public function requestDocument(Request $request, int $id): RedirectResponse
    {
        $data = $request->validate([
            'document_type' => 'required|string|in:'.implode(',', self::DOCUMENT_TYPES),
            'message'       => 'nullable|string|max:1000',
        ]);

        $application = Application::findOrFail($id);

        DocumentRequest::create([
            'application_id' => $application->id,
            'document_type'  => $data['document_type'],
            'message'        => $data['message'] ?? null,
            'status'         => 'requested',
            'requested_by'   => auth()->id(),
        ]);

        $documentLabel = ucfirst(str_replace('_', ' ', $data['document_type']));

        ActivityLog::record(
            'document.requested',
            'documents',
            "Requested {$documentLabel} for {$application->reference_no}.",
            $application,
            [
                'reference_no'  => $application->reference_no,
                'document_type' => $data['document_type'],
                'message'       => $data['message'] ?? null,
            ]
        );

        return redirect()->back()->with('success', 'Document request sent to the applicant.');
    }

    /**
     * Resolve an open document request.
     */
    public function resolveRequest(int $id): RedirectResponse
    {
        $documentRequest = DocumentRequest::findOrFail($id);
        $documentRequest->update([
            'status'      => 'resolved',
            'resolved_at' => now(),
        ]);

        $documentRequest->loadMissing('application');

        $documentLabel = ucfirst(str_replace('_', ' ', $documentRequest->document_type));

        ActivityLog::record(
            'document.request_resolved',
            'documents',
            "Resolved the {$documentLabel} request".
                ($documentRequest->application?->reference_no ? " for {$documentRequest->application->reference_no}" : '').'.',
            $documentRequest,
            [
                'reference_no'  => $documentRequest->application?->reference_no,
                'document_type' => $documentRequest->document_type,
            ]
        );

        return redirect()->back()->with('success', 'Document request marked as resolved.');
    }
}
