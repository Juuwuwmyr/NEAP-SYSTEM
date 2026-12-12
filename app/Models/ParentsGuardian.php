<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ParentsGuardian extends Model
{
    protected $fillable = [
        'user_id',
        'name',
        'relationship',
        'occupation',
        'signature',
        'signature_path',
        'contact_no',
        'address',
    ];

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}
