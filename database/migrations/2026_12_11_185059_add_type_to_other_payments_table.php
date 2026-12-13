<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * One-off payments became a property's expenses, each of a type such as
     * electricity and water or cleaning (OtherPayment::TYPES). Those saved
     * before have no type and are counted as "other".
     */
    public function up(): void
    {
        Schema::table('other_payments', function (Blueprint $table) {
            $table->string('type', 40)->default('other')->after('payment_number');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('other_payments', function (Blueprint $table) {
            $table->dropColumn('type');
        });
    }
};
