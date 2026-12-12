<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('application_documents', function (Blueprint $table) {
            // Camera submissions are the online channel; f2f/upload remain for
            // staff-recorded physical requirements.
            $table->enum('submission_type', ['camera', 'upload', 'f2f'])->default('camera')->change();

            $table->string('original_filename', 191)->nullable()->after('file_name');
            $table->string('file_type', 100)->nullable()->after('original_filename');
            $table->string('sha256_hash', 64)->nullable()->after('file_size');
            $table->enum('document_status', [
                'submitted',
                'under_verification',
                'verified',
                'for_correction',
                'rejected',
            ])->default('submitted')->after('verification_status');
            $table->unsignedInteger('current_version')->default(1)->after('document_status');
            $table->foreignId('capture_session_id')->nullable()->after('current_version')
                ->constrained('document_capture_sessions')->nullOnDelete();
            $table->enum('camera_security_status', [
                'secure_capture',
                'review_required',
                'suspicious',
                'camera_verification_unavailable',
            ])->default('camera_verification_unavailable')->after('capture_session_id');
            $table->enum('authenticity_assessment', [
                'no_significant_indicators',
                'review_required',
                'possible_manipulation',
                'assessment_unavailable',
            ])->default('assessment_unavailable')->after('camera_security_status');
            $table->enum('image_quality_status', ['passed', 'review_required', 'failed', 'unavailable'])
                ->default('unavailable')->after('authenticity_assessment');
            $table->enum('duplicate_status', ['none', 'possible_duplicate', 'unavailable'])
                ->default('unavailable')->after('image_quality_status');
            $table->timestamp('submitted_at')->nullable()->after('duplicate_status');
            $table->timestamp('locked_at')->nullable()->after('submitted_at');
            $table->timestamp('last_assessed_at')->nullable()->after('locked_at');

            $table->index('sha256_hash');
        });
    }

    public function down(): void
    {
        Schema::table('application_documents', function (Blueprint $table) {
            $table->dropIndex(['sha256_hash']);
            $table->dropConstrainedForeignId('capture_session_id');
            $table->dropColumn([
                'original_filename',
                'file_type',
                'sha256_hash',
                'document_status',
                'current_version',
                'camera_security_status',
                'authenticity_assessment',
                'image_quality_status',
                'duplicate_status',
                'submitted_at',
                'locked_at',
                'last_assessed_at',
            ]);
        });
    }
};
