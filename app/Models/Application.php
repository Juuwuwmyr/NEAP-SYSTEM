<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Application extends Model
{
    protected $fillable = [
        'user_id',
        'reference_no',
        'status',
        'essay',
        'service_obligation_willing',
        'service_obligation_choice',
        'remarks',
        'submitted_at',
        'reviewed_by',
        'reviewed_at',
    ];

    protected function casts(): array
    {
        return [
            'service_obligation_willing' => 'boolean',
            'submitted_at' => 'datetime',
            'reviewed_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (Application $application) {
            if (empty($application->reference_no)) {
                $application->reference_no = static::generateReferenceNo();
            }
        });
    }

    public static function generateReferenceNo(): string
    {
        $year = now()->format('Y');
        $sequence = str_pad(static::whereYear('created_at', $year)->count() + 1, 5, '0', STR_PAD_LEFT);
        return "NEAP-{$year}-{$sequence}";
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function reviewer()
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }

    public function documents()
    {
        return $this->hasMany(ApplicationDocument::class);
    }
}
