<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('document_security_assessments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('document_id')->constrained('application_documents')->cascadeOnDelete();
            $table->foreignId('version_id')->nullable()->constrained('document_versions')->cascadeOnDelete();
            $table->foreignId('capture_session_id')->nullable()
                ->constrained('document_capture_sessions')->nullOnDelete();
            $table->enum('camera_security_status', [
                'secure_capture',
                'review_required',
                'suspicious',
                'camera_verification_unavailable',
            ]);
            $table->enum('authenticity_assessment', [
                'no_significant_indicators',
                'review_required',
                'possible_manipulation',
                'assessment_unavailable',
            ]);
            $table->enum('manipulation_risk_level', ['none', 'low', 'medium', 'high', 'unknown'])
                ->default('unknown');
            $table->enum('image_quality_status', ['passed', 'review_required', 'failed', 'unavailable']);
            $table->enum('ocr_status', ['extracted', 'unavailable', 'failed', 'not_run']);
            $table->enum('duplicate_status', ['none', 'possible_duplicate', 'unavailable']);
            $table->json('detected_indicators')->nullable();
            $table->string('assessment_method', 120);
            $table->decimal('confidence_score', 5, 4)->nullable();
            $table->timestamp('assessment_date');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('document_security_assessments');
    }
};
