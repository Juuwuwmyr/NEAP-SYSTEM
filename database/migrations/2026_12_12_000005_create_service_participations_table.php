<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('service_participations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('service_activity_id')->constrained('service_activities')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('application_id')->nullable()->constrained('applications')->nullOnDelete();
            $table->enum('status', ['assigned', 'attended', 'completed', 'absent'])->default('assigned');
            $table->text('remarks')->nullable();
            $table->foreignId('verified_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('verified_at')->nullable();
            $table->timestamps();

            $table->unique(['service_activity_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('service_participations');
    }
};
