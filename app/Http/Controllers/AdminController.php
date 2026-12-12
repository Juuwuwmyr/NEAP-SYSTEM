<?php

namespace App\Http\Controllers;

use App\Models\Application;
use App\Models\User;
use Inertia\Inertia;
use Inertia\Response;

class AdminController extends Controller
{
    /**
     * Admin dashboard — application counts by status + user counts by role.
     */
    public function dashboard(): Response
    {
        $applicationCounts = Application::selectRaw('status, count(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        $userCounts = User::selectRaw('role, count(*) as total')
            ->groupBy('role')
            ->pluck('total', 'role');

        $recentApplications = Application::with('user.applicantProfile')
            ->latest()
            ->limit(10)
            ->get();

        return Inertia::render('Admin/Dashboard', [
            'applicationCounts'  => $applicationCounts,
            'userCounts'         => $userCounts,
            'recentApplications' => $recentApplications,
        ]);
    }
}
