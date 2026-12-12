<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('family_backgrounds', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('father_name', 191)->nullable();
            $table->string('father_occupation', 191)->nullable();
            $table->string('mother_name', 191)->nullable();
            $table->string('mother_occupation', 191)->nullable();
            $table->string('contact_numbers', 191)->nullable();
            $table->text('address')->nullable();
            $table->decimal('household_annual_income', 12, 2)->nullable();
            $table->json('siblings')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('family_backgrounds');
    }
};
