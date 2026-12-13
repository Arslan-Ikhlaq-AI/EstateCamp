<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * A meter's monthly electricity or water bill is an expense of the
     * property: it names the meter, the month it is for and, if written
     * down, the reading. A meter taken off the property leaves its bills as
     * plain expenses.
     */
    public function up(): void
    {
        Schema::table('other_payments', function (Blueprint $table) {
            $table->foreignId('utility_meter_id')->nullable()->after('type')->constrained('utility_meters')->nullOnDelete();
            $table->date('billing_month')->nullable()->after('utility_meter_id');
            $table->string('meter_reading', 30)->nullable()->after('billing_month');

            $table->index(['utility_meter_id', 'billing_month']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('other_payments', function (Blueprint $table) {
            $table->dropIndex(['utility_meter_id', 'billing_month']);
            $table->dropConstrainedForeignId('utility_meter_id');
            $table->dropColumn(['billing_month', 'meter_reading']);
        });
    }
};
