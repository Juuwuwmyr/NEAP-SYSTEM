<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('application_documents', function (Blueprint $table) {
            $table->id();
            $table->foreignId('application_id')->constrained('applications')->cascadeOnDelete();
            $table->enum('document_type', [
                'application_form',
                'affidavit',
                'birth_certificate',
                'residency_cert',
                'parent_id',
                'enrollment_cert',
                'good_moral',
                'transcript',
                'photo',
                'others',
            ]);
            $table->string('file_path', 191);
            $table->string('file_name', 191);
            $table->unsignedBigInteger('file_size')->nullable();
            $table->boolean('is_verified')->default(false);
            $table->foreignId('verified_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('verified_at')->nullable();
            $table->text('remarks')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('application_documents');
    }
};
