<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Lets a company add its own entries to the shared configuration lists
 * (the built-in ones keep no company), and gives regional offices a
 * country, an email and the properties they look after.
 */
return new class extends Migration
{
    /**
     * The configuration lists a company can add its own entries to.
     *
     * @var list<string>
     */
    private const LISTS = ['maintenance_statuses', 'maintenance_categories', 'cheque_statuses', 'staff_roles'];

    /**
     * Run the migrations.
     */
    public function up(): void
    {
        foreach (self::LISTS as $list) {
            Schema::table($list, function (Blueprint $table) {
                $table->foreignId('company_id')->nullable()->after('id')->constrained()->cascadeOnDelete();
            });
        }

        Schema::table('regional_offices', function (Blueprint $table) {
            $table->string('country_code', 2)->nullable()->after('code');
            $table->string('email')->nullable()->after('phone');
        });

        Schema::table('properties', function (Blueprint $table) {
            $table->foreignId('regional_office_id')->nullable()->after('company_id')->constrained()->nullOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('properties', function (Blueprint $table) {
            $table->dropConstrainedForeignId('regional_office_id');
        });

        Schema::table('regional_offices', function (Blueprint $table) {
            $table->dropColumn(['country_code', 'email']);
        });

        foreach (self::LISTS as $list) {
            Schema::table($list, function (Blueprint $table) {
                $table->dropConstrainedForeignId('company_id');
            });
        }
    }
};
