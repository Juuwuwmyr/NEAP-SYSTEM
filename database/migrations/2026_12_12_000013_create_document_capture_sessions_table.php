<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('document_capture_sessions', function (Blueprint $table) {
            $table->id();
            $table->string('token', 64)->unique();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('application_id')->nullable()->constrained('applications')->nullOnDelete();
            $table->foreignId('document_id')->nullable()->constrained('application_documents')->nullOnDelete();
            $table->string('document_type', 50);
            $table->enum('status', ['started', 'submitted', 'expired', 'invalid'])->default('started');
            $table->timestamp('capture_started_at');
            $table->timestamp('capture_submitted_at')->nullable();
            $table->json('device_information')->nullable();
            $table->json('integrity_check_results')->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->timestamps();

            $table->index(['user_id', 'document_type']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('document_capture_sessions');
    }
};
