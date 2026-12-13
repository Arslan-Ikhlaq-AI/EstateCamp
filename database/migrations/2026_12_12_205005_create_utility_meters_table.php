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
     * The electricity and water meters of a property, entered with the
     * property: what each meter is for, its number, the account the
     * provider bills, the provider and where it is. Every meter's bill is
     * paid each month from the property's payments page.
     *
     * A composite foreign key ties the property to the meter's company.
     * The check constraint is PostgreSQL-only.
     */
    public function up(): void
    {
        Schema::create('utility_meters', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('company_id');
            $table->unsignedBigInteger('property_id');
            $table->string('kind', 20);
            $table->string('meter_number', 60);
            $table->string('account_number', 60)->nullable();
            $table->string('provider', 100)->nullable();
            $table->string('location', 100)->nullable();
            $table->timestamps();

            $table->foreign(['property_id', 'company_id'])->references(['id', 'company_id'])->on('properties')->cascadeOnDelete();
            $table->index(['property_id', 'kind']);
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement("alter table utility_meters add constraint utility_meters_kind_check check (kind in ('electricity', 'water'))");
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('utility_meters');
    }
};
