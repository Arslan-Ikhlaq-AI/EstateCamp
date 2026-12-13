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
     * Money a property earns besides rent that counts as revenue, such as
     * parking, laundry or a damage charge (PI-2026-0001): its type, what it
     * was for, who paid, how much, when and how. It is recorded once
     * received; one added by mistake is cancelled. Cash taken at the
     * property stays with the camp boss until an admin confirms the
     * handover. The receipt is kept on the private disk.
     *
     * A composite foreign key ties the property to the income's company.
     * The check constraints are PostgreSQL-only.
     */
    public function up(): void
    {
        Schema::create('property_incomes', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('company_id');
            $table->unsignedBigInteger('property_id');
            $table->string('income_number', 30);
            $table->string('type', 40);

            $table->string('title');
            $table->string('received_from')->nullable();
            $table->decimal('amount', 14, 2);
            $table->string('status', 20)->default('received');
            $table->date('received_on');
            $table->string('method', 20);
            $table->string('reference', 100)->nullable();
            $table->string('receipt_path', 2048)->nullable();
            $table->string('receipt_name')->nullable();
            $table->text('notes')->nullable();

            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('handed_over_at')->nullable();
            $table->foreignId('handed_over_to')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->foreign(['property_id', 'company_id'])->references(['id', 'company_id'])->on('properties')->restrictOnDelete();
            $table->unique(['company_id', 'income_number']);
            $table->index(['company_id', 'status', 'received_on']);
            $table->index(['property_id', 'received_on']);
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                "alter table property_incomes
                add constraint property_incomes_status_check check (status in ('received', 'cancelled')),
                add constraint property_incomes_method_check check (method in ('cash', 'cheque', 'bank_transfer', 'card')),
                add constraint property_incomes_amount_check check (amount > 0)"
            );
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('property_incomes');
    }
};
