<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('applications', function (Blueprint $table) {
            $table->enum('eligibility', ['pending', 'eligible', 'ineligible'])->default('pending')->after('status');
            $table->text('evaluation_remarks')->nullable()->after('eligibility');
            $table->boolean('recommended_for_approval')->default(false)->after('evaluation_remarks');
            $table->boolean('forwarded_to_head')->default(false)->after('recommended_for_approval');
            $table->foreignId('evaluated_by')->nullable()->after('forwarded_to_head')->constrained('users')->nullOnDelete();
            $table->timestamp('evaluated_at')->nullable()->after('evaluated_by');
            $table->timestamp('forwarded_at')->nullable()->after('evaluated_at');
        });
    }

    public function down(): void
    {
        Schema::table('applications', function (Blueprint $table) {
            $table->dropConstrainedForeignId('evaluated_by');
            $table->dropColumn([
                'eligibility',
                'evaluation_remarks',
                'recommended_for_approval',
                'forwarded_to_head',
                'evaluated_at',
                'forwarded_at',
            ]);
        });
    }
};
