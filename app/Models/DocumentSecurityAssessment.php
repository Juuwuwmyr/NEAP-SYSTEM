<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DocumentSecurityAssessment extends Model
{
    protected $fillable = [
        'document_id',
        'version_id',
        'capture_session_id',
        'camera_security_status',
        'authenticity_assessment',
        'manipulation_risk_level',
        'image_quality_status',
        'ocr_status',
        'duplicate_status',
        'detected_indicators',
        'assessment_method',
        'confidence_score',
        'assessment_date',
    ];

    protected function casts(): array
    {
        return [
            'detected_indicators' => 'array',
            'confidence_score' => 'float',
            'assessment_date' => 'datetime',
        ];
    }

    public function document()
    {
        return $this->belongsTo(ApplicationDocument::class, 'document_id');
    }

    public function version()
    {
        return $this->belongsTo(DocumentVersion::class, 'version_id');
    }
}
