<?php

namespace App\Http\Controllers;

use App\Models\Application;
use App\Models\ApplicationDocument;
use App\Models\ApplicantProfile;
use App\Models\EducationalBackground;
use App\Models\FamilyBackground;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Inertia\Inertia;
use Inertia\Response;

class ApplicationController extends Controller
{
    /**
     * Load the user's application and all related data.
     */
    public function index(Request $request): Response
    {
        $user = auth()->user();

        $application = Application::where('user_id', $user->id)->with('documents')->latest()->first();
        $profile     = ApplicantProfile::where('user_id', $user->id)->first();
        $education   = EducationalBackground::where('user_id', $user->id)->first();
        $family      = FamilyBackground::where('user_id', $user->id)->first();

        // Use step from URL query param if present, otherwise auto-resolve
        $step = $request->query('step')
            ? (int) $request->query('step')
            : $this->resolveStep($profile, $education, $family, $application);

        return Inertia::render('Apply/Index', [
            'application' => $application,
            'profile'     => $profile,
            'education'   => $education,
            'family'      => $family,
            'currentStep' => $step,
            'auth'        => ['user' => $user],
        ]);
    }

    /**
     * Save / update the applicant profile (step 1 → 2).
     */
    public function saveProfile(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'last_name'       => 'required|string|max:100',
            'given_name'      => 'required|string|max:100',
            'middle_name'     => 'nullable|string|max:100',
            'house_no'        => 'nullable|string|max:50',
            'street_sitio'    => 'nullable|string|max:100',
            'barangay'        => 'required|string|max:100',
            'municipality'    => 'required|string|max:100',
            'province'        => 'required|string|max:100',
            'birthday'        => 'required|date',
            'age'             => 'required|integer|min:1',
            'civil_status'    => 'required|string|max:50',
            'contact_no'      => 'required|string|max:30',
            'place_of_birth'  => 'nullable|string|max:150',
            'height'          => 'nullable|numeric',
            'weight'          => 'nullable|numeric',
            'email_address'   => 'nullable|email|max:150',
            'special_skills'  => 'nullable|string',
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
            'school_name'       => 'required|string|max:200',
            'year_level'        => 'required|string|max:50',
            'school_type'       => 'required|string|max:50',
            'course_major'      => 'nullable|string|max:150',
            'academic_standing' => 'nullable|string|max:100',
        ]);

        $data['user_id'] = auth()->id();

        EducationalBackground::updateOrCreate(
            ['user_id' => auth()->id()],
            $data
        );

        return redirect()->route('apply.index', ['step' => 3]);
    }

    /**
     * Save / update family background (step 3 → 4).
     */
    public function saveFamily(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'father_name'             => 'nullable|string|max:150',
            'father_occupation'       => 'nullable|string|max:150',
            'mother_name'             => 'nullable|string|max:150',
            'mother_occupation'       => 'nullable|string|max:150',
            'contact_numbers'         => 'nullable|string|max:100',
            'address'                 => 'nullable|string|max:300',
            'household_annual_income' => 'nullable|numeric',
            'siblings'                => 'nullable|array',
            'siblings.*.name'         => 'nullable|string|max:150',
            'siblings.*.age'          => 'nullable|integer',
            'siblings.*.occupation'   => 'nullable|string|max:150',
        ]);

        $data['user_id'] = auth()->id();

        FamilyBackground::updateOrCreate(
            ['user_id' => auth()->id()],
            $data
        );

        return redirect()->route('apply.index', ['step' => 4]);
    }

    /**
     * Save / update essay and service obligation fields (step 4 → 5).
     */
    public function saveEssay(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'essay'                       => 'required|string',
            'service_obligation_willing'  => 'required|boolean',
            'service_obligation_choice'   => 'nullable|string|max:200',
        ]);

        $userId = auth()->id();

        Application::updateOrCreate(
            ['user_id' => $userId],
            $data
        );

        return redirect()->route('apply.index', ['step' => 5]);
    }

    /**
     * Store uploaded documents (step 5 → 6).
     */
    public function saveDocuments(Request $request): RedirectResponse
    {
        $request->validate([
            'documents'              => 'required|array|min:1',
            'documents.*'            => 'file|max:10240',
            'document_types'         => 'required|array',
            'document_types.*'       => 'required|string|max:100',
        ]);

        $userId      = auth()->id();
        $application = Application::firstOrCreate(['user_id' => $userId]);
        $directory   = "documents/{$userId}";

        foreach ($request->file('documents') as $index => $file) {
            $path = $file->store($directory, 'public');

            ApplicationDocument::create([
                'application_id' => $application->id,
                'document_type'  => $request->input("document_types.{$index}"),
                'file_path'      => $path,
                'file_name'      => $file->getClientOriginalName(),
                'file_size'      => $file->getSize(),
            ]);
        }

        return redirect()->route('apply.index', ['step' => 6]);
    }

    /**
     * Submit the application (step 6 → dashboard).
     */
    public function submit(Request $request): RedirectResponse
    {
        $userId = auth()->id();

        $application = Application::firstOrCreate(['user_id' => $userId]);

        // Generate reference number in NEAP-YYYY-XXXXX format using zero-padded user id
        $year         = now()->format('Y');
        $paddedUserId = str_pad($userId, 5, '0', STR_PAD_LEFT);
        $referenceNo  = "NEAP-{$year}-{$paddedUserId}";

        $application->update([
            'reference_no' => $referenceNo,
            'submitted_at' => now(),
            'status'       => 'submitted',
        ]);

        return redirect()->route('dashboard');
    }

    /**
     * Load all data for the printable form view.
     */
    public function printForm(): Response
    {
        $user = auth()->user();

        $application = Application::where('user_id', $user->id)
            ->with('documents')
            ->latest()
            ->first();

        $profile   = ApplicantProfile::where('user_id', $user->id)->first();
        $education = EducationalBackground::where('user_id', $user->id)->first();
        $family    = FamilyBackground::where('user_id', $user->id)->first();

        return Inertia::render('Apply/Print', [
            'application' => $application,
            'profile'     => $profile,
            'education'   => $education,
            'family'      => $family,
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
        if (! $application || ! $application->essay) {
            return 4;
        }
        if (! $application->documents()->exists()) {
            return 5;
        }
        return 6;
    }

    /**
     * Student dashboard — show application status, docs, etc.
     */
    public function studentDashboard(): Response
    {
        $user        = auth()->user();
        $application = Application::where('user_id', $user->id)
                            ->with('documents')
                            ->latest()
                            ->first();
        $profile     = ApplicantProfile::where('user_id', $user->id)->first();
        $documents   = $application ? $application->documents : collect();

        return Inertia::render('Dashboard', [
            'application' => $application,
            'profile'     => $profile,
            'documents'   => $documents,
            'auth'        => ['user' => $user],
            'stats'       => [
                'status'        => $application?->status ?? 'none',
                'reference_no'  => $application?->reference_no,
                'documents_count' => $application?->documents?->count() ?? 0,
                'benefit_amount'  => '₱2,500.00',
            ],
        ]);
    }
}
