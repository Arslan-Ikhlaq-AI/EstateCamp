<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * A commission or security deposit taken with a contract or short-term
     * rental keeps proof of how it was paid: a photo of the cash receipt, a
     * screenshot of the bank transfer, or both sides of the cheque. The
     * front holds the receipt, the screenshot or the cheque's front.
     */
    public function up(): void
    {
        foreach (['commissions', 'deposits'] as $records) {
            Schema::table($records, function (Blueprint $table) {
                $table->string('front_image_path', 2048)->nullable()->after('cheque_date');
                $table->string('back_image_path', 2048)->nullable()->after('front_image_path');
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        foreach (['commissions', 'deposits'] as $records) {
            Schema::table($records, function (Blueprint $table) {
                $table->dropColumn(['front_image_path', 'back_image_path']);
            });
        }
    }
};
