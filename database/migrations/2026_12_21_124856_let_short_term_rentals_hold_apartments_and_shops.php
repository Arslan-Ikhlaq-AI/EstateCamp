<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * A short-term rental can hold whole apartments and shops as well as
     * rooms, each kind in a table like room_rental_rooms.
     */
    public function up(): void
    {
        foreach (['apartment' => 'apartments', 'shop' => 'shops'] as $unit => $units) {
            Schema::create("room_rental_{$units}", function (Blueprint $table) use ($unit, $units) {
                $table->id();
                $table->unsignedBigInteger('company_id');
                $table->unsignedBigInteger('room_rental_id');
                $table->foreignId("{$unit}_id")->constrained($units)->restrictOnDelete();

                $table->foreign(['room_rental_id', 'company_id'])->references(['id', 'company_id'])->on('room_rentals')->cascadeOnDelete();
                $table->unique(['room_rental_id', "{$unit}_id"]);
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('room_rental_shops');
        Schema::dropIfExists('room_rental_apartments');
    }
};
