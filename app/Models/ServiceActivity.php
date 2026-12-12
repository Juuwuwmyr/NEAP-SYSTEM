<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ServiceActivity extends Model
{
    protected $fillable = [
        'title',
        'description',
        'location',
        'activity_date',
        'obligation_type',
        'status',
        'created_by',
    ];

    protected function casts(): array
    {
        return [
            'activity_date' => 'date',
        ];
    }

    public function creator()
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function participations()
    {
        return $this->hasMany(ServiceParticipation::class);
    }
}
