<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * Every user is active unless switched off; an inactive user cannot sign
     * in. A company's users other than its super admin also get a staff
     * record when they are added, and the form that adds them does not ask
     * for a gender, so it may be left for the staff page. The PostgreSQL
     * check on gender still passes when it is empty.
     */
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->boolean('is_active')->default(true)->after('is_admin');
        });

        Schema::table('staff_members', function (Blueprint $table) {
            $table->string('gender', 10)->nullable()->change();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('is_active');
        });
    }
};
