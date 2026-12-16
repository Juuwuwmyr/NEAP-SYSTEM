<?php

namespace App\Http\Controllers;

use App\Models\Application;
use App\Models\ActivityLog;
use App\Models\ApplicantProfile;
use App\Models\EducationalBackground;
use App\Models\FamilyBackground;
use App\Models\ParentsGuardian;
use App\Models\Setting;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class ApplicationController extends Controller
{
    /** Documentary requirement keys shared with the frontend. */
    public const DOCUMENT_KEYS = [
        'application_form',
        'affidavit',
        'birth_certificate',
        'residency_cert',
        'parent_id',
        'enrollment_cert',
        'good_moral',
        'transcript',
    ];

    /**
     * Load the user's application and all related data.
     */
    public function index(Request $request): Response|RedirectResponse
    {
        $user = auth()->user();

        $latestNew = Application::where('user_id', $user->id)
            ->where('application_type', 'new')
            ->with('documents')
            ->latest()
            ->first();

        // A pending application can no longer be edited.
        if ($latestNew && in_array($latestNew->status, ['submitted', 'under_review'], true)) {
            return redirect()->route('student.tracking')
                ->with('error', 'Your NEAP application has already been submitted. Visit Application Tracking to view its status.');
        }

        // Approved scholars may only file a new application after the admin
        // opens re-application for the next semester.
        if (! $this->mayStartApplication($user->id)) {
            return redirect()->route('dashboard')
                ->with('error', 'Applications for the next semester are not open yet. NEAP will announce when approved scholars can apply again.');
        }

        // An approved application is kept as history. NEAP has no renewal form:
        // the next semester starts a fresh, complete application.
        $application = $latestNew && $latestNew->status !== 'approved' ? $latestNew : null;

        $profile     = ApplicantProfile::where('user_id', $user->id)->first();
        $education   = EducationalBackground::where('user_id', $user->id)->first();
        $family      = FamilyBackground::where('user_id', $user->id)->first();
        $guardian    = ParentsGuardian::where('user_id', $user->id)->first();

        // Use step from URL query param if present, otherwise auto-resolve
        $step = $request->query('step')
            ? (int) $request->query('step')
            : $this->resolveStep($profile, $education, $family, $application);

        return Inertia::render('Apply/Index', [
            'application' => $application,
            'profile'     => $profile,
            'education'   => $education,
            'family'      => $family,
            'guardian'    => $guardian,
            'currentStep' => $step,
            'auth'        => ['user' => $user],
        ]);
    }

    /**
     * Save / update the applicant profile (step 1 → 2).
     */
    public function saveProfile(Request $request): RedirectResponse
    {
        $name = '/^[A-Za-z\x{00D1}\x{00F1}][A-Za-z\x{00D1}\x{00F1}.\' -]*$/u';

        $data = $request->validate([
            'last_name'       => ['required', 'string', 'max:100', "regex:$name"],
            'given_name'      => ['required', 'string', 'max:100', "regex:$name"],
            'middle_name'     => ['nullable', 'string', 'max:100', "regex:$name"],
            'house_no'        => 'nullable|string|max:50',
            'street_sitio'    => 'nullable|string|max:100',
            'barangay'        => 'required|string|max:100',
            'municipality'    => 'required|string|max:100',
            'province'        => 'required|string|max:100',
            'birthday'        => 'required|date|before:today',
            'age'             => 'required|integer|min:10|max:100',
            'civil_status'    => 'required|in:single,married,widowed,others',
            'contact_no'      => 'required|regex:/^09\d{9}$/',
            'place_of_birth'  => 'nullable|string|max:150',
            'height'          => 'nullable|numeric|between:100,250',
            'weight'          => 'nullable|numeric|between:25,250',
            'email_address'   => 'nullable|email|max:150',
            'special_skills'  => 'nullable|string|max:160',
            'photo'           => 'nullable|file|image|max:5120',
        ]);

        // Handle photo upload
        if ($request->hasFile('photo')) {
            $data['photo'] = $request->file('photo')->store(
                'photos/' . auth()->id(), 'public'
            );
        } else {
            unset($data['photo']);
        }

        $data['user_id'] = auth()->id();

        ApplicantProfile::updateOrCreate(
            ['user_id' => auth()->id()],
            $data
        );

        return redirect()->route('apply.index', ['step' => 2]);
    }

    /**
     * Save / update educational background (step 2 → 3).
     */
    public function saveEducation(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'school_name'       => ['required', 'string', 'max:200', 'regex:/^[A-Za-z\x{00D1}\x{00F1}0-9.,&\'()#\-\/ ]{3,200}$/u'],
            'year_level'        => 'required|in:1st Year,2nd Year,3rd Year,4th Year,5th Year',
            'school_type'       => 'required|in:Public,Private',
            'course_major'      => ['nullable', 'string', 'max:150', 'regex:/^[A-Za-z\x{00D1}\x{00F1}0-9.,&\'()#\-\/ ]*$/u'],
            'academic_standing' => ['nullable', 'string', 'max:100', 'regex:/^[A-Za-z\x{00D1}\x{00F1}0-9.,&\'()#\-\/ ]*$/u'],
        ]);

        $data['user_id'] = auth()->id();

        EducationalBackground::updateOrCreate(
            ['user_id' => auth()->id()],
            $data
        );

        return redirect()->route('apply.index', ['step' => 3]);
    }

    /**
     * Save / update family background (step 4 → 5).
     */
    public function saveFamily(Request $request): RedirectResponse
    {
        $name = '/^[A-Za-z\x{00D1}\x{00F1}][A-Za-z\x{00D1}\x{00F1}.\' -]*$/u';

        $data = $request->validate([
            'father_name'             => ['nullable', 'string', 'max:150', "regex:$name"],
            'father_occupation'       => ['nullable', 'string', 'max:150', "regex:$name"],
            'mother_name'             => ['nullable', 'string', 'max:150', "regex:$name"],
            'mother_occupation'       => ['nullable', 'string', 'max:150', "regex:$name"],
            'contact_numbers'         => 'nullable|string|max:100|regex:/^[0-9, ]*$/',
            'address'                 => 'nullable|string|max:300',
            'household_annual_income' => 'nullable|numeric|min:0|max:99999999',
            'siblings'                => 'nullable|array|max:4',
            'siblings.*.name'         => ['nullable', 'string', 'max:150', "regex:$name"],
            'siblings.*.age'          => 'nullable|integer|min:0|max:99',
            'siblings.*.grade_school' => 'nullable|string|max:150',
            'siblings.*.occupation'   => 'nullable|string|max:150',
            'guardian_name'           => ['nullable', 'string', 'max:150', "regex:$name"],
            'guardian_relationship'   => ['nullable', 'string', 'max:100', "regex:$name"],
            'guardian_occupation'     => ['nullable', 'string', 'max:150', "regex:$name"],
            'guardian_signature'      => ['nullable', 'string', 'max:150', "regex:$name"],
            'guardian_contact_no'     => 'nullable|regex:/^09\d{9}$/',
            'guardian_address'        => 'nullable|string|max:300',
        ]);

        // Parent's / Guardian's Information block of the NEAP form.
        $guardian = [
            'name'         => $data['guardian_name'] ?? null,
            'relationship' => $data['guardian_relationship'] ?? null,
            'occupation'   => $data['guardian_occupation'] ?? null,
            'signature'    => $data['guardian_signature'] ?? null,
            'contact_no'   => $data['guardian_contact_no'] ?? null,
            'address'      => $data['guardian_address'] ?? null,
        ];

        $data = collect($data)->except([
            'guardian_name',
            'guardian_relationship',
            'guardian_occupation',
            'guardian_signature',
            'guardian_contact_no',
            'guardian_address',
        ])->all();

        $data['user_id'] = auth()->id();

        FamilyBackground::updateOrCreate(
            ['user_id' => auth()->id()],
            $data
        );

        if (collect($guardian)->filter(fn ($value) => filled($value))->isNotEmpty()) {
            ParentsGuardian::updateOrCreate(
                ['user_id' => auth()->id()],
                $guardian
            );
        }

        return redirect()->route('apply.index', ['step' => 4]);
    }

    /**
     * Continue past the documentary requirements step (step 4 → 5).
     *
     * Certificate requirements are captured with the live camera from
     * My Requirements; the application form, affidavit and guardian ID are
     * submitted face-to-face. Nothing is uploaded from this wizard step.
     */
    public function saveDocuments(): RedirectResponse
    {
        return redirect()->route('apply.index', ['step' => 5]);
    }

    /**
     * Save the applicant's declaration and service obligation (step 5 → 6).
     */
    public function saveDeclaration(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'declaration_name'            => ['required', 'string', 'max:191', 'regex:/^[A-Za-z\x{00D1}\x{00F1}][A-Za-z\x{00D1}\x{00F1}.\' -]*$/u'],
            'declaration_accepted'        => 'accepted',
            'service_obligation_willing'  => 'required|boolean',
            'service_obligation_choice'   => 'nullable|string|max:200',
        ]);

        if (! $this->mayStartApplication(auth()->id())) {
            return redirect()->route('dashboard')
                ->with('error', 'Applications for the next semester are not open yet. NEAP will announce when approved scholars can apply again.');
        }

        $application = $this->newApplicationFor(auth()->id());

        $application->fill([
            'declaration_name'           => $data['declaration_name'],
            'declaration_accepted'       => true,
            'declaration_signed_at'      => now(),
            'service_obligation_willing' => $data['service_obligation_willing'],
            'service_obligation_choice'  => $data['service_obligation_willing'] ? ($data['service_obligation_choice'] ?: null) : null,
        ])->save();

        return redirect()->route('apply.index', ['step' => 6]);
    }

    /**
     * Submit the application (step 6 → dashboard).
     */
    public function submit(Request $request): RedirectResponse
    {
        $userId      = auth()->id();

        $pending = Application::where('user_id', $userId)
            ->where('application_type', 'new')
            ->whereIn('status', ['submitted', 'under_review'])
            ->exists();

        if ($pending) {
            return redirect()->route('student.tracking')
                ->with('error', 'Your NEAP application is already submitted. Visit Application Tracking to view its status.');
        }

        if (! $this->mayStartApplication($userId)) {
            return redirect()->route('dashboard')
                ->with('error', 'Applications for the next semester are not open yet. NEAP will announce when approved scholars can apply again.');
        }

        $application = $this->newApplicationFor($userId);

        if (in_array($application->status, ['submitted', 'under_review', 'approved'], true)) {
            return redirect()->route('student.tracking')
                ->with('error', 'This application has already been submitted.');
        }

        if (! $application->declaration_accepted) {
            return redirect()
                ->route('apply.index', ['step' => 5])
                ->withErrors(['declaration_accepted' => 'Please sign the applicant\'s declaration before submitting.']);
        }

        $application->fill([
            'application_type' => 'new',
            'submitted_at'     => now(),
            'status'           => 'submitted',
        ])->save();

        ActivityLog::record(
            'application.submitted',
            'application',
            "Submitted new scholarship application {$application->reference_no}.",
            $application,
            [
                'reference_no'     => $application->reference_no,
                'application_type' => 'new',
            ]
        );

        return redirect()->route('dashboard')
            ->with('success', 'Your NEAP scholarship application has been submitted.');
    }

    /**
     * Load all data for the printable form view.
     */
    public function printForm(): Response
    {
        $user = auth()->user();

        $application = Application::where('user_id', $user->id)
            ->where('application_type', 'new')
            ->with('documents')
            ->latest()
            ->first();

        $profile   = ApplicantProfile::where('user_id', $user->id)->first();
        $education = EducationalBackground::where('user_id', $user->id)->first();
        $family    = FamilyBackground::where('user_id', $user->id)->first();
        $guardian  = ParentsGuardian::where('user_id', $user->id)->first();

        return Inertia::render('Apply/Print', [
            'application' => $application,
            'profile'     => $profile,
            'education'   => $education,
            'family'      => $family,
            'guardian'    => $guardian,
        ]);
    }

    // -------------------------------------------------------------------------

    /**
     * Determine the current step based on what data already exists.
     */
    private function resolveStep(
        ?ApplicantProfile      $profile,
        ?EducationalBackground $education,
        ?FamilyBackground      $family,
        ?Application           $application
    ): int {
        if (! $profile) {
            return 1;
        }
        if (! $education) {
            return 2;
        }
        if (! $family) {
            return 3;
        }
        if (! $application || ! $application->declaration_accepted) {
            return 5;
        }
        return 6;
    }

    /**
     * The latest editable first-time application, created on demand.
     *
     * An approved application is history and is never reused — a returning
     * scholar files a complete new application for the next semester.
     */
    private function newApplicationFor(int $userId): Application
    {
        $latest = Application::where('user_id', $userId)
                ->where('application_type', 'new')
                ->latest()
                ->first();

        if ($latest && in_array($latest->status, ['draft', 'incomplete', 'rejected'], true)) {
            return $latest;
        }

        return new Application(['user_id' => $userId, 'application_type' => 'new']);
    }

    /**
     * Whether the student may start or continue an application right now.
     *
     * Approved scholars may only file a new application once the admin opens
     * re-application for the next semester (admin setting reapplication_open).
     */
    private function mayStartApplication(int $userId): bool
    {
        $latest = Application::where('user_id', $userId)
            ->where('application_type', 'new')
            ->latest()
            ->first();

        if ($latest && in_array($latest->status, ['draft', 'incomplete', 'rejected'], true)) {
            return true;
        }

        $approved = Application::where('user_id', $userId)
            ->where('status', 'approved')
            ->exists();

        if (! $approved) {
            return true;
        }

        return Setting::get('reapplication_open') === '1';
    }

    /**
     * Student dashboard — show application status, docs, etc.
     */
    public function studentDashboard(): Response
    {
        $user           = auth()->user();
        $application    = Application::where('user_id', $user->id)
                            ->with('documents')
                            ->latest()
                            ->first();
        $newApplication = Application::where('user_id', $user->id)
                            ->where('application_type', 'new')
                            ->latest()
                            ->first();
        $profile        = ApplicantProfile::where('user_id', $user->id)->first();
        $education      = EducationalBackground::where('user_id', $user->id)->first();
        $family         = FamilyBackground::where('user_id', $user->id)->first();
        $documents      = $application ? $application->documents : collect();
        $isBeneficiary  = Application::where('user_id', $user->id)
                            ->where('status', 'approved')
                            ->exists();

        // An approved application no longer counts toward the current form:
        // returning scholars submit a brand-new complete application.
        $activeNew = $newApplication && in_array($newApplication->status, ['draft', 'incomplete', 'rejected', 'submitted', 'under_review'], true)
            ? $newApplication
            : null;

        // Approved scholars can only file a new application after the admin
        // opens re-application for the next period. While closed, the approved
        // application is shown as complete.
        $reapplyOpen    = Setting::get('reapplication_open') === '1';
        $approvedLocked = $isBeneficiary && ! $reapplyOpen;

        $steps = [
            ['number' => 1, 'label' => 'Personal Information',                 'done' => (bool) $profile],
            ['number' => 2, 'label' => 'Educational Background',               'done' => (bool) $education],
            ['number' => 3, 'label' => 'Family & Financial Background',        'done' => (bool) $family],
            ['number' => 4, 'label' => 'Documentary Requirements',             'done' => (bool) $family],
            ['number' => 5, 'label' => "Applicant's Declaration",              'done' => (bool) $activeNew?->declaration_accepted],
            ['number' => 6, 'label' => 'Review & Submit Application',          'done' => in_array($activeNew?->status, ['submitted', 'under_review', 'rejected', 'incomplete'], true)],
        ];

        if ($approvedLocked) {
            $steps = array_map(fn ($step) => ['done' => true] + $step, $steps);
        }

        $next         = collect($steps)->first(fn ($step) => ! $step['done']);
        $currentStep  = $next['number'] ?? 6;

        return Inertia::render('Dashboard', [
            'application'    => $application,
            'newApplication' => $newApplication,
            'profile'        => $profile,
            'education'      => $education,
            'family'         => $family,
            'documents'      => $documents,
            'isBeneficiary'  => $isBeneficiary,
            'steps'          => $steps,
            'auth'           => ['user' => $user],
            'stats'          => [
                'status'           => $application?->status ?? 'none',
                'application_type' => $application?->application_type ?? 'new',
                'reference_no'     => $application?->reference_no,
                'documents_count'  => $documents->filter(fn ($doc) => ($doc->received_at || $doc->file_path) && $doc->verification_status !== 'invalid')->count(),
                'benefit_amount'   => '₱'.number_format((float) Setting::get('college_benefit'), 2),
                'academic_year'    => Setting::get('academic_year'),
                'semester'         => Setting::get('semester'),
                'deadline'         => Setting::get('application_deadline'),
                'current_step'     => $currentStep,
                'reapply_open'     => $reapplyOpen,
            ],
        ]);
    }
}
