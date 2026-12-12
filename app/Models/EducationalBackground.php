<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class EducationalBackground extends Model
{
    protected $fillable = [
        'user_id',
        'school_name',
        'year_level',
        'school_type',
        'course_major',
        'academic_standing',
    ];

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}
