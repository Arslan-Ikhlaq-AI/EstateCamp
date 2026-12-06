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
     * A salary can now be paid in parts: `amount_paid` adds up its payouts,
     * and the status is `pending` (nothing paid), `partial` or `paid`.
     * `paid_on`, `payment_method`, `reference` and `paid_by` describe the
     * latest payout. Each salary already paid becomes one payout of its net
     * pay. The check constraints are PostgreSQL-only.
     */
    public function up(): void
    {
        Schema::table('salary_payments', function (Blueprint $table) {
            $table->decimal('amount_paid', 12, 2)->default(0)->after('net_pay');
        });

        DB::table('salary_payments')->where('status', 'paid')->update(['amount_paid' => DB::raw('net_pay')]);

        DB::table('salary_payments')->where('status', 'paid')->where('net_pay', '>', 0)->orderBy('id')->each(function (object $salary) {
            DB::table('salary_payouts')->insert([
                'company_id' => $salary->company_id,
                'salary_payment_id' => $salary->id,
                'paid_on' => $salary->paid_on,
                'amount' => $salary->net_pay,
                'payment_method' => $salary->payment_method,
                'reference' => $salary->reference,
                'paid_by' => $salary->paid_by,
                'created_at' => $salary->updated_at,
                'updated_at' => $salary->updated_at,
            ]);
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                "alter table salary_payments
                drop constraint salary_payments_status_check,
                drop constraint salary_payments_paid_check,
                add constraint salary_payments_status_check check (status in ('pending', 'partial', 'paid')),
                add constraint salary_payments_paid_check check ((status = 'pending') = (paid_on is null)),
                add constraint salary_payments_amount_paid_check check (amount_paid >= 0)"
            );
        }
    }

    /**
     * Reverse the migrations: a salary paid in part goes back to unpaid.
     */
    public function down(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                'alter table salary_payments
                drop constraint salary_payments_amount_paid_check,
                drop constraint salary_payments_status_check,
                drop constraint salary_payments_paid_check'
            );
        }

        DB::table('salary_payments')->where('status', 'partial')->update(['status' => 'pending', 'paid_on' => null, 'payment_method' => null, 'reference' => null, 'paid_by' => null]);

        Schema::table('salary_payments', function (Blueprint $table) {
            $table->dropColumn('amount_paid');
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                "alter table salary_payments
                add constraint salary_payments_status_check check (status in ('pending', 'paid')),
                add constraint salary_payments_paid_check check ((status = 'paid') = (paid_on is not null))"
            );
        }
    }
};
