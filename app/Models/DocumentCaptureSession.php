<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DocumentCaptureSession extends Model
{
    protected $fillable = [
        'token',
        'user_id',
        'application_id',
        'document_type',
        'status',
        'capture_started_at',
        'capture_submitted_at',
        'device_information',
        'integrity_check_results',
        'ip_address',
    ];

    protected function casts(): array
    {
        return [
            'capture_started_at' => 'datetime',
            'capture_submitted_at' => 'datetime',
            'device_information' => 'array',
            'integrity_check_results' => 'array',
        ];
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function document()
    {
        return $this->hasOne(ApplicationDocument::class, 'capture_session_id');
    }
}
