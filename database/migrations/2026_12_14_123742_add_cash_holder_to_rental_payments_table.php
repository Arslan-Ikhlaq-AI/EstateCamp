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
     * Who holds cash rent once it is taken: the camp boss, an area manager
     * (each keeps it until an admin receives it) or an admin (the company
     * has it at once). Cash already taken by an area manager and not yet
     * handed over moves off the camp boss to them; the rest stays with the
     * camp boss, as before.
     */
    public function up(): void
    {
        Schema::table('rental_payments', function (Blueprint $table) {
            $table->string('cash_holder', 20)->nullable()->after('handed_over_to');
        });

        DB::table('rental_payments')
            ->where('method', 'cash')
            ->whereNull('handed_over_at')
            ->whereIn('received_by', DB::table('users')
                ->join('user_roles', 'user_roles.id', '=', 'users.user_role_id')
                ->where('user_roles.slug', 'area_manager')
                ->where('users.is_admin', false)
                ->select('users.id'))
            ->update(['cash_holder' => 'area_manager']);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('rental_payments', function (Blueprint $table) {
            $table->dropColumn('cash_holder');
        });
    }
};
