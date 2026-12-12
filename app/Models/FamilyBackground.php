<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class FamilyBackground extends Model
{
    protected $fillable = [
        'user_id',
        'father_name',
        'father_occupation',
        'mother_name',
        'mother_occupation',
        'contact_numbers',
        'address',
        'household_annual_income',
        'siblings',
    ];

    protected function casts(): array
    {
        return [
            'siblings' => 'array',
        ];
    }

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}
