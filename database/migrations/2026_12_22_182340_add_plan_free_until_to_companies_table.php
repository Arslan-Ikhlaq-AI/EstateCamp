<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * The last day of the free month a plan starts with; the paid month or
     * year runs on from the day after it. Null for a company without one.
     */
    public function up(): void
    {
        Schema::table('companies', function (Blueprint $table) {
            $table->date('plan_free_until')->nullable()->after('plan_price');
        });
    }

    public function down(): void
    {
        Schema::table('companies', function (Blueprint $table) {
            $table->dropColumn('plan_free_until');
        });
    }
};
