<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * How many cheques a year the old payment terms came to.
     *
     * @var array<string, int>
     */
    private const PER_YEAR = ['upfront' => 1, 'half_yearly' => 2, 'four_monthly' => 3, 'quarterly' => 4, 'monthly' => 12];

    /**
     * Run the migrations.
     *
     * A maintenance contract is now paid the way a head lease is: by one to
     * twelve cheques a year, picked as a number, or per visit. The old
     * payment terms become that number (quarterly is four a year) and
     * `payment_terms` keeps only whether it is paid by cheques or per visit.
     * The check constraints are PostgreSQL-only.
     */
    public function up(): void
    {
        Schema::table('maintenance_contracts', function (Blueprint $table) {
            $table->unsignedTinyInteger('payments_per_year')->default(4)->after('payment_terms');
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement('alter table maintenance_contracts drop constraint if exists maintenance_contracts_payment_terms_check');
        }

        foreach (self::PER_YEAR as $terms => $perYear) {
            DB::table('maintenance_contracts')->where('payment_terms', $terms)->update(['payment_terms' => 'cheques', 'payments_per_year' => $perYear]);
        }

        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                "alter table maintenance_contracts
                add constraint maintenance_contracts_payment_terms_check check (payment_terms in ('cheques', 'per_visit')),
                add constraint maintenance_contracts_payments_per_year_check check (payments_per_year between 1 and 12)"
            );
        }
    }

    /**
     * Reverse the migrations. A count with no old term of its own (such as
     * five a year) goes back as quarterly.
     */
    public function down(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                'alter table maintenance_contracts
                drop constraint if exists maintenance_contracts_payments_per_year_check,
                drop constraint if exists maintenance_contracts_payment_terms_check'
            );
        }

        DB::table('maintenance_contracts')->where('payment_terms', 'cheques')->update(['payment_terms' => 'quarterly']);

        foreach (self::PER_YEAR as $terms => $perYear) {
            DB::table('maintenance_contracts')->where('payment_terms', 'quarterly')->where('payments_per_year', $perYear)->update(['payment_terms' => $terms]);
        }

        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                "alter table maintenance_contracts
                add constraint maintenance_contracts_payment_terms_check check (payment_terms in ('upfront', 'half_yearly', 'four_monthly', 'quarterly', 'monthly', 'per_visit'))"
            );
        }

        Schema::table('maintenance_contracts', function (Blueprint $table) {
            $table->dropColumn('payments_per_year');
        });
    }
};
