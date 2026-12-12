<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('scholarship_releases', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('application_id')->nullable()->constrained('applications')->nullOnDelete();
            $table->string('school_year', 20);
            $table->string('semester', 30);
            $table->decimal('amount', 12, 2);
            $table->enum('status', ['scheduled', 'released', 'claimed', 'cancelled'])->default('scheduled');
            $table->date('release_date')->nullable();
            $table->string('notes', 500)->nullable();
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['school_year', 'semester']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('scholarship_releases');
    }
};
