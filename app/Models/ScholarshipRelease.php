<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ScholarshipRelease extends Model
{
    protected $fillable = [
        'user_id',
        'application_id',
        'school_year',
        'semester',
        'amount',
        'status',
        'release_date',
        'notes',
        'recorded_by',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'release_date' => 'date',
        ];
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function application()
    {
        return $this->belongsTo(Application::class);
    }

    public function recorder()
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }
}
