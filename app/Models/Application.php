<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Application extends Model
{
    protected $fillable = [
        'user_id',
        'application_type',
        'school_year',
        'semester',
        'reference_no',
        'status',
        'essay',
        'service_obligation_willing',
        'service_obligation_choice',
        'remarks',
        'eligibility',
        'evaluation_remarks',
        'recommended_for_approval',
        'forwarded_to_head',
        'evaluated_by',
        'evaluated_at',
        'forwarded_at',
        'declaration_name',
        'declaration_accepted',
        'declaration_signed_at',
        'submitted_at',
        'reviewed_by',
        'reviewed_at',
    ];

    protected function casts(): array
    {
        return [
            'service_obligation_willing' => 'boolean',
            'declaration_accepted' => 'boolean',
            'recommended_for_approval' => 'boolean',
            'forwarded_to_head' => 'boolean',
            'declaration_signed_at' => 'datetime',
            'submitted_at' => 'datetime',
            'reviewed_at' => 'datetime',
            'evaluated_at' => 'datetime',
            'forwarded_at' => 'datetime',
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

    public function evaluator()
    {
        return $this->belongsTo(User::class, 'evaluated_by');
    }

    public function documentRequests()
    {
        return $this->hasMany(DocumentRequest::class);
    }

    public function releases()
    {
        return $this->hasMany(ScholarshipRelease::class);
    }
}
