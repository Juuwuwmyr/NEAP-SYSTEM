<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('document_ocr_results', function (Blueprint $table) {
            $table->id();
            $table->foreignId('document_id')->constrained('application_documents')->cascadeOnDelete();
            $table->foreignId('version_id')->nullable()->constrained('document_versions')->cascadeOnDelete();
            $table->longText('extracted_text')->nullable();
            $table->json('extracted_fields')->nullable();
            $table->json('mismatch_results')->nullable();
            $table->decimal('ocr_confidence', 5, 4)->nullable();
            $table->enum('ocr_status', ['extracted', 'unavailable', 'failed', 'not_run']);
            $table->timestamp('processed_at');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('document_ocr_results');
    }
};
