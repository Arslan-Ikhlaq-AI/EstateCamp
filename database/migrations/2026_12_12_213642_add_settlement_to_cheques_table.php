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
     * A client may pay a contract cheque's amount in cash or by bank
     * transfer instead and ask for the cheque back. The cheque is then
     * settled: how (`settled_by`), on which day, with a photo or file of
     * the proof, and where the cheque is now (`custody`): kept in the
     * office until handed back to the client (`returned_to_client_on`).
     * The check constraints are PostgreSQL-only.
     */
    public function up(): void
    {
        Schema::table('cheques', function (Blueprint $table) {
            $table->string('settled_by', 20)->nullable()->after('bounce_reason');
            $table->date('settled_on')->nullable()->after('settled_by');
            $table->string('settlement_proof_path', 2048)->nullable()->after('settled_on');
            $table->string('settlement_proof_name')->nullable()->after('settlement_proof_path');
            $table->string('custody', 20)->nullable()->after('settlement_proof_name');
            $table->date('returned_to_client_on')->nullable()->after('custody');
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                "alter table cheques
                add constraint cheques_settled_by_check check (settled_by is null or settled_by in ('cash', 'bank_transfer')),
                add constraint cheques_custody_check check (custody is null or custody in ('office', 'client'))"
            );
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('alter table cheques drop constraint if exists cheques_settled_by_check, drop constraint if exists cheques_custody_check');
        }

        Schema::table('cheques', function (Blueprint $table) {
            $table->dropColumn(['settled_by', 'settled_on', 'settlement_proof_path', 'settlement_proof_name', 'custody', 'returned_to_client_on']);
        });
    }
};
