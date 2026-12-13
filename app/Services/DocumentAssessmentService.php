<?php

namespace App\Services;

use App\Models\ApplicationDocument;
use App\Models\DocumentCaptureSession;
use App\Models\DocumentVersion;

/**
 * Server-side checks for camera-submitted documents.
 *
 * This service only reports what the server can actually verify: image
 * format/dimensions, basic image quality heuristics, capture-session
 * metadata and SHA-256 duplicate detection. OCR and AI manipulation
 * detection are reported as unavailable unless an approved provider has
 * been configured and reached; confidence scores are never invented.
 */
class DocumentAssessmentService
{
    public function inspect(string $binary): array
    {
        $maxBytes = config('documents.max_kb') * 1024;
        if (strlen($binary) === 0) {
            return ['valid' => false, 'error' => 'The captured image is empty.'];
        }
        if (strlen($binary) > $maxBytes) {
            return ['valid' => false, 'error' => 'The captured image is larger than the allowed size.'];
        }

        $info = @getimagesizefromstring($binary);
        if ($info === false) {
            return ['valid' => false, 'error' => 'The file is not a valid image.'];
        }

        [$width, $height, $imageType] = $info;
        $allowed = [IMAGETYPE_JPEG => 'jpeg', IMAGETYPE_PNG => 'png'];
        if (defined('IMAGETYPE_WEBP') && (imagetypes() & IMG_WEBP)) {
            $allowed[IMAGETYPE_WEBP] = 'webp';
        }
        if (! isset($allowed[$imageType])) {
            return ['valid' => false, 'error' => 'Only JPEG, PNG or WebP captures are accepted.'];
        }

        $mime = 'image/'.$allowed[$imageType];
        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $detected = $finfo->buffer($binary);
        if (! str_starts_with((string) $detected, 'image/')) {
            return ['valid' => false, 'error' => 'The file contents are not a valid image.'];
        }

        $minWidth = (int) config('documents.min_width');
        $minHeight = (int) config('documents.min_height');
        if ($width < $minWidth || $height < $minHeight) {
            return [
                'valid' => false,
                'error' => "The captured image is too small. Use at least {$minWidth}×{$minHeight} pixels.",
            ];
        }

        $resource = @imagecreatefromstring($binary);
        if ($resource === false) {
            return ['valid' => false, 'error' => 'The image is corrupted and could not be processed.'];
        }

        $quality = $this->analyseQuality($resource);

        return [
            'valid' => true,
            'mime' => $mime,
            'extension' => $allowed[$imageType],
            'width' => $width,
            'height' => $height,
            'bytes' => strlen($binary),
            'quality' => $quality,
        ];
    }

    /**
     * Lightweight, honest image-quality heuristics using GD.
     */
    private function analyseQuality(\GdImage $image): array
    {
        $width = imagesx($image);
        $height = imagesy($image);
        $targetWidth = min(320, $width);
        $targetHeight = max(1, (int) round($height * ($targetWidth / $width)));

        $sample = imagecreatetruecolor($targetWidth, $targetHeight);
        imagecopyresampled($sample, $image, 0, 0, 0, 0, $targetWidth, $targetHeight, $width, $height);

        $luma = [];
        for ($y = 0; $y < $targetHeight; $y++) {
            for ($x = 0; $x < $targetWidth; $x++) {
                $rgb = imagecolorat($sample, $x, $y);
                $r = ($rgb >> 16) & 0xFF;
                $g = ($rgb >> 8) & 0xFF;
                $b = $rgb & 0xFF;
                $luma[$y][$x] = 0.299 * $r + 0.587 * $g + 0.114 * $b;
            }
        }

        $count = $targetWidth * $targetHeight;
        $sum = 0.0;
        foreach ($luma as $row) {
            $sum += array_sum($row);
        }
        $mean = $sum / max($count, 1);

        $variance = 0.0;
        foreach ($luma as $row) {
            foreach ($row as $value) {
                $variance += ($value - $mean) ** 2;
            }
        }
        $stdDev = sqrt($variance / max($count, 1));

        // Laplacian variance is a rough, local-only sharpness indicator.
        $lapSum = 0.0;
        $lapCount = 0;
        for ($y = 1; $y < $targetHeight - 1; $y++) {
            for ($x = 1; $x < $targetWidth - 1; $x++) {
                $lap = 4 * $luma[$y][$x]
                    - $luma[$y - 1][$x]
                    - $luma[$y + 1][$x]
                    - $luma[$y][$x - 1]
                    - $luma[$y][$x + 1];
                $lapSum += abs($lap);
                $lapCount++;
            }
        }
        $sharpness = $lapCount ? $lapSum / $lapCount : 0.0;

        $indicators = [];
        if ($mean < 45) {
            $indicators[] = 'low_brightness';
        } elseif ($mean > 230) {
            $indicators[] = 'overexposed';
        }
        if ($stdDev < 18) {
            $indicators[] = 'low_contrast';
        }
        if ($sharpness < 4.0) {
            $indicators[] = 'possible_blur';
        }

        $status = 'passed';
        if ($indicators !== []) {
            $status = in_array('low_brightness', $indicators, true) && $mean < 20 ? 'failed' : 'review_required';
        }

        return [
            'status' => $status,
            'brightness' => round($mean, 2),
            'contrast' => round($stdDev, 2),
            'sharpness' => round($sharpness, 2),
            'indicators' => $indicators,
            'width' => $width,
            'height' => $height,
        ];
    }

    /**
     * Find the same hash on other documents (any student, any version).
     *
     * @return array<int, array<string, mixed>>
     */
    public function findDuplicateMatches(string $hash, ?int $documentId, int $userId): array
    {
        $matches = [];
        $seenDocuments = [];

        $documents = ApplicationDocument::query()
            ->with(['application.user'])
            ->where('sha256_hash', $hash)
            ->when($documentId, fn ($q) => $q->whereKeyNot($documentId))
            ->whereHas('application', fn ($q) => $q->where('user_id', '!=', $userId))
            ->limit(10)
            ->get();

        foreach ($documents as $document) {
            $seenDocuments[$document->id] = true;
            $matches[] = [
                'document_id' => $document->id,
                'document_type' => $document->document_type,
                'student_id' => $document->application?->user_id,
                'student_name' => $document->application?->user?->name,
                'reference_no' => $document->application?->reference_no,
                'version' => $document->current_version,
            ];
        }

        $versions = DocumentVersion::query()
            ->with(['document.application.user'])
            ->where('sha256_hash', $hash)
            ->when($documentId, fn ($q) => $q->where('document_id', '!=', $documentId))
            ->whereHas('document.application', fn ($q) => $q->where('user_id', '!=', $userId))
            ->limit(10)
            ->get();

        foreach ($versions as $version) {
            $document = $version->document;
            if (! $document) {
                continue;
            }
            if (isset($seenDocuments[$document->id])) {
                continue;
            }
            $seenDocuments[$document->id] = true;
            $matches[] = [
                'document_id' => $document->id,
                'document_type' => $document->document_type,
                'student_id' => $document->application?->user_id,
                'student_name' => $document->application?->user?->name,
                'reference_no' => $document->application?->reference_no,
                'version' => $version->version_number,
            ];
        }

        return array_values($matches);
    }

    /**
     * Compute the three independent assessment results for a submission.
     *
     * @param  array<string, mixed>  $inspection
     * @param  array<int, array<string, mixed>>  $duplicates
     * @return array<string, mixed>
     */
    public function assess(
        ApplicationDocument $document,
        DocumentCaptureSession $session,
        array $inspection,
        array $duplicates,
        array $clientMetrics = []
    ): array {
        $quality = $inspection['quality'];
        $indicators = $quality['indicators'];

        $sessionAge = $session->capture_started_at
            ? now()->diffInSeconds($session->capture_started_at)
            : null;
        $sessionLimit = config('documents.capture_session_minutes') * 60;
        $sessionWithinLimit = $sessionAge !== null && $sessionAge <= $sessionLimit;
        $devicePresent = ! empty($session->device_information);

        if (! $sessionWithinLimit) {
            $indicators[] = 'capture_session_too_old';
        }
        if (! $devicePresent) {
            $indicators[] = 'capture_device_info_missing';
        }
        if (! empty($duplicates)) {
            $indicators[] = 'duplicate_hash_match';
        }

        $duplicateStatus = empty($duplicates) ? 'none' : 'possible_duplicate';

        $cameraStatus = 'secure_capture';
        if (empty($duplicates) && $quality['status'] === 'passed' && $sessionWithinLimit && $devicePresent) {
            $cameraStatus = 'secure_capture';
        } elseif ($quality['status'] === 'failed' && ! empty($duplicates)) {
            $cameraStatus = 'suspicious';
        } elseif ($quality['status'] !== 'passed' || ! empty($duplicates) || ! $devicePresent || ! $sessionWithinLimit) {
            $cameraStatus = 'review_required';
        }

        // No approved OCR / AI provider is configured in this deployment.
        // Record that honestly instead of producing a fabricated result.
        $ocrEnabled = (bool) config('documents.ocr.enabled') && config('documents.ocr.endpoint');
        $aiEnabled = (bool) config('documents.ai_assessment.enabled') && config('documents.ai_assessment.endpoint');

        $authenticity = 'assessment_unavailable';
        $risk = 'unknown';
        $method = 'server_checks:v1';

        if ($aiEnabled) {
            // The provider is configured but not integrated here; keep the
            // result unavailable rather than pretending it ran.
            $method = 'server_checks:v1;ai_provider:not_verified';
        }

        return [
            'camera_security_status' => $cameraStatus,
            'authenticity_assessment' => $authenticity,
            'manipulation_risk_level' => $risk,
            'image_quality_status' => $quality['status'],
            'ocr_status' => 'unavailable',
            'duplicate_status' => $duplicateStatus,
            'detected_indicators' => array_values(array_unique($indicators)),
            'assessment_method' => $method,
            'confidence_score' => null,
            'assessment_meta' => [
                'session_age_seconds' => $sessionAge,
                'session_within_limit' => $sessionWithinLimit,
                'device_information_present' => $devicePresent,
                'client_metrics' => $clientMetrics,
                'duplicates' => $duplicates,
                'quality' => $quality,
                'ocr_available' => $ocrEnabled,
                'ai_assessment_available' => $aiEnabled,
            ],
        ];
    }
}
