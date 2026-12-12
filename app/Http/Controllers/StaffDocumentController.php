<?php

namespace App\Http\Controllers;

use App\Models\ActivityLog;
use App\Models\ApplicationDocument;
use App\Models\DocumentVerification;
use App\Services\DocumentAssessmentService;
use App\Support\DocumentRequirements;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class StaffDocumentController extends Controller
{
    public function __construct(private readonly DocumentAssessmentService $assessment)
    {
    }

    /**
     * Verification queue for camera-submitted requirements.
     */
    public function index(Request $request): Response
    {
        $search = trim((string) $request->query('search', ''));
        $security = (string) $request->query('security', '');
        $authenticity = (string) $request->query('authenticity', '');
        $verification = (string) $request->query('verification', '');
        $type = (string) $request->query('type', '');

        $query = ApplicationDocument::query()
            ->whereNotNull('file_path')
            ->where('submission_type', 'camera')
            ->with([
                'application.user.applicantProfile',
                'assessments' => fn ($q) => $q->limit(1),
            ])
            ->when($search !== '', function ($q) use ($search) {
                $q->where(function ($inner) use ($search) {
                    $inner->whereHas('application.user', fn ($u) => $u
                        ->where('name', 'like', "%{$search}%")
                        ->orWhere('email', 'like', "%{$search}%"))
                        ->orWhereHas('application', fn ($a) => $a->where('reference_no', 'like', "%{$search}%"));
                });
            })
            ->when(array_key_exists($security, self::SECURITY_LABELS), fn ($q) => $q->where('camera_security_status', $security))
            ->when(array_key_exists($authenticity, self::AUTHENTICITY_LABELS), fn ($q) => $q->where('authenticity_assessment', $authenticity))
            ->when($type !== '' && DocumentRequirements::isOnline($type), fn ($q) => $q->where('document_type', $type))
            ->when($verification === 'pending', fn ($q) => $q->whereIn('document_status', ['submitted', 'under_verification']))
            ->when(in_array($verification, ['verified', 'for_correction', 'rejected'], true), fn ($q) => $q->where('document_status', $verification));

        $stats = [
            'total' => (clone $query)->count(),
            'pending' => (clone $query)->whereIn('document_status', ['submitted', 'under_verification'])->count(),
            'secure' => (clone $query)->where('camera_security_status', 'secure_capture')->count(),
            'review' => (clone $query)->where('camera_security_status', 'review_required')->count(),
            'suspicious' => (clone $query)->where('camera_security_status', 'suspicious')->count(),
        ];

        $documents = $query->latest('submitted_at')
            ->paginate(15)
            ->withQueryString()
            ->through(fn (ApplicationDocument $doc) => $this->summary($doc));

        return Inertia::render('Staff/Documents/Index', [
            'documents' => $documents,
            'filters' => compact('search', 'security', 'authenticity', 'verification', 'type'),
            'stats' => $stats,
            'document_types' => collect(DocumentRequirements::ONLINE)
                ->map(fn ($meta, $key) => ['key' => $key, 'label' => $meta['short']])
                ->values(),
            'labels' => $this->labels(),
        ]);
    }

    /**
     * Full review panel for one submitted document.
     */
    public function show(int $id): Response
    {
        $document = ApplicationDocument::with([
            'application.user.applicantProfile',
            'application.user.educationalBackground',
            'versions.captureSession',
            'verifications.verifier',
            'assessments',
            'ocrResults',
            'captureSession',
        ])->findOrFail($id);

        $duplicates = $document->sha256_hash
            ? $this->assessment->findDuplicateMatches($document->sha256_hash, $document->id, (int) $document->application?->user_id)
            : [];

        return Inertia::render('Staff/Documents/Show', [
            'document' => $this->detail($document),
            'duplicates' => $duplicates,
            'labels' => $this->labels(),
        ]);
    }

    public function verify(Request $request, int $id): RedirectResponse
    {
        $data = $request->validate([
            'remarks' => ['nullable', 'string', 'max:2000'],
        ]);

        $document = ApplicationDocument::with('versions')->findOrFail($id);
        $version = $document->versions->sortByDesc('version_number')->first();

        $document->update([
            'document_status' => 'verified',
            'verification_status' => 'verified',
            'is_verified' => true,
            'verified_by' => auth()->id(),
            'verified_at' => now(),
            'remarks' => $data['remarks'] ?? null,
        ]);

        $version?->update(['version_status' => 'verified']);

        DocumentVerification::create([
            'document_id' => $document->id,
            'version_id' => $version?->id,
            'verified_by' => auth()->id(),
            'verification_status' => 'verified',
            'verification_remarks' => $data['remarks'] ?? null,
            'verification_date' => now(),
        ]);

        ActivityLog::record(
            'document.verified',
            'documents',
            "Verified {$document->document_type} for application #{$document->application_id}.",
            $document,
            [
                'document_type' => $document->document_type,
                'version' => $document->current_version,
                'verification_status' => 'verified',
                'remarks' => $data['remarks'] ?? null,
            ]
        );

        return redirect()->back()->with('success', 'Document marked as verified.');
    }

    public function decision(Request $request, int $id): RedirectResponse
    {
        $data = $request->validate([
            'decision' => ['required', 'in:recapture,new_document,investigation,reject'],
            'remarks' => ['required', 'string', 'max:2000'],
        ]);

        $document = ApplicationDocument::with('versions')->findOrFail($id);
        $version = $document->versions->sortByDesc('version_number')->first();

        $map = [
            'recapture' => [
                'document_status' => 'for_correction',
                'verification_status' => 'invalid',
                'version_status' => 'for_correction',
                'verification' => 'for_correction',
            ],
            'new_document' => [
                'document_status' => 'for_correction',
                'verification_status' => 'invalid',
                'version_status' => 'for_correction',
                'verification' => 'for_correction',
            ],
            'investigation' => [
                'document_status' => 'under_verification',
                'verification_status' => 'pending',
                'version_status' => 'submitted',
                'verification' => 'investigation',
            ],
            'reject' => [
                'document_status' => 'rejected',
                'verification_status' => 'invalid',
                'version_status' => 'rejected',
                'verification' => 'rejected',
            ],
        ];

        $outcome = $map[$data['decision']];

        $document->update([
            'document_status' => $outcome['document_status'],
            'verification_status' => $outcome['verification_status'],
            'is_verified' => false,
            'verified_by' => null,
            'verified_at' => null,
            'remarks' => $data['remarks'],
            'locked_at' => in_array($outcome['document_status'], ['for_correction', 'rejected'], true) ? null : $document->locked_at,
        ]);

        $version?->update(['version_status' => $outcome['version_status']]);

        DocumentVerification::create([
            'document_id' => $document->id,
            'version_id' => $version?->id,
            'verified_by' => auth()->id(),
            'verification_status' => $outcome['verification'],
            'verification_remarks' => $data['remarks'],
            'verification_date' => now(),
        ]);

        ActivityLog::record(
            'document.'.$outcome['verification'],
            'documents',
            ucfirst(str_replace('_', ' ', $data['decision']))." requested for {$document->document_type}.",
            $document,
            [
                'document_type' => $document->document_type,
                'version' => $document->current_version,
                'decision' => $data['decision'],
                'remarks' => $data['remarks'],
            ]
        );

        return redirect()->back()->with('success', 'Document decision recorded.');
    }

    private const SECURITY_LABELS = [
        'secure_capture' => 'SECURE CAPTURE',
        'review_required' => 'REVIEW REQUIRED',
        'suspicious' => 'SUSPICIOUS',
        'camera_verification_unavailable' => 'CAMERA VERIFICATION UNAVAILABLE',
    ];

    private const AUTHENTICITY_LABELS = [
        'no_significant_indicators' => 'NO SIGNIFICANT INDICATORS DETECTED',
        'review_required' => 'REVIEW REQUIRED',
        'possible_manipulation' => 'POSSIBLE MANIPULATION DETECTED',
        'assessment_unavailable' => 'ASSESSMENT UNAVAILABLE',
    ];

    private function labels(): array
    {
        return [
            'security' => self::SECURITY_LABELS,
            'authenticity' => self::AUTHENTICITY_LABELS,
            'verification' => [
                'submitted' => 'PENDING VERIFICATION',
                'under_verification' => 'PENDING VERIFICATION',
                'verified' => 'VERIFIED BY NEAP STAFF',
                'for_correction' => 'FOR CORRECTION',
                'rejected' => 'REJECTED',
            ],
            'quality' => [
                'passed' => 'Passed',
                'review_required' => 'Review required',
                'failed' => 'Failed',
                'unavailable' => 'Unavailable',
            ],
            'duplicate' => [
                'none' => 'No identical file found',
                'possible_duplicate' => 'Possible duplicate hash',
                'unavailable' => 'Unavailable',
            ],
        ];
    }

    private function summary(ApplicationDocument $doc): array
    {
        $student = $doc->application?->user;
        $profile = $student?->applicantProfile;
        $assessment = $doc->assessments->first();

        return [
            'id' => $doc->id,
            'document_type' => $doc->document_type,
            'document_label' => DocumentRequirements::label($doc->document_type),
            'status' => $doc->document_status,
            'version' => $doc->current_version,
            'submitted_at' => $doc->submitted_at?->toIso8601String(),
            'camera_security_status' => $doc->camera_security_status,
            'authenticity_assessment' => $doc->authenticity_assessment,
            'image_quality_status' => $doc->image_quality_status,
            'duplicate_status' => $doc->duplicate_status,
            'student' => [
                'name' => $student?->name,
                'email' => $student?->email,
                'student_id_no' => $student?->student_id_no,
                'profile_name' => $profile ? trim(implode(' ', array_filter([$profile->given_name, $profile->middle_name, $profile->last_name]))) : null,
            ],
            'reference_no' => $doc->application?->reference_no,
            'assessment_method' => $assessment?->assessment_method,
            'indicators' => $assessment?->detected_indicators ?? [],
            'file_url' => route('documents.file', $doc->id),
        ];
    }

    private function detail(ApplicationDocument $document): array
    {
        $student = $document->application?->user;
        $profile = $student?->applicantProfile;

        return [
            'id' => $document->id,
            'document_type' => $document->document_type,
            'document_label' => DocumentRequirements::label($document->document_type),
            'status' => $document->document_status,
            'verification_status' => $document->verification_status,
            'version' => $document->current_version,
            'file_url' => $document->file_path ? route('documents.file', $document->id) : null,
            'file_type' => $document->file_type,
            'file_size' => $document->file_size,
            'sha256_hash' => $document->sha256_hash,
            'submitted_at' => $document->submitted_at?->toIso8601String(),
            'verified_at' => $document->verified_at?->toIso8601String(),
            'remarks' => $document->remarks,
            'camera_security_status' => $document->camera_security_status,
            'authenticity_assessment' => $document->authenticity_assessment,
            'image_quality_status' => $document->image_quality_status,
            'duplicate_status' => $document->duplicate_status,
            'application' => [
                'id' => $document->application?->id,
                'reference_no' => $document->application?->reference_no,
                'application_type' => $document->application?->application_type,
                'school_year' => $document->application?->school_year,
                'semester' => $document->application?->semester,
            ],
            'student' => [
                'id' => $student?->id,
                'name' => $student?->name,
                'email' => $student?->email,
                'student_id_no' => $student?->student_id_no,
                'profile_name' => $profile ? trim(implode(' ', array_filter([$profile->given_name, $profile->middle_name, $profile->last_name]))) : null,
                'barangay' => $profile?->barangay,
                'municipality' => $profile?->municipality,
                'birthday' => $profile?->birthday?->toDateString(),
                'place_of_birth' => $profile?->place_of_birth,
                'school' => $student?->educationalBackground?->school_name,
                'course' => $student?->educationalBackground?->course,
            ],
            'capture_session' => $document->captureSession ? [
                'token' => $document->captureSession->token,
                'started_at' => $document->captureSession->capture_started_at?->toIso8601String(),
                'submitted_at' => $document->captureSession->capture_submitted_at?->toIso8601String(),
                'device_information' => $document->captureSession->device_information,
                'integrity_check_results' => $document->captureSession->integrity_check_results,
                'ip_address' => $document->captureSession->ip_address,
            ] : null,
            'assessment' => ($assessment = $document->assessments->first()) ? [
                'camera_security_status' => $assessment->camera_security_status,
                'authenticity_assessment' => $assessment->authenticity_assessment,
                'manipulation_risk_level' => $assessment->manipulation_risk_level,
                'image_quality_status' => $assessment->image_quality_status,
                'ocr_status' => $assessment->ocr_status,
                'duplicate_status' => $assessment->duplicate_status,
                'detected_indicators' => $assessment->detected_indicators ?? [],
                'assessment_method' => $assessment->assessment_method,
                'confidence_score' => $assessment->confidence_score,
                'assessment_date' => $assessment->assessment_date?->toIso8601String(),
            ] : null,
            'ocr' => ($ocr = $document->ocrResults->first()) ? [
                'ocr_status' => $ocr->ocr_status,
                'extracted_text' => $ocr->extracted_text,
                'extracted_fields' => $ocr->extracted_fields,
                'mismatch_results' => $ocr->mismatch_results,
                'ocr_confidence' => $ocr->ocr_confidence,
                'processed_at' => $ocr->processed_at?->toIso8601String(),
            ] : null,
            'versions' => $document->versions->map(fn ($version) => [
                'id' => $version->id,
                'version_number' => $version->version_number,
                'status' => $version->version_status,
                'original_filename' => $version->original_filename,
                'sha256_hash' => $version->sha256_hash,
                'file_url' => route('documents.file', ['document' => $document->id, 'version' => $version->id]),
                'uploaded_at' => $version->uploaded_at?->toIso8601String(),
                'capture_session_token' => $version->captureSession?->token,
            ])->values()->all(),
            'verifications' => $document->verifications->map(fn ($verification) => [
                'status' => $verification->verification_status,
                'remarks' => $verification->verification_remarks,
                'date' => $verification->verification_date?->toIso8601String(),
                'verifier' => $verification->verifier?->name,
            ])->values()->all(),
        ];
    }
}
