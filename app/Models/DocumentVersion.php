<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DocumentVersion extends Model
{
    protected $fillable = [
        'document_id',
        'version_number',
        'file_path',
        'original_filename',
        'file_type',
        'file_size',
        'sha256_hash',
        'capture_session_id',
        'uploaded_by',
        'uploaded_at',
        'version_status',
    ];

    protected function casts(): array
    {
        return [
            'uploaded_at' => 'datetime',
        ];
    }

    public function document()
    {
        return $this->belongsTo(ApplicationDocument::class, 'document_id');
    }

    public function uploader()
    {
        return $this->belongsTo(User::class, 'uploaded_by');
    }

    public function captureSession()
    {
        return $this->belongsTo(DocumentCaptureSession::class, 'capture_session_id');
    }
}
