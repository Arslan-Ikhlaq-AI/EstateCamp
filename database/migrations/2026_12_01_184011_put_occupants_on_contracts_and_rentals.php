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
     * The people who actually live in the camp are occupants again, kept
     * apart from clients: each one is on a contract or a short-term rental
     * (or on neither once taken off), up to the number of people it is for.
     * Nobody checks in. Individuals put on an agreement as residents become
     * occupants, and the resident columns on clients go.
     */
    public function up(): void
    {
        Schema::create('occupants', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('contract_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('room_rental_id')->nullable()->constrained()->nullOnDelete();
            $table->string('full_name');
            $table->string('phone', 40)->nullable();
            $table->string('id_type', 20)->nullable();
            $table->string('id_number', 50)->nullable();
            $table->string('nationality', 100)->nullable();
            $table->string('employee_number', 50)->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['company_id', 'full_name']);
            $table->index(['company_id', 'id_number']);
        });

        DB::statement('insert into occupants (company_id, contract_id, room_rental_id, full_name, phone, id_type, id_number, nationality, created_at, updated_at)
            select company_id, resident_contract_id, resident_rental_id, name, phone, id_type, id_number, nationality, created_at, updated_at
            from clients
            where resident_contract_id is not null or resident_rental_id is not null');

        Schema::table('clients', function (Blueprint $table) {
            $table->dropConstrainedForeignId('resident_rental_id');
            $table->dropConstrainedForeignId('resident_contract_id');
        });
    }

    /**
     * Reverse the migrations. Occupants are dropped; nobody is put back on an agreement.
     */
    public function down(): void
    {
        Schema::table('clients', function (Blueprint $table) {
            $table->foreignId('resident_contract_id')->nullable()->after('status')->constrained('contracts')->nullOnDelete();
            $table->foreignId('resident_rental_id')->nullable()->after('resident_contract_id')->constrained('room_rentals')->nullOnDelete();
        });

        Schema::dropIfExists('occupants');
    }
};
