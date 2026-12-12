<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('applications', function (Blueprint $table) {
            $table->enum('application_type', ['new', 'renewal'])->default('new')->after('user_id');
            $table->string('school_year', 20)->nullable()->after('application_type');
            $table->string('semester', 30)->nullable()->after('school_year');
            $table->string('declaration_name', 191)->nullable()->after('remarks');
            $table->boolean('declaration_accepted')->default(false)->after('declaration_name');
            $table->timestamp('declaration_signed_at')->nullable()->after('declaration_accepted');
        });
    }

    public function down(): void
    {
        Schema::table('applications', function (Blueprint $table) {
            $table->dropColumn([
                'application_type',
                'school_year',
                'semester',
                'declaration_name',
                'declaration_accepted',
                'declaration_signed_at',
            ]);
        });
    }
};
