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
     * Money a short-term tenant says they paid into the bank is recorded by
     * the camp boss, who cannot see the account. An admin checks the bank
     * and approves it (when and who), or sends it back to the camp boss
     * (who). Transfers already recorded count as approved, so no revenue
     * drops out.
     */
    public function up(): void
    {
        Schema::table('rental_payments', function (Blueprint $table) {
            $table->timestamp('verified_at')->nullable()->after('handed_over_to');
            $table->foreignId('verified_by')->nullable()->after('verified_at')->constrained('users')->nullOnDelete();
            $table->foreignId('sent_back_by')->nullable()->after('verified_by')->constrained('users')->nullOnDelete();
        });

        DB::table('rental_payments')
            ->whereIn('method', ['bank_transfer', 'card'])
            ->update(['verified_at' => DB::raw('created_at')]);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('rental_payments', function (Blueprint $table) {
            $table->dropConstrainedForeignId('sent_back_by');
            $table->dropConstrainedForeignId('verified_by');
            $table->dropColumn('verified_at');
        });
    }
};
