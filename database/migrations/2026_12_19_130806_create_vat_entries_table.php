<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * The VAT within the money the company receives and pays its landlords:
     * one row for each year of a contract, short-term rental or head lease,
     * and one for a single income or commission.
     */
    public function up(): void
    {
        Schema::create('vat_entries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('property_id')->nullable()->constrained()->nullOnDelete();
            $table->morphs('source');
            $table->string('direction', 3);
            $table->unsignedSmallInteger('year_number')->default(1);
            $table->date('period_start');
            $table->date('period_end');
            $table->string('basis', 20);
            $table->decimal('rate', 5, 2)->nullable();
            $table->decimal('base_amount', 14, 2);
            $table->decimal('amount', 14, 2);
            $table->date('settled_on')->nullable();
            $table->date('counts_on');
            $table->boolean('is_counted')->default(true);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['source_type', 'source_id', 'year_number']);
            $table->index(['company_id', 'counts_on']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('vat_entries');
    }
};
