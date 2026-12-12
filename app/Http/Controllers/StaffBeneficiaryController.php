<?php

namespace App\Http\Controllers;

use App\Models\Application;
use App\Models\ScholarshipRelease;
use App\Models\User;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class StaffBeneficiaryController extends Controller
{
    /**
     * Approved scholars with their scholarship standing, renewals and releases.
     */
    public function index(Request $request): Response
    {
        $search = trim((string) $request->input('search'));

        $users = User::query()
            ->where('role', 'student')
            ->whereHas('applications', fn ($q) => $q->where('status', 'approved'))
            ->with([
                'applicantProfile',
                'educationalBackground',
                'applications' => fn ($q) => $q->orderByDesc('created_at'),
                'scholarshipReleases' => fn ($q) => $q->orderByDesc('created_at'),
                'serviceParticipations',
            ])
            ->when($search !== '', function ($query) use ($search) {
                $query->where(function ($q) use ($search) {
                    $q->where('name', 'like', "%{$search}%")
                      ->orWhere('email', 'like', "%{$search}%")
                      ->orWhereHas('applicantProfile', function ($profileQuery) use ($search) {
                          $profileQuery->where('last_name', 'like', "%{$search}%")
                                       ->orWhere('given_name', 'like', "%{$search}%");
                      });
                });
            })
            ->get();

        $beneficiaries = $users->map(function (User $user) {
            $profile  = $user->applicantProfile;
            $latest   = $user->applications->first();
            $approved = $user->applications->firstWhere('status', 'approved');
            $renewals = $user->applications->where('application_type', 'renewal');

            $releases = $user->scholarshipReleases;
            $releasedTotal = $releases->whereIn('status', ['released', 'claimed'])->sum('amount');
            $lastRelease = $releases->sortByDesc('release_date')->first();

            $serviceTotal     = $user->serviceParticipations->count();
            $serviceCompleted = $user->serviceParticipations->where('status', 'completed')->count();
            $servicePending   = $serviceTotal - $serviceCompleted;

            return [
                'id'                 => $user->id,
                'name'               => $profile
                    ? trim(implode(' ', array_filter([$profile->given_name, $profile->middle_name, $profile->last_name])))
                    : $user->name,
                'email'              => $user->email,
                'contact_no'         => $profile->contact_no ?? null,
                'barangay'           => $profile->barangay ?? null,
                'municipality'       => $profile->municipality ?? null,
                'school_name'        => $user->educationalBackground->school_name ?? null,
                'year_level'         => $user->educationalBackground->year_level ?? null,
                'approved_at'        => $approved?->reviewed_at ?? $approved?->submitted_at,
                'latest_application' => $latest ? [
                    'id'           => $latest->id,
                    'status'       => $latest->status,
                    'type'         => $latest->application_type,
                    'school_year'  => $latest->school_year,
                    'semester'     => $latest->semester,
                    'submitted_at' => $latest->submitted_at,
                ] : null,
                'applications_count' => $user->applications->count(),
                'renewals_count'     => $renewals->count(),
                'renewals_pending'   => $renewals->whereIn('status', ['submitted', 'under_review'])->count(),
                'releases_total'     => (float) $releasedTotal,
                'last_release'       => $lastRelease ? [
                    'amount'       => (float) $lastRelease->amount,
                    'status'       => $lastRelease->status,
                    'release_date' => $lastRelease->release_date,
                    'school_year'  => $lastRelease->school_year,
                    'semester'     => $lastRelease->semester,
                ] : null,
                'service_total'      => $serviceTotal,
                'service_completed'  => $serviceCompleted,
                'service_pending'    => $servicePending,
                'history'            => $user->applications->map(fn (Application $app) => [
                    'id'           => $app->id,
                    'reference_no' => $app->reference_no,
                    'type'         => $app->application_type,
                    'status'       => $app->status,
                    'school_year'  => $app->school_year,
                    'semester'     => $app->semester,
                    'submitted_at' => $app->submitted_at,
                ])->values(),
            ];
        })->sortBy('name')->values();

        return Inertia::render('Staff/Beneficiaries/Index', [
            'beneficiaries' => $beneficiaries,
            'filters'       => ['search' => $search],
            'summary'       => [
                'total'           => $beneficiaries->count(),
                'pendingRenewals' => $beneficiaries->sum('renewals_pending'),
                'releasedTotal'   => (float) ScholarshipRelease::whereIn('status', ['released', 'claimed'])->sum('amount'),
                'servicePending'  => $beneficiaries->sum('service_pending'),
            ],
        ]);
    }
}
