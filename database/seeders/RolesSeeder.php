<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class RolesSeeder extends Seeder
{
    public function run(): void
    {
        User::updateOrCreate(
            ['email' => 'admin@neap.gov.ph'],
            [
                'name' => 'NEAP Admin',
                'password' => Hash::make('admin123'),
                'role' => 'admin',
            ]
        );

        User::updateOrCreate(
            ['email' => 'staff@neap.gov.ph'],
            [
                'name' => 'NEAP Staff',
                'password' => Hash::make('staff123'),
                'role' => 'staff',
            ]
        );
    }
}
