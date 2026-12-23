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
     * A bonus given with a salary payment: part of the payout's amount, with
     * what it was for. The salary keeps the bonuses paid towards it added up,
     * on top of its net pay. The check constraints are PostgreSQL-only.
     */
    public function up(): void
    {
        Schema::table('salary_payouts', function (Blueprint $table) {
            $table->decimal('bonus', 12, 2)->default(0)->after('amount');
            $table->string('bonus_reason', 150)->nullable()->after('bonus');
        });

        Schema::table('salary_payments', function (Blueprint $table) {
            $table->decimal('bonuses', 12, 2)->default(0)->after('additions');
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement('alter table salary_payouts add constraint salary_payouts_bonus_check check (bonus >= 0 and bonus <= amount)');
            DB::statement('alter table salary_payments add constraint salary_payments_bonuses_check check (bonuses >= 0)');
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('alter table salary_payouts drop constraint if exists salary_payouts_bonus_check');
            DB::statement('alter table salary_payments drop constraint if exists salary_payments_bonuses_check');
        }

        Schema::table('salary_payments', function (Blueprint $table) {
            $table->dropColumn('bonuses');
        });

        Schema::table('salary_payouts', function (Blueprint $table) {
            $table->dropColumn(['bonus', 'bonus_reason']);
        });
    }
};
