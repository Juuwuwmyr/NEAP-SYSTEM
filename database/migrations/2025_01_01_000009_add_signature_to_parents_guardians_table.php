<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('parents_guardians', function (Blueprint $table) {
            // Printed name written on the "Signature" line of the NEAP form.
            $table->string('signature', 191)->nullable()->after('occupation');
        });
    }

    public function down(): void
    {
        Schema::table('parents_guardians', function (Blueprint $table) {
            $table->dropColumn('signature');
        });
    }
};
