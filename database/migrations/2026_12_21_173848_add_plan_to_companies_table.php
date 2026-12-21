<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * The plan a company signed up for and its own limits, copied from
     * config/plans.php so they can be changed for one company alone. A null
     * limit is no limit, which companies from before the plans keep.
     */
    public function up(): void
    {
        Schema::table('companies', function (Blueprint $table) {
            $table->string('plan', 30)->nullable();
            $table->string('billing_cycle', 10)->nullable();
            // What was agreed, in dirhams without VAT, for each month or year.
            $table->unsignedInteger('plan_price')->nullable();
            // The last day paid for; nobody in the company can sign in after it. Null never ends.
            $table->date('plan_ends_on')->nullable();
            // Rooms, shops and apartments together.
            $table->unsignedInteger('unit_limit')->nullable();
            // People who manage; staff who only see their own pages are not counted.
            $table->unsignedInteger('user_limit')->nullable();
            $table->boolean('has_team_chat')->default(true);
        });
    }

    public function down(): void
    {
        Schema::table('companies', function (Blueprint $table) {
            $table->dropColumn(['plan', 'billing_cycle', 'plan_price', 'plan_ends_on', 'unit_limit', 'user_limit', 'has_team_chat']);
        });
    }
};
