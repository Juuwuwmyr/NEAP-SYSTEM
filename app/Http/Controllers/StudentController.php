<?php

namespace App\Http\Controllers;

use App\Models\Announcement;
use App\Models\ActivityLog;
use App\Models\Application;
use App\Models\ApplicantProfile;
use App\Models\EducationalBackground;
use App\Models\Setting;
use App\Support\DocumentRequirements;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class StudentController extends Controller
{
    /** Online camera-submitted requirements (see DocumentRequirements). */
    public const APPLICATION_DOCUMENT_KEYS = [
        'birth_certificate',
        'residency_cert',
        'enrollment_cert',
        'good_moral',
    ];

    /** Online requirements for semester renewal: the four above plus grades. */
    public const RENEWAL_DOCUMENT_KEYS = [
        'birth_certificate',
        'residency_cert',
        'enrollment_cert',
        'good_moral',
        'transcript',
    ];

    /**
     * Student profile page.
     */
    public function profile(): Response
    {
        $user      = auth()->user();
        $profile   = ApplicantProfile::where('user_id', $user->id)->first();
        $education = EducationalBackground::where('user_id', $user->id)->first();

        return Inertia::render('Student/Profile', [
            'profile'   => $profile,
            'education' => $education,
            'auth'      => ['user' => $user],
        ]);
    }

    /**
     * Requirements checklist page (camera-based online submission).
     */
    public function requirements(): Response
    {
        $user = auth()->user();
        $application = Application::where('user_id', $user->id)
            ->with([
                'documents.versions',
                'documents.verifications.verifier',
                'documents.assessments',
                'documentRequests.requester',
            ])
            ->latest()
            ->first();

        $renewal = $application?->application_type === 'renewal';
        $online = DocumentRequirements::onlineFor($renewal);
        $documents = $application?->documents?->keyBy('document_type') ?? collect();

        $requirements = [];
        $submitted = 0;
        $verified = 0;

        foreach ($online as $type => $meta) {
            $doc = $documents->get($type);
            $assessment = $doc?->assessments?->first();

            $canSubmit = ! $doc || ! $doc->file_path
                || in_array($doc->document_status, ['for_correction', 'rejected'], true);

            if ($doc?->file_path) {
                $submitted++;
            }
            if ($doc?->document_status === 'verified') {
                $verified++;
            }

            $requirements[] = [
                'key' => $type,
                'label' => $meta['label'],
                'short' => $meta['short'],
                'description' => $meta['description'],
                'instructions' => $meta['instructions'],
                'document' => $doc ? [
                    'id' => $doc->id,
                    'status' => $doc->document_status,
                    'camera_security_status' => $doc->camera_security_status,
                    'authenticity_assessment' => $doc->authenticity_assessment,
                    'image_quality_status' => $doc->image_quality_status,
                    'duplicate_status' => $doc->duplicate_status,
                    'submitted_at' => $doc->submitted_at?->toIso8601String(),
                    'verified_at' => $doc->verified_at?->toIso8601String(),
                    'remarks' => $doc->remarks,
                    'current_version' => $doc->current_version,
                    'file_url' => $doc->file_path ? route('documents.file', $doc->id) : null,
                    'can_submit' => $canSubmit,
                    'locked' => $doc->file_path && ! $canSubmit,
                    'version_count' => $doc->versions->count(),
                    'verifications' => $doc->verifications->map(fn ($verification) => [
                        'status' => $verification->verification_status,
                        'remarks' => $verification->verification_remarks,
                        'date' => $verification->verification_date?->toIso8601String(),
                        'verifier' => $verification->verifier?->name,
                    ])->values()->all(),
                    'assessment' => $assessment ? [
                        'camera_security_status' => $assessment->camera_security_status,
                        'authenticity_assessment' => $assessment->authenticity_assessment,
                        'image_quality_status' => $assessment->image_quality_status,
                        'duplicate_status' => $assessment->duplicate_status,
                        'ocr_status' => $assessment->ocr_status,
                        'detected_indicators' => $assessment->detected_indicators ?? [],
                        'assessment_method' => $assessment->assessment_method,
                        'confidence_score' => $assessment->confidence_score,
                        'assessment_date' => $assessment->assessment_date?->toIso8601String(),
                    ] : null,
                ] : null,
            ];
        }

        $physical = collect(DocumentRequirements::PHYSICAL)
            ->map(fn (string $label, string $key) => ['key' => $key, 'label' => $label])
            ->values()
            ->all();

        return Inertia::render('Student/Requirements', [
            'application' => $application ? [
                'id' => $application->id,
                'reference_no' => $application->reference_no,
                'application_type' => $application->application_type,
                'status' => $application->status,
                'school_year' => $application->school_year,
                'semester' => $application->semester,
            ] : null,
            'requirements' => $requirements,
            'physical' => $physical,
            'requests' => $application?->documentRequests?->values() ?? [],
            'progress' => [
                'total' => count($requirements),
                'submitted' => $submitted,
                'verified' => $verified,
            ],
            'auth' => ['user' => $user],
        ]);
    }

    /**
     * Application tracking page.
     */
    public function tracking(): Response
    {
        $user        = auth()->user();
        $application = Application::where('user_id', $user->id)
            ->with(['documents', 'documentRequests'])
            ->latest()
            ->first();

        $requiredTypes = ($application && $application->application_type === 'renewal')
            ? self::RENEWAL_DOCUMENT_KEYS
            : self::APPLICATION_DOCUMENT_KEYS;

        $requiredDocs = ($application?->documents ?? collect())->whereIn('document_type', $requiredTypes);

        $documentsSummary = [
            'on_file'       => $requiredDocs
                ->filter(fn ($doc) => ($doc->received_at || $doc->file_path) && $doc->verification_status !== 'invalid')
                ->count(),
            'verified'      => $requiredDocs->where('verification_status', 'verified')->count(),
            'total'         => count($requiredTypes),
            'open_requests' => $application?->documentRequests?->where('status', 'requested')->count() ?? 0,
        ];

        return Inertia::render('Student/Tracking', [
            'application'      => $application,
            'documents_summary' => $documentsSummary,
            'auth'             => ['user' => $user],
        ]);
    }

    /**
     * Semester renewal page.
     */
    public function renewal(): Response
    {
        $user          = auth()->user();
        $application   = Application::where('user_id', $user->id)
                            ->latest()
                            ->first();
        $isBeneficiary = Application::where('user_id', $user->id)
                            ->where('status', 'approved')
                            ->exists();
        $education     = EducationalBackground::where('user_id', $user->id)->first();

        return Inertia::render('Student/Renewal', [
            'application'   => $application,
            'education'     => $education,
            'isBeneficiary' => $isBeneficiary,
            'auth'          => ['user' => $user],
        ]);
    }

    /**
     * Submit a semester renewal application.
     */
    public function submitRenewal(Request $request): RedirectResponse
    {
        $user = auth()->user();

        $isBeneficiary = Application::where('user_id', $user->id)
            ->where('status', 'approved')
            ->exists();

        if (! $isBeneficiary) {
            return redirect()->route('student.renewal')->with('error', 'Semester renewal is only available to approved NEAP scholars.');
        }

        $request->validate([
            'school_year'          => 'required|string|max:20',
            'semester'             => 'required|in:1st Semester,2nd Semester,Summer',
            'school_name'          => 'required|string|max:200',
            'year_level'           => 'required|string|max:50',
            'gwa'                  => 'nullable|string|max:50',
            'declaration_name'     => 'required|string|max:191',
            'declaration_accepted' => 'accepted',
        ]);

        $application = Application::create([
            'user_id'               => $user->id,
            'application_type'      => 'renewal',
            'school_year'           => $request->input('school_year'),
            'semester'              => $request->input('semester'),
            'status'                => 'submitted',
            'declaration_name'      => $request->input('declaration_name'),
            'declaration_accepted'  => true,
            'declaration_signed_at' => now(),
            'submitted_at'          => now(),
        ]);

        EducationalBackground::updateOrCreate(
            ['user_id' => $user->id],
            array_filter([
                'school_name'       => $request->input('school_name'),
                'year_level'        => $request->input('year_level'),
                'academic_standing' => $request->input('gwa'),
            ], fn ($value) => $value !== null && $value !== '')
        );

        ActivityLog::record(
            'application.renewal_submitted',
            'application',
            "Submitted a semester renewal for {$application->school_year} {$application->semester} ({$application->reference_no}).",
            $application,
            [
                'reference_no' => $application->reference_no,
                'school_year'  => $application->school_year,
                'semester'     => $application->semester,
            ]
        );

        return redirect()->route('student.tracking')
            ->with('success', 'Your semester renewal has been submitted. Bring your updated requirements to the NEAP Office for face-to-face submission.');
    }

    /**
     * Benefits page.
     */
    public function benefits(): Response
    {
        $user        = auth()->user();
        $application = Application::where('user_id', $user->id)
            ->latest()
            ->first();
        $profile     = ApplicantProfile::where('user_id', $user->id)->first();

        return Inertia::render('Student/Benefits', [
            'application' => $application,
            'profile'     => $profile,
            'benefits'    => [
                'college'       => (float) Setting::get('college_benefit'),
                'shs'           => (float) Setting::get('shs_benefit'),
                'academic_year' => Setting::get('academic_year'),
            ],
            'auth'        => ['user' => $user],
        ]);
    }

    /**
     * Service obligations page.
     */
    public function obligations(): Response
    {
        $user        = auth()->user();
        $application = Application::where('user_id', $user->id)
            ->latest()
            ->first();

        return Inertia::render('Student/Obligations', [
            'application' => $application,
            'auth'        => ['user' => $user],
        ]);
    }

    /**
     * Notifications page.
     */
    public function notifications(): Response
    {
        $user = auth()->user();

        return Inertia::render('Student/Notifications', [
            'announcements' => Announcement::published()
                ->latest('published_at')
                ->limit(30)
                ->get(['id', 'title', 'body', 'category', 'published_at']),
            'auth' => ['user' => $user],
        ]);
    }

    /**
     * Digital affidavit page.
     */
    public function affidavit(): Response
    {
        $user        = auth()->user();
        $application = Application::where('user_id', $user->id)
            ->latest()
            ->first();
        $profile     = ApplicantProfile::where('user_id', $user->id)->first();
        $education   = EducationalBackground::where('user_id', $user->id)->first();

        return Inertia::render('Student/Affidavit', [
            'application' => $application,
            'profile'     => $profile,
            'education'   => $education,
            'auth'        => ['user' => $user],
        ]);
    }

    /**
     * Account settings page.
     */
    public function settings(): Response
    {
        $user = auth()->user();

        return Inertia::render('Student/Settings', [
            'auth' => ['user' => $user],
        ]);
    }
}
