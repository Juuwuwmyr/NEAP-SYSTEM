<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class DocumentVerification extends Model
{
    protected $fillable = [
        'document_id',
        'version_id',
        'verified_by',
        'verification_status',
        'verification_remarks',
        'verification_date',
    ];

    protected function casts(): array
    {
        return [
            'verification_date' => 'datetime',
        ];
    }

    public function document()
    {
        return $this->belongsTo(ApplicationDocument::class, 'document_id');
    }

    public function verifier()
    {
        return $this->belongsTo(User::class, 'verified_by');
    }
}
