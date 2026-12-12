<?php

namespace App\Http\Controllers;

use App\Models\Application;
use App\Models\ApplicantProfile;
use App\Models\EducationalBackground;
use Inertia\Inertia;
use Inertia\Response;

class StudentController extends Controller
{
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
     * Requirements checklist page.
     */
    public function requirements(): Response
    {
        $user        = auth()->user();
        $application = Application::where('user_id', $user->id)
            ->with('documents')
            ->latest()
            ->first();

        return Inertia::render('Student/Requirements', [
            'application' => $application,
            'documents'   => $application?->documents ?? collect(),
            'auth'        => ['user' => $user],
        ]);
    }

    /**
     * Application tracking page.
     */
    public function tracking(): Response
    {
        $user        = auth()->user();
        $application = Application::where('user_id', $user->id)
            ->latest()
            ->first();

        return Inertia::render('Student/Tracking', [
            'application' => $application,
            'auth'        => ['user' => $user],
        ]);
    }

    /**
     * Semester renewal page.
     */
    public function renewal(): Response
    {
        $user        = auth()->user();
        $application = Application::where('user_id', $user->id)
            ->latest()
            ->first();

        return Inertia::render('Student/Renewal', [
            'application' => $application,
            'auth'        => ['user' => $user],
        ]);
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

        return Inertia::render('Student/Affidavit', [
            'application' => $application,
            'profile'     => $profile,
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
