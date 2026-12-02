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
     * Nobody checks in any more. A contract or short-term rental says how
     * many people live under it (`people_count`), and an individual can be
     * put on one of them (`resident_contract_id` or `resident_rental_id`),
     * up to that number. Occupants and their stays are gone.
     *
     * The count starts at the people staying under the agreement now, or,
     * with nobody staying, at what its rooms sleep.
     */
    public function up(): void
    {
        Schema::table('contracts', function (Blueprint $table) {
            $table->unsignedInteger('people_count')->default(0)->after('billing_cycle');
        });

        Schema::table('room_rentals', function (Blueprint $table) {
            $table->unsignedInteger('people_count')->default(0)->after('monthly_rent');
        });

        Schema::table('clients', function (Blueprint $table) {
            $table->foreignId('resident_contract_id')->nullable()->after('status')->constrained('contracts')->nullOnDelete();
            $table->foreignId('resident_rental_id')->nullable()->after('resident_contract_id')->constrained('room_rentals')->nullOnDelete();
        });

        if (Schema::hasTable('occupancies')) {
            DB::statement('update contracts set people_count = coalesce((
                select count(*) from occupancies
                join contract_lines on contract_lines.id = occupancies.contract_line_id
                where contract_lines.contract_id = contracts.id and occupancies.check_out_date is null
            ), 0)');

            DB::statement('update room_rentals set people_count = coalesce((
                select count(*) from occupancies
                where occupancies.room_rental_id = room_rentals.id and occupancies.check_out_date is null
            ), 0)');
        }

        DB::statement("update contracts set people_count = coalesce((
            select sum(rooms.capacity) from contract_lines
            join rooms on rooms.id = contract_lines.room_id
            where contract_lines.contract_id = contracts.id and contract_lines.unit_type = 'room'
        ), 0) where people_count = 0");

        DB::statement('update room_rentals set people_count = coalesce((
            select sum(rooms.capacity) from room_rental_rooms
            join rooms on rooms.id = room_rental_rooms.room_id
            where room_rental_rooms.room_rental_id = room_rentals.id
        ), 0) where people_count = 0');

        Schema::dropIfExists('occupancies');
        Schema::dropIfExists('occupants');
    }

    /**
     * Reverse the migrations. Occupants and stays come back empty.
     */
    public function down(): void
    {
        Schema::create('occupants', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('company_id');
            $table->unsignedBigInteger('client_id');
            $table->string('full_name');
            $table->string('gender', 10);
            $table->string('nationality')->nullable();
            $table->string('id_type', 20)->nullable();
            $table->string('id_number', 50)->nullable();
            $table->string('phone', 40)->nullable();
            $table->string('employee_number', 50)->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->foreign(['client_id', 'company_id'])->references(['id', 'company_id'])->on('clients')->restrictOnDelete();
            $table->unique(['id', 'company_id']);
            $table->index(['company_id', 'full_name']);
            $table->index('client_id');
        });

        Schema::create('occupancies', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('company_id');
            $table->unsignedBigInteger('occupant_id');
            $table->unsignedBigInteger('contract_line_id')->nullable();
            $table->date('check_in_date');
            $table->date('check_out_date')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->unsignedBigInteger('room_rental_id')->nullable();
            $table->foreignId('room_id')->constrained('rooms')->restrictOnDelete();

            $table->foreign(['occupant_id', 'company_id'])->references(['id', 'company_id'])->on('occupants')->restrictOnDelete();
            $table->foreign(['contract_line_id', 'company_id'])->references(['id', 'company_id'])->on('contract_lines')->restrictOnDelete();
            $table->foreign(['room_rental_id', 'company_id'])->references(['id', 'company_id'])->on('room_rentals')->restrictOnDelete();
            $table->index('occupant_id');
            $table->index('contract_line_id');
            $table->index('room_rental_id');
            $table->index(['company_id', 'check_out_date']);
        });

        Schema::table('clients', function (Blueprint $table) {
            $table->dropConstrainedForeignId('resident_rental_id');
            $table->dropConstrainedForeignId('resident_contract_id');
        });

        Schema::table('room_rentals', function (Blueprint $table) {
            $table->dropColumn('people_count');
        });

        Schema::table('contracts', function (Blueprint $table) {
            $table->dropColumn('people_count');
        });
    }
};
