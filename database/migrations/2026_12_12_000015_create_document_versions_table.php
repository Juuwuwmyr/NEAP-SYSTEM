<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('document_versions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('document_id')->constrained('application_documents')->cascadeOnDelete();
            $table->unsignedInteger('version_number');
            $table->string('file_path', 191);
            $table->string('original_filename', 191)->nullable();
            $table->string('file_type', 100)->nullable();
            $table->unsignedBigInteger('file_size')->nullable();
            $table->string('sha256_hash', 64);
            $table->foreignId('capture_session_id')->nullable()
                ->constrained('document_capture_sessions')->nullOnDelete();
            $table->foreignId('uploaded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('uploaded_at');
            $table->enum('version_status', ['submitted', 'superseded', 'verified', 'for_correction', 'rejected'])
                ->default('submitted');
            $table->timestamps();

            $table->unique(['document_id', 'version_number']);
            $table->index('sha256_hash');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('document_versions');
    }
};
