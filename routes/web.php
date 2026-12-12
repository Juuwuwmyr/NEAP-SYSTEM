<?php

use App\Http\Controllers\AdminController;
use App\Http\Controllers\ApplicationController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\StaffBeneficiaryController;
use App\Http\Controllers\StaffController;
use App\Http\Controllers\StaffDocumentController;
use App\Http\Controllers\StaffReleaseController;
use App\Http\Controllers\StaffReportController;
use App\Http\Controllers\StaffServiceController;
use App\Http\Controllers\StudentController;
use App\Http\Controllers\StudentDocumentController;
use App\Models\Setting;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;

Route::get('/', function () {
    return Inertia::render('Home', [
        'auth' => ['user' => auth()->user()],
        'settings' => Setting::allWithDefaults(),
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
    Route::post('/apply/declaration', [ApplicationController::class, 'saveDeclaration'])->name('apply.declaration');
    Route::post('/apply/submit', [ApplicationController::class, 'submit'])->name('apply.submit');
    Route::get('/apply/print', [ApplicationController::class, 'printForm'])->name('apply.print');

    Route::get('/dashboard', [ApplicationController::class, 'studentDashboard'])->name('dashboard');

    Route::get('/student/profile',       [StudentController::class, 'profile'])->name('student.profile');
    Route::get('/student/requirements',  [StudentController::class, 'requirements'])->name('student.requirements');
    Route::get('/student/tracking',      [StudentController::class, 'tracking'])->name('student.tracking');
    Route::get('/student/renewal',       [StudentController::class, 'renewal'])->name('student.renewal');
    Route::post('/student/renewal',      [StudentController::class, 'submitRenewal'])->name('student.renewal.submit');
    Route::get('/student/benefits',      [StudentController::class, 'benefits'])->name('student.benefits');
    Route::get('/student/obligations',   [StudentController::class, 'obligations'])->name('student.obligations');
    Route::get('/student/notifications', [StudentController::class, 'notifications'])->name('student.notifications');
    Route::get('/student/affidavit',     [StudentController::class, 'affidavit'])->name('student.affidavit');
    Route::get('/student/settings',      [StudentController::class, 'settings'])->name('student.settings');

    // Secure camera document submission
    Route::post('/student/documents/session', [StudentDocumentController::class, 'startSession'])->name('student.documents.session');
    Route::post('/student/documents/{type}/capture', [StudentDocumentController::class, 'capture'])->name('student.documents.capture');
});

// Private document streaming (owner student or authorized staff/admin)
Route::middleware('auth')->get('/documents/{document}/file', [StudentDocumentController::class, 'file'])->name('documents.file');

// ── Staff routes ──────────────────────────────────────────────────────────────
Route::middleware(['auth', 'role:staff,admin'])->prefix('staff')->name('staff.')->group(function () {
    Route::get('/dashboard', [StaffController::class, 'dashboard'])->name('dashboard');

    // Application management & evaluation
    Route::get('/applications', [StaffController::class, 'applications'])->name('applications');
    Route::get('/applications/{id}', [StaffController::class, 'show'])->name('application.show');
    Route::patch('/applications/{id}/status', [StaffController::class, 'updateStatus'])->name('application.status');
    Route::patch('/applications/{id}/accept', [StaffController::class, 'accept'])->name('application.accept');
    Route::post('/applications/{id}/evaluate', [StaffController::class, 'evaluate'])->name('application.evaluate');
    Route::post('/applications/{id}/forward', [StaffController::class, 'forward'])->name('application.forward');

    // Requirements verification
    Route::post('/applications/{id}/documents/receive', [StaffController::class, 'receiveDocument'])->name('document.receive');
    Route::patch('/documents/{id}', [StaffController::class, 'updateDocument'])->name('document.update');
    Route::post('/applications/{id}/requests', [StaffController::class, 'requestDocument'])->name('document.request');
    Route::patch('/document-requests/{id}/resolve', [StaffController::class, 'resolveRequest'])->name('document.request.resolve');

    // Secure document verification queue
    Route::get('/documents', [StaffDocumentController::class, 'index'])->name('documents.index');
    Route::get('/documents/{id}', [StaffDocumentController::class, 'show'])->name('documents.show');
    Route::post('/documents/{id}/verify', [StaffDocumentController::class, 'verify'])->name('documents.verify');
    Route::post('/documents/{id}/decision', [StaffDocumentController::class, 'decision'])->name('documents.decision');

    // Beneficiary management
    Route::get('/beneficiaries', [StaffBeneficiaryController::class, 'index'])->name('beneficiaries');

    // Service obligation management
    Route::get('/service', [StaffServiceController::class, 'index'])->name('service.index');
    Route::post('/service', [StaffServiceController::class, 'store'])->name('service.store');
    Route::get('/service/{id}', [StaffServiceController::class, 'show'])->name('service.show');
    Route::patch('/service/{id}', [StaffServiceController::class, 'update'])->name('service.update');
    Route::post('/service/{id}/participants', [StaffServiceController::class, 'assign'])->name('service.assign');
    Route::patch('/service/participations/{id}', [StaffServiceController::class, 'updateParticipation'])->name('service.participation.update');
    Route::delete('/service/participations/{id}', [StaffServiceController::class, 'removeParticipation'])->name('service.participation.destroy');

    // Scholarship releases
    Route::get('/releases', [StaffReleaseController::class, 'index'])->name('releases.index');
    Route::post('/releases', [StaffReleaseController::class, 'store'])->name('releases.store');
    Route::patch('/releases/{id}', [StaffReleaseController::class, 'update'])->name('releases.update');

    // Reports
    Route::get('/reports', [StaffReportController::class, 'index'])->name('reports.index');
    Route::get('/reports/export', [StaffReportController::class, 'export'])->name('reports.export');
});

// ── Admin routes ──────────────────────────────────────────────────────────────
Route::middleware(['auth', 'role:admin'])->prefix('admin')->name('admin.')->group(function () {
    Route::get('/dashboard', [AdminController::class, 'dashboard'])->name('dashboard');

    // User accounts
    Route::get('/users', [AdminController::class, 'users'])->name('users');
    Route::post('/users', [AdminController::class, 'storeUser'])->name('users.store');
    Route::patch('/users/{user}', [AdminController::class, 'updateUser'])->name('users.update');
    Route::post('/users/{user}/toggle', [AdminController::class, 'toggleUser'])->name('users.toggle');
    Route::post('/users/{user}/password', [AdminController::class, 'resetUserPassword'])->name('users.password');
    Route::delete('/users/{user}', [AdminController::class, 'destroyUser'])->name('users.destroy');

    // Announcements
    Route::get('/announcements', [AdminController::class, 'announcements'])->name('announcements');
    Route::post('/announcements', [AdminController::class, 'storeAnnouncement'])->name('announcements.store');
    Route::patch('/announcements/{announcement}', [AdminController::class, 'updateAnnouncement'])->name('announcements.update');
    Route::post('/announcements/{announcement}/toggle', [AdminController::class, 'toggleAnnouncement'])->name('announcements.toggle');
    Route::delete('/announcements/{announcement}', [AdminController::class, 'destroyAnnouncement'])->name('announcements.destroy');

    // Scholarship settings
    Route::get('/settings', [AdminController::class, 'settings'])->name('settings');
    Route::put('/settings', [AdminController::class, 'updateSettings'])->name('settings.update');

    // Activity / audit logs
    Route::get('/activity-logs', [AdminController::class, 'activityLogs'])->name('activity-logs');
});

// ── Profile management ────────────────────────────────────────────────────────
Route::middleware('auth')->group(function () {
    Route::get('/profile', [ProfileController::class, 'edit'])->name('profile.edit');
    Route::patch('/profile', [ProfileController::class, 'update'])->name('profile.update');
    Route::delete('/profile', [ProfileController::class, 'destroy'])->name('profile.destroy');
});

require __DIR__.'/auth.php';
