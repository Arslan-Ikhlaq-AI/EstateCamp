<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A notice whose link was copied, to send by WhatsApp, went to no email address.
     */
    public function up(): void
    {
        Schema::table('contract_notices', function (Blueprint $table) {
            $table->string('recipient_email')->nullable()->change();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        DB::table('contract_notices')->whereNull('recipient_email')->delete();

        Schema::table('contract_notices', function (Blueprint $table) {
            $table->string('recipient_email')->nullable(false)->change();
        });
    }
};
