<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('application_documents', function (Blueprint $table) {
            // Physical documents received at the NEAP Office have no uploaded file.
            $table->string('file_path', 191)->nullable()->change();
            $table->string('file_name', 191)->nullable()->change();

            $table->enum('submission_type', ['upload', 'f2f'])->default('upload')->after('document_type');
            $table->timestamp('received_at')->nullable()->after('file_size');
            $table->foreignId('received_by')->nullable()->after('received_at')->constrained('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('application_documents', function (Blueprint $table) {
            $table->dropConstrainedForeignId('received_by');
            $table->dropColumn(['submission_type', 'received_at']);
        });
    }
};
