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
     * Money paid towards one month's salary: when, how much, how it was paid,
     * a reference such as the transfer number, and an optional proof (a
     * screenshot, receipt or invoice). A salary can be paid in parts, so it
     * can have several. The check constraints are PostgreSQL-only.
     */
    public function up(): void
    {
        Schema::create('salary_payouts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('salary_payment_id')->constrained()->cascadeOnDelete();
            $table->date('paid_on');
            $table->decimal('amount', 12, 2);
            $table->string('payment_method', 20)->nullable();
            $table->string('reference', 100)->nullable();
            $table->string('proof_path')->nullable();
            $table->string('proof_name')->nullable();
            $table->foreignId('paid_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['company_id', 'paid_on']);
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                "alter table salary_payouts
                add constraint salary_payouts_amount_check check (amount > 0),
                add constraint salary_payouts_payment_method_check check (payment_method in ('bank_transfer', 'cash', 'cheque'))"
            );
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('salary_payouts');
    }
};
