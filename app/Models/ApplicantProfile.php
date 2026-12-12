<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ApplicantProfile extends Model
{
    protected $fillable = [
        'user_id',
        'last_name',
        'given_name',
        'middle_name',
        'house_no',
        'street_sitio',
        'barangay',
        'municipality',
        'province',
        'birthday',
        'age',
        'civil_status',
        'contact_no',
        'place_of_birth',
        'height',
        'weight',
        'email_address',
        'special_skills',
        'photo',
    ];

    protected function casts(): array
    {
        return [
            'birthday' => 'date',
        ];
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}
