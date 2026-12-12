<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('applicant_profiles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('last_name', 191);
            $table->string('given_name', 191);
            $table->string('middle_name', 191)->nullable();
            $table->string('house_no', 191)->nullable();
            $table->string('street_sitio', 191)->nullable();
            $table->string('barangay', 191)->nullable();
            $table->string('municipality', 191)->default('Naujan');
            $table->string('province', 191)->default('Oriental Mindoro');
            $table->date('birthday')->nullable();
            $table->unsignedTinyInteger('age')->nullable();
            $table->string('civil_status', 50)->nullable();
            $table->string('contact_no', 50)->nullable();
            $table->string('place_of_birth', 191)->nullable();
            $table->decimal('height', 5, 2)->nullable();
            $table->decimal('weight', 5, 2)->nullable();
            $table->string('email_address', 191)->nullable();
            $table->text('special_skills')->nullable();
            $table->string('photo', 191)->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('applicant_profiles');
    }
};
