<?php

namespace App\Http\Controllers;

use App\Models\ActivityLog;
use App\Models\Application;
use App\Models\ApplicationDocument;
use App\Models\DocumentCaptureSession;
use App\Models\DocumentOcrResult;
use App\Models\DocumentSecurityAssessment;
use App\Models\DocumentVersion;
use App\Services\DocumentAssessmentService;
use App\Support\DocumentRequirements;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

class StudentDocumentController extends Controller
{
    public function __construct(private readonly DocumentAssessmentService $assessment)
    {
    }

    /**
     * Start a camera capture session before the student captures a document.
     */
    public function startSession(Request $request): JsonResponse
    {
        $data = $request->validate([
            'document_type' => ['required', 'string'],
            'device_information' => ['nullable', 'string', 'max:2000'],
        ]);

        $user = $request->user();
        $application = $this->latestApplication($user->id);
        abort_unless($application, 422, 'Start your scholarship application first.');

        $renewal = $application->application_type === 'renewal';
        abort_unless(in_array($data['document_type'], DocumentRequirements::onlineKeys($renewal), true), 422, 'This document is not part of your online requirements.');

        $existing = ApplicationDocument::where('application_id', $application->id)
            ->where('document_type', $data['document_type'])
            ->first();

        if ($existing && $existing->file_path && ! in_array($existing->document_status, ['for_correction', 'rejected'], true)) {
            return response()->json([
                'message' => 'This document is already submitted and locked. Wait for NEAP Staff verification.',
            ], 423);
        }

        $device = null;
        if (! empty($data['device_information'])) {
            $decoded = json_decode($data['device_information'], true);
            $device = is_array($decoded) ? $decoded : ['raw' => Str::limit($data['device_information'], 500)];
        }

        $session = DocumentCaptureSession::create([
            'token' => Str::random(48),
            'user_id' => $user->id,
            'application_id' => $application->id,
            'document_type' => $data['document_type'],
            'status' => 'started',
            'capture_started_at' => now(),
            'device_information' => $device,
            'ip_address' => $request->ip(),
        ]);

        return response()->json([
            'token' => $session->token,
            'document_type' => $session->document_type,
            'started_at' => $session->capture_started_at->toIso8601String(),
            'expires_in_minutes' => (int) config('documents.capture_session_minutes'),
        ]);
    }

    /**
     * Receive a camera capture and run the available server checks.
     */
    public function capture(Request $request, string $type): JsonResponse|RedirectResponse
    {
        $maxKb = (int) config('documents.max_kb');

        $request->validate([
            'image' => ['required', 'file', 'max:'.$maxKb],
            'capture_session_token' => ['required', 'string', 'max:64'],
            'captured_at' => ['nullable', 'date'],
            'quality_metrics' => ['nullable', 'string', 'max:3000'],
            'device_information' => ['nullable', 'string', 'max:3000'],
        ]);

        $user = $request->user();
        $application = $this->latestApplication($user->id);
        abort_unless($application, 422, 'Start your scholarship application first.');

        $renewal = $application->application_type === 'renewal';
        abort_unless(DocumentRequirements::isOnline($type), 422, 'Unknown document type.');
        abort_unless(in_array($type, DocumentRequirements::onlineKeys($renewal), true), 422, 'This document is not part of your online requirements.');

        $session = DocumentCaptureSession::where('token', $request->input('capture_session_token'))
            ->where('user_id', $user->id)
            ->where('document_type', $type)
            ->where('status', 'started')
            ->first();

        if (! $session) {
            return $this->fail($request, 'The capture session is missing or already used. Please capture the document again.');
        }

        $limitMinutes = (int) config('documents.capture_session_minutes');
        if ($session->capture_started_at->diffInMinutes(now()) > $limitMinutes) {
            $session->update(['status' => 'expired']);
            return $this->fail($request, 'The capture session expired. Please capture the document again.');
        }

        $existing = ApplicationDocument::where('application_id', $application->id)
            ->where('document_type', $type)
            ->first();

        if ($existing && $existing->file_path && ! in_array($existing->document_status, ['for_correction', 'rejected'], true)) {
            return $this->fail($request, 'This document is locked after submission. Only NEAP Staff can request a new version.', 423);
        }

        $file = $request->file('image');
        if (! $file || ! $file->isValid()) {
            return $this->fail($request, 'The captured image could not be uploaded. Please try again.');
        }

        $binary = file_get_contents($file->getRealPath());
        if ($binary === false) {
            return $this->fail($request, 'The captured image could not be read.');
        }

        $inspection = $this->assessment->inspect($binary);
        if (! ($inspection['valid'] ?? false)) {
            return $this->fail($request, $inspection['error'] ?? 'The captured image is invalid.');
        }

        $hash = hash('sha256', $binary);
        $duplicates = $this->assessment->findDuplicateMatches($hash, $existing?->id, $user->id);

        $clientMetrics = $this->decodeJson($request->input('quality_metrics'));
        $deviceInfo = $this->decodeJson($request->input('device_information'));
        if ($deviceInfo && empty($session->device_information)) {
            $session->update(['device_information' => $deviceInfo]);
        }

        $result = $this->assessment->assess($existing ?? new ApplicationDocument(), $session, $inspection, $duplicates, $clientMetrics);

        $extension = $inspection['extension'];
        $path = sprintf(
            'applications/%d/%s/%s-%s.%s',
            $application->id,
            $type,
            now()->format('YmdHis'),
            Str::lower(Str::random(12)),
            $extension
        );

        $disk = config('documents.disk');
        $stored = Storage::disk($disk)->put($path, $binary, [
            'visibility' => 'private',
            'ContentType' => $inspection['mime'],
        ]);

        if (! $stored) {
            return $this->fail($request, 'The document could not be stored. Please try again.');
        }

        $versionNumber = ($existing?->current_version ?? 0) + 1;
        $originalName = sprintf('%s-v%d.%s', $type, $versionNumber, $extension);

        try {
            $document = DB::transaction(function () use (
                $application, $existing, $type, $path, $originalName, $inspection, $hash, $result,
                $session, $user, $versionNumber, $duplicates, $clientMetrics
            ) {
                if ($existing) {
                    DocumentVersion::where('document_id', $existing->id)
                        ->where('version_status', 'submitted')
                        ->update(['version_status' => 'superseded']);
                }

                $attributes = [
                    'application_id' => $application->id,
                    'document_type' => $type,
                    'submission_type' => 'camera',
                    'file_path' => $path,
                    'file_name' => $originalName,
                    'original_filename' => $originalName,
                    'file_type' => $inspection['mime'],
                    'file_size' => $inspection['bytes'],
                    'sha256_hash' => $hash,
                    'is_verified' => false,
                    'verification_status' => 'pending',
                    'document_status' => 'submitted',
                    'current_version' => $versionNumber,
                    'capture_session_id' => $session->id,
                    'camera_security_status' => $result['camera_security_status'],
                    'authenticity_assessment' => $result['authenticity_assessment'],
                    'image_quality_status' => $result['image_quality_status'],
                    'duplicate_status' => $result['duplicate_status'],
                    'submitted_at' => now(),
                    'locked_at' => now(),
                    'last_assessed_at' => now(),
                    'verified_by' => null,
                    'verified_at' => null,
                    'remarks' => null,
                ];

                $document = ApplicationDocument::updateOrCreate(
                    ['application_id' => $application->id, 'document_type' => $type],
                    $attributes
                );

                $version = DocumentVersion::create([
                    'document_id' => $document->id,
                    'version_number' => $versionNumber,
                    'file_path' => $path,
                    'original_filename' => $originalName,
                    'file_type' => $inspection['mime'],
                    'file_size' => $inspection['bytes'],
                    'sha256_hash' => $hash,
                    'capture_session_id' => $session->id,
                    'uploaded_by' => $user->id,
                    'uploaded_at' => now(),
                    'version_status' => 'submitted',
                ]);

                DocumentSecurityAssessment::create([
                    'document_id' => $document->id,
                    'version_id' => $version->id,
                    'capture_session_id' => $session->id,
                    'camera_security_status' => $result['camera_security_status'],
                    'authenticity_assessment' => $result['authenticity_assessment'],
                    'manipulation_risk_level' => $result['manipulation_risk_level'],
                    'image_quality_status' => $result['image_quality_status'],
                    'ocr_status' => $result['ocr_status'],
                    'duplicate_status' => $result['duplicate_status'],
                    'detected_indicators' => $result['detected_indicators'],
                    'assessment_method' => $result['assessment_method'],
                    'confidence_score' => null,
                    'assessment_date' => now(),
                ]);

                DocumentOcrResult::create([
                    'document_id' => $document->id,
                    'version_id' => $version->id,
                    'extracted_text' => null,
                    'extracted_fields' => null,
                    'mismatch_results' => null,
                    'ocr_confidence' => null,
                    'ocr_status' => 'unavailable',
                    'processed_at' => now(),
                ]);

                $session->update([
                    'status' => 'submitted',
                    'document_id' => $document->id,
                    'capture_submitted_at' => now(),
                    'integrity_check_results' => [
                        'image' => [
                            'width' => $inspection['width'],
                            'height' => $inspection['height'],
                            'mime' => $inspection['mime'],
                            'bytes' => $inspection['bytes'],
                            'quality' => $inspection['quality'],
                        ],
                        'client_metrics' => $clientMetrics,
                        'duplicate_matches' => count($duplicates),
                    ],
                ]);

                ActivityLog::record(
                    'document.submitted',
                    'documents',
                    "Submitted {$type} via camera (version {$versionNumber}).",
                    $document,
                    [
                        'document_type' => $type,
                        'version' => $versionNumber,
                        'sha256_hash' => $hash,
                        'camera_security_status' => $result['camera_security_status'],
                        'authenticity_assessment' => $result['authenticity_assessment'],
                        'image_quality_status' => $result['image_quality_status'],
                        'duplicate_status' => $result['duplicate_status'],
                        'duplicate_matches' => count($duplicates),
                        'capture_session_id' => $session->id,
                        'assessment_method' => $result['assessment_method'],
                    ]
                );

                return $document;
            });
        } catch (\Throwable $e) {
            Storage::disk($disk)->delete($path);
            report($e);

            return $this->fail($request, 'The document could not be saved. Please try again.');
        }

        if ($request->expectsJson()) {
            return response()->json([
                'ok' => true,
                'message' => 'Document submitted. It is now waiting for NEAP Staff verification.',
                'document' => [
                    'id' => $document->id,
                    'type' => $document->document_type,
                    'version' => $document->current_version,
                    'camera_security_status' => $document->camera_security_status,
                    'authenticity_assessment' => $document->authenticity_assessment,
                    'image_quality_status' => $document->image_quality_status,
                    'duplicate_status' => $document->duplicate_status,
                ],
            ]);
        }

        return redirect()->back()->with('success', 'Document submitted. It is now waiting for NEAP Staff verification.');
    }

    /**
     * Stream a private document to its owner or authorized NEAP Staff.
     */
    public function file(Request $request, ApplicationDocument $document): StreamedResponse
    {
        $user = $request->user();
        $ownerId = $document->application?->user_id;
        $isOwner = $ownerId && (int) $ownerId === (int) $user->id;
        $isStaff = in_array($user->role, ['staff', 'admin'], true);

        abort_unless($isOwner || $isStaff, 403);

        $versionId = $request->query('version');
        $version = null;
        if ($versionId) {
            $version = DocumentVersion::where('document_id', $document->id)->findOrFail($versionId);
        }

        $path = $version?->file_path ?? $document->file_path;
        abort_unless($path, 404);

        $disk = Storage::disk(config('documents.disk'));
        abort_unless($disk->exists($path), 404);

        $stream = $disk->readStream($path);
        abort_unless($stream, 404);

        $mime = $version?->file_type ?? $document->file_type ?? 'application/octet-stream';
        $extension = match ($mime) {
            'image/png' => 'png',
            'image/webp' => 'webp',
            'application/pdf' => 'pdf',
            default => 'jpg',
        };

        return response()->stream(function () use ($stream) {
            fpassthru($stream);
            if (is_resource($stream)) {
                fclose($stream);
            }
        }, 200, [
            'Content-Type' => $mime,
            'Content-Disposition' => 'inline; filename="document.'.$extension.'"',
            'Cache-Control' => 'private, no-store, max-age=0',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    private function latestApplication(int $userId): ?Application
    {
        return Application::where('user_id', $userId)->latest()->first();
    }

    private function decodeJson(?string $value): array
    {
        if (! $value) {
            return [];
        }

        $decoded = json_decode($value, true);

        return is_array($decoded) ? $decoded : [];
    }

    private function fail(Request $request, string $message, int $status = 422): JsonResponse|RedirectResponse
    {
        if ($request->expectsJson()) {
            return response()->json(['message' => $message], $status);
        }

        return redirect()->back()->with('error', $message);
    }
}
