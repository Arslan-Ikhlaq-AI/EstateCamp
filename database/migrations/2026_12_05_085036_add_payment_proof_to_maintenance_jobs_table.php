<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * A paid maintenance bill keeps proof of how it was paid: a photo of the
     * receipt the vendor signed, a screenshot of the bank transfer, a photo
     * of the card slip, or both sides of the cheque. The front holds the
     * receipt, screenshot, slip or cheque's front.
     */
    public function up(): void
    {
        Schema::table('maintenance_jobs', function (Blueprint $table) {
            $table->string('payment_front_image_path', 2048)->nullable()->after('payment_reference');
            $table->string('payment_back_image_path', 2048)->nullable()->after('payment_front_image_path');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('maintenance_jobs', function (Blueprint $table) {
            $table->dropColumn(['payment_front_image_path', 'payment_back_image_path']);
        });
    }
};
