<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DocumentOcrResult extends Model
{
    protected $fillable = [
        'document_id',
        'version_id',
        'extracted_text',
        'extracted_fields',
        'mismatch_results',
        'ocr_confidence',
        'ocr_status',
        'processed_at',
    ];

    protected function casts(): array
    {
        return [
            'extracted_fields' => 'array',
            'mismatch_results' => 'array',
            'ocr_confidence' => 'float',
            'processed_at' => 'datetime',
        ];
    }

    public function document()
    {
        return $this->belongsTo(ApplicationDocument::class, 'document_id');
    }
}
