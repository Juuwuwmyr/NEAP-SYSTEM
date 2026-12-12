<?php

namespace App\Http\Controllers;

use App\Models\Application;
use App\Models\ScholarshipRelease;
use App\Models\User;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class StaffReportController extends Controller
{
    public const REPORTS = [
        'applicants'    => 'List of Applicants',
        'approved'      => 'Approved Applicants',
        'rejected'      => 'Rejected Applicants',
        'beneficiaries' => 'Active Beneficiaries',
        'renewals'      => 'Semester Renewal Report',
        'releases'      => 'Educational Assistance Releases',
    ];

    public const COLUMNS = [
        'applicants' => [
            'reference_no' => 'Reference No.',
            'student'      => 'Student',
            'email'        => 'Email',
            'barangay'     => 'Barangay',
            'school'       => 'School',
            'type'         => 'Application Type',
            'school_year'  => 'School Year',
            'semester'     => 'Semester',
            'status'       => 'Status',
            'submitted_at' => 'Submitted',
        ],
        'approved' => [
            'reference_no' => 'Reference No.',
            'student'      => 'Student',
            'email'        => 'Email',
            'barangay'     => 'Barangay',
            'school'       => 'School',
            'school_year'  => 'School Year',
            'semester'     => 'Semester',
            'approved_at'  => 'Approved',
        ],
        'rejected' => [
            'reference_no' => 'Reference No.',
            'student'      => 'Student',
            'email'        => 'Email',
            'barangay'     => 'Barangay',
            'school'       => 'School',
            'school_year'  => 'School Year',
            'semester'     => 'Semester',
            'reviewed_at'  => 'Reviewed',
            'remarks'      => 'Remarks',
        ],
        'beneficiaries' => [
            'student'        => 'Student',
            'email'          => 'Email',
            'barangay'       => 'Barangay',
            'school'         => 'School',
            'year_level'     => 'Year Level',
            'approved_at'    => 'Approved',
            'latest_status'  => 'Latest Status',
            'renewals'       => 'Renewals',
            'released_total' => 'Released Total',
        ],
        'renewals' => [
            'reference_no' => 'Reference No.',
            'student'      => 'Student',
            'school'       => 'School',
            'school_year'  => 'School Year',
            'semester'     => 'Semester',
            'status'       => 'Status',
            'submitted_at' => 'Submitted',
        ],
        'releases' => [
            'release_date' => 'Release Date',
            'student'      => 'Student',
            'barangay'     => 'Barangay',
            'school_year'  => 'School Year',
            'semester'     => 'Semester',
            'amount'       => 'Amount',
            'status'       => 'Status',
            'notes'        => 'Notes',
        ],
    ];

    public function index(Request $request): Response
    {
        $type = $request->input('type', 'applicants');
        if (! array_key_exists($type, self::REPORTS)) {
            $type = 'applicants';
        }

        $report = $this->buildReport($type, $request);

        return Inertia::render('Staff/Reports/Index', [
            'type'      => $type,
            'reports'   => self::REPORTS,
            'columns'   => self::COLUMNS[$type],
            'rows'      => $report['rows'],
            'summary'   => $report['summary'],
            'filters'   => $request->only('type', 'school_year', 'semester', 'status', 'search'),
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $type = $request->input('type', 'applicants');
        if (! array_key_exists($type, self::REPORTS)) {
            $type = 'applicants';
        }

        $report  = $this->buildReport($type, $request);
        $columns = self::COLUMNS[$type];
        $filename = 'neap-'.str_replace('_', '-', $type).'-'.now()->format('Ymd-His').'.csv';

        return response()->streamDownload(function () use ($columns, $report) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, array_values($columns));

            foreach ($report['rows'] as $row) {
                fputcsv($out, array_map(fn ($key) => $row[$key] ?? '', array_keys($columns)));
            }

            fclose($out);
        }, $filename, ['Content-Type' => 'text/csv']);
    }

    /**
     * @return array{rows: array<int, array<string, mixed>>, summary: array<string, mixed>}
     */
    private function buildReport(string $type, Request $request): array
    {
        if ($type === 'beneficiaries') {
            return $this->beneficiaryReport();
        }

        if ($type === 'releases') {
            return $this->releaseReport($request);
        }

        return $this->applicationReport($type, $request);
    }

    private function applicationReport(string $type, Request $request): array
    {
        $query = Application::with('user.applicantProfile', 'user.educationalBackground');

        if ($type === 'approved') {
            $query->where('status', 'approved');
        } elseif ($type === 'rejected') {
            $query->where('status', 'rejected');
        } else {
            if ($request->filled('status')) {
                $query->where('status', $request->input('status'));
            }
        }

        if ($type === 'renewals') {
            $query->where('application_type', 'renewal');
        }

        if ($request->filled('school_year')) {
            $query->where('school_year', $request->input('school_year'));
        }

        if ($request->filled('semester')) {
            $query->where('semester', $request->input('semester'));
        }

        if ($request->filled('search')) {
            $search = $request->input('search');
            $query->where(function ($q) use ($search) {
                $q->where('reference_no', 'like', "%{$search}%")
                  ->orWhereHas('user', function ($userQuery) use ($search) {
                      $userQuery->where('name', 'like', "%{$search}%")
                                ->orWhere('email', 'like', "%{$search}%")
                                ->orWhereHas('applicantProfile', function ($profileQuery) use ($search) {
                                    $profileQuery->where('last_name', 'like', "%{$search}%")
                                                 ->orWhere('given_name', 'like', "%{$search}%");
                                });
                  });
            });
        }

        $applications = $query->latest('submitted_at')->latest('id')->get();

        $rows = $applications->map(function (Application $app) {
            $profile = $app->user?->applicantProfile;

            return [
                'reference_no' => $app->reference_no,
                'student'      => $profile
                    ? trim(implode(' ', array_filter([$profile->given_name, $profile->middle_name, $profile->last_name])))
                    : ($app->user?->name ?? '—'),
                'email'        => $app->user?->email,
                'barangay'     => $profile->barangay ?? null,
                'school'       => $app->user?->educationalBackground->school_name ?? null,
                'type'         => $app->application_type === 'renewal' ? 'Renewal' : 'New',
                'school_year'  => $app->school_year,
                'semester'     => $app->semester,
                'status'       => $app->status,
                'submitted_at' => $this->date($app->submitted_at),
                'approved_at'  => $this->date($app->reviewed_at ?? $app->submitted_at),
                'reviewed_at'  => $this->date($app->reviewed_at),
                'remarks'      => $app->remarks,
            ];
        })->values()->all();

        return [
            'rows'    => $rows,
            'summary' => ['count' => count($rows)],
        ];
    }

    private function beneficiaryReport(): array
    {
        $users = User::query()
            ->where('role', 'student')
            ->whereHas('applications', fn ($q) => $q->where('status', 'approved'))
            ->with(['applicantProfile', 'educationalBackground', 'applications', 'scholarshipReleases'])
            ->get();

        $rows = $users->map(function (User $user) {
            $profile = $user->applicantProfile;
            $approved = $user->applications->firstWhere('status', 'approved');
            $latest   = $user->applications->sortByDesc('created_at')->first();

            return [
                'student'        => $profile
                    ? trim(implode(' ', array_filter([$profile->given_name, $profile->middle_name, $profile->last_name])))
                    : $user->name,
                'email'          => $user->email,
                'barangay'       => $profile->barangay ?? null,
                'school'         => $user->educationalBackground->school_name ?? null,
                'year_level'     => $user->educationalBackground->year_level ?? null,
                'approved_at'    => $this->date($approved?->reviewed_at ?? $approved?->submitted_at),
                'latest_status'  => $latest?->status,
                'renewals'       => $user->applications->where('application_type', 'renewal')->count(),
                'released_total' => number_format((float) $user->scholarshipReleases->whereIn('status', ['released', 'claimed'])->sum('amount'), 2),
            ];
        })->sortBy('student')->values()->all();

        return [
            'rows'    => $rows,
            'summary' => ['count' => count($rows)],
        ];
    }

    private function releaseReport(Request $request): array
    {
        $query = ScholarshipRelease::with(['user.applicantProfile', 'user.educationalBackground']);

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
                  ->orWhere('email', 'like', "%{$search}%");
            });
        }

        $releases = $query->orderByDesc('release_date')->orderByDesc('id')->get();

        $rows = $releases->map(function (ScholarshipRelease $release) {
            $profile = $release->user?->applicantProfile;

            return [
                'release_date' => $this->date($release->release_date),
                'student'      => $profile
                    ? trim(implode(' ', array_filter([$profile->given_name, $profile->middle_name, $profile->last_name])))
                    : ($release->user?->name ?? '—'),
                'barangay'     => $profile->barangay ?? null,
                'school_year'  => $release->school_year,
                'semester'     => $release->semester,
                'amount'       => number_format((float) $release->amount, 2),
                'status'       => $release->status,
                'notes'        => $release->notes,
            ];
        })->values()->all();

        return [
            'rows'    => $rows,
            'summary' => [
                'count'  => count($rows),
                'amount' => number_format((float) $releases->whereIn('status', ['released', 'claimed'])->sum('amount'), 2),
            ],
        ];
    }

    private function date($value): ?string
    {
        return $value ? $value->format('Y-m-d') : null;
    }
}
