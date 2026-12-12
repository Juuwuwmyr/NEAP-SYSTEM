<?php

use App\Http\Controllers\AdminController;
use App\Http\Controllers\ApplicationController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\StaffController;
use App\Http\Controllers\StudentController;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;

Route::get('/', function () {
    return Inertia::render('Home', [
        'auth' => ['user' => auth()->user()],
    ]);
});

// ── Student application routes ────────────────────────────────────────────────
Route::middleware(['auth', 'role:student'])->group(function () {
    Route::get('/apply', [ApplicationController::class, 'index'])->name('apply.index');
    Route::post('/apply/profile', [ApplicationController::class, 'saveProfile'])->name('apply.profile');
    Route::post('/apply/education', [ApplicationController::class, 'saveEducation'])->name('apply.education');
    Route::post('/apply/family', [ApplicationController::class, 'saveFamily'])->name('apply.family');
    Route::post('/apply/essay', [ApplicationController::class, 'saveEssay'])->name('apply.essay');
    Route::post('/apply/documents', [ApplicationController::class, 'saveDocuments'])->name('apply.documents');
    Route::post('/apply/submit', [ApplicationController::class, 'submit'])->name('apply.submit');
    Route::get('/apply/print', [ApplicationController::class, 'printForm'])->name('apply.print');

    Route::get('/dashboard', [ApplicationController::class, 'studentDashboard'])->name('dashboard');

    Route::get('/student/profile',       [StudentController::class, 'profile'])->name('student.profile');
    Route::get('/student/requirements',  [StudentController::class, 'requirements'])->name('student.requirements');
    Route::get('/student/tracking',      [StudentController::class, 'tracking'])->name('student.tracking');
    Route::get('/student/renewal',       [StudentController::class, 'renewal'])->name('student.renewal');
    Route::get('/student/benefits',      [StudentController::class, 'benefits'])->name('student.benefits');
    Route::get('/student/obligations',   [StudentController::class, 'obligations'])->name('student.obligations');
    Route::get('/student/notifications', [StudentController::class, 'notifications'])->name('student.notifications');
    Route::get('/student/affidavit',     [StudentController::class, 'affidavit'])->name('student.affidavit');
    Route::get('/student/settings',      [StudentController::class, 'settings'])->name('student.settings');
});

// ── Staff routes ──────────────────────────────────────────────────────────────
Route::middleware(['auth', 'role:staff,admin'])->prefix('staff')->group(function () {
    Route::get('/dashboard', [StaffController::class, 'dashboard'])->name('staff.dashboard');
    Route::get('/applications', [StaffController::class, 'applications'])->name('staff.applications');
    Route::get('/applications/{id}', [StaffController::class, 'show'])->name('staff.application.show');
    Route::patch('/applications/{id}/status', [StaffController::class, 'updateStatus'])->name('staff.application.status');
    Route::patch('/documents/{id}/verify', [StaffController::class, 'verifyDocument'])->name('staff.document.verify');
});

// ── Admin routes ──────────────────────────────────────────────────────────────
Route::middleware(['auth', 'role:admin'])->prefix('admin')->group(function () {
    Route::get('/dashboard', [AdminController::class, 'dashboard'])->name('admin.dashboard');
});

// ── Profile management ────────────────────────────────────────────────────────
Route::middleware('auth')->group(function () {
    Route::get('/profile', [ProfileController::class, 'edit'])->name('profile.edit');
    Route::patch('/profile', [ProfileController::class, 'update'])->name('profile.update');
    Route::delete('/profile', [ProfileController::class, 'destroy'])->name('profile.destroy');
});

require __DIR__.'/auth.php';
