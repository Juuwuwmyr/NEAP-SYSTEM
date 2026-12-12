<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ApplicationDocument extends Model
{
    protected $fillable = [
        'application_id',
        'document_type',
        'submission_type',
        'file_path',
        'file_name',
        'original_filename',
        'file_type',
        'file_size',
        'sha256_hash',
        'received_at',
        'received_by',
        'is_verified',
        'verification_status',
        'document_status',
        'current_version',
        'capture_session_id',
        'camera_security_status',
        'authenticity_assessment',
        'image_quality_status',
        'duplicate_status',
        'submitted_at',
        'locked_at',
        'last_assessed_at',
        'verified_by',
        'verified_at',
        'remarks',
    ];

    protected function casts(): array
    {
        return [
            'is_verified' => 'boolean',
            'received_at' => 'datetime',
            'verified_at' => 'datetime',
            'submitted_at' => 'datetime',
            'locked_at' => 'datetime',
            'last_assessed_at' => 'datetime',
            'current_version' => 'integer',
        ];
    }

    public function application()
    {
        return $this->belongsTo(Application::class);
    }

    public function verifier()
    {
        return $this->belongsTo(User::class, 'verified_by');
    }

    public function receiver()
    {
        return $this->belongsTo(User::class, 'received_by');
    }

    public function captureSession()
    {
        return $this->belongsTo(DocumentCaptureSession::class, 'capture_session_id');
    }

    public function versions()
    {
        return $this->hasMany(DocumentVersion::class, 'document_id')->orderByDesc('version_number');
    }

    public function verifications()
    {
        return $this->hasMany(DocumentVerification::class, 'document_id')->latest('verification_date');
    }

    public function assessments()
    {
        return $this->hasMany(DocumentSecurityAssessment::class, 'document_id')->latest('assessment_date');
    }

    public function ocrResults()
    {
        return $this->hasMany(DocumentOcrResult::class, 'document_id')->latest('processed_at');
    }

    public function isLockedForStudent(): bool
    {
        return in_array($this->document_status, ['submitted', 'under_verification', 'verified'], true)
            || ($this->file_path && ! in_array($this->document_status, ['for_correction', 'rejected'], true));
    }
}
