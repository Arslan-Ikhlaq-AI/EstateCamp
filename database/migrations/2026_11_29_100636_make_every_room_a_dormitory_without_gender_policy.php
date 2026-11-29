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
     * Every room is a dormitory and any gender may stay in it. Rooms of
     * other types become dormitories, and rooms lose `gender_policy` (on
     * PostgreSQL its check constraint goes with the column).
     */
    public function up(): void
    {
        $dormitoryId = DB::table('room_types')->where('slug', 'dormitory')->value('id')
            ?? DB::table('room_types')->insertGetId([
                'name' => 'Dormitory',
                'slug' => 'dormitory',
                'sort_order' => (int) DB::table('room_types')->max('sort_order') + 1,
                'is_active' => true,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

        DB::table('rooms')->where('room_type_id', '!=', $dormitoryId)->update(['room_type_id' => $dormitoryId]);

        Schema::table('rooms', function (Blueprint $table) {
            $table->dropColumn('gender_policy');
        });
    }

    /**
     * Reverse the migrations. The column comes back empty, and rooms stay
     * dormitories: their earlier types are not kept.
     */
    public function down(): void
    {
        Schema::table('rooms', function (Blueprint $table) {
            $table->string('gender_policy', 20)->nullable()->after('room_type_id');
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement("alter table rooms add constraint rooms_gender_policy_check check (gender_policy in ('male', 'female', 'mixed'))");
        }
    }
};
