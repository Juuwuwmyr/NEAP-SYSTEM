<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ServiceParticipation extends Model
{
    protected $fillable = [
        'service_activity_id',
        'user_id',
        'application_id',
        'status',
        'remarks',
        'verified_by',
        'verified_at',
    ];

    protected function casts(): array
    {
        return [
            'verified_at' => 'datetime',
        ];
    }

    public function activity()
    {
        return $this->belongsTo(ServiceActivity::class, 'service_activity_id');
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function application()
    {
        return $this->belongsTo(Application::class);
    }

    public function verifier()
    {
        return $this->belongsTo(User::class, 'verified_by');
    }
}
