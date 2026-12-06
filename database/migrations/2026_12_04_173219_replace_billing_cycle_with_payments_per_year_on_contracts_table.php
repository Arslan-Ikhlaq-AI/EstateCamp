<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * How many payments a year each old billing cycle came to.
     *
     * @var array<string, int>
     */
    private const PER_YEAR = ['monthly' => 12, 'quarterly' => 4, 'semi_annual' => 2, 'annual' => 1];

    /**
     * Run the migrations.
     *
     * A client contract is now paid the way a head lease is: one to twelve
     * payments in each contract year, picked as a number, in place of a
     * billing cycle (quarterly is four a year). The check constraints are
     * PostgreSQL-only.
     */
    public function up(): void
    {
        Schema::table('contracts', function (Blueprint $table) {
            $table->unsignedTinyInteger('payments_per_year')->default(12)->after('billing_cycle');
        });

        foreach (self::PER_YEAR as $cycle => $perYear) {
            DB::table('contracts')->where('billing_cycle', $cycle)->update(['payments_per_year' => $perYear]);
        }

        if (DB::getDriverName() === 'pgsql') {
            DB::statement('alter table contracts drop constraint if exists contracts_billing_cycle_check');
        }

        Schema::table('contracts', function (Blueprint $table) {
            $table->dropColumn('billing_cycle');
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement('alter table contracts add constraint contracts_payments_per_year_check check (payments_per_year between 1 and 12)');
        }
    }

    /**
     * Reverse the migrations. A count with no cycle of its own (such as
     * five a year) goes back as monthly.
     */
    public function down(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('alter table contracts drop constraint if exists contracts_payments_per_year_check');
        }

        Schema::table('contracts', function (Blueprint $table) {
            $table->string('billing_cycle', 20)->default('monthly')->after('payments_per_year');
        });

        foreach (self::PER_YEAR as $cycle => $perYear) {
            DB::table('contracts')->where('payments_per_year', $perYear)->update(['billing_cycle' => $cycle]);
        }

        Schema::table('contracts', function (Blueprint $table) {
            $table->dropColumn('payments_per_year');
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement("alter table contracts add constraint contracts_billing_cycle_check check (billing_cycle in ('monthly', 'quarterly', 'semi_annual', 'annual'))");
        }
    }
};
