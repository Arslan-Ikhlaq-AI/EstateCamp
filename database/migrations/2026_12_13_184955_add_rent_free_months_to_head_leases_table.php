<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * A landlord may give free months (a grace period) on top of the
     * contract: the rent and its cheques still cover the contract's start
     * and end dates, but the company holds the property for those extra
     * months too, before the contract starts or after it ends. The time the
     * company holds the property is kept as the possession dates, which
     * expiry, alerts and overlap checks read. Existing leases have no free
     * months, so they hold the property for their contract dates.
     */
    public function up(): void
    {
        Schema::table('head_leases', function (Blueprint $table) {
            $table->unsignedTinyInteger('rent_free_months')->default(0)->after('end_date');
            $table->string('rent_free_at', 5)->nullable()->after('rent_free_months');
            $table->date('possession_start_date')->nullable()->after('rent_free_at');
            $table->date('possession_end_date')->nullable()->after('possession_start_date');
        });

        DB::table('head_leases')->update([
            'possession_start_date' => DB::raw('start_date'),
            'possession_end_date' => DB::raw('end_date'),
        ]);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('head_leases', function (Blueprint $table) {
            $table->dropColumn(['rent_free_months', 'rent_free_at', 'possession_start_date', 'possession_end_date']);
        });
    }
};
