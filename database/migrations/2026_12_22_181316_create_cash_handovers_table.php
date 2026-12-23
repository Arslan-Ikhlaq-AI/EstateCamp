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
     * Each time an admin confirms the camp boss's cash at a property: the
     * cash collected and spent that was settled, what the camp boss already
     * held from the last handover (`kept_before`), what was due, what the
     * admin actually received, and what was left with the camp boss
     * (`kept`) for the next expenses. Below nothing the company owed the
     * camp boss: `received` is then what the admin paid them, as a negative.
     *
     * A composite foreign key ties the property to the handover's company.
     * The check constraints are PostgreSQL-only.
     */
    public function up(): void
    {
        Schema::create('cash_handovers', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('company_id');
            $table->unsignedBigInteger('property_id');

            $table->decimal('collected', 14, 2)->default(0);
            $table->decimal('spent', 14, 2)->default(0);
            $table->decimal('kept_before', 14, 2)->default(0);
            $table->decimal('due', 14, 2);
            $table->decimal('received', 14, 2);
            $table->decimal('kept', 14, 2)->default(0);
            $table->string('note', 500)->nullable();

            $table->foreignId('received_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->foreign(['property_id', 'company_id'])->references(['id', 'company_id'])->on('properties')->cascadeOnDelete();
            $table->index(['property_id', 'id']);
            $table->index(['company_id', 'created_at']);
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                'alter table cash_handovers
                add constraint cash_handovers_collected_check check (collected >= 0 and spent >= 0),
                add constraint cash_handovers_kept_check check (kept = due - received)'
            );
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('cash_handovers');
    }
};
