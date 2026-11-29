<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * The security deposit given to a landlord is no longer a cheque in the
     * lease's schedule. It is paid in cash or by bank transfer, with a photo
     * of the receipt or the transfer, or by an open cheque handed to the
     * landlord, which usually has no date. Its details live on the lease.
     *
     * Each lease's deposit cheque is moved over (its latest one that was not
     * cancelled, keeping its photos) and the cheques are removed. The check
     * constraint is PostgreSQL-only.
     */
    public function up(): void
    {
        Schema::table('head_leases', function (Blueprint $table) {
            $table->string('deposit_method', 20)->nullable()->after('security_deposit');
            $table->string('deposit_cheque_number', 30)->nullable()->after('deposit_method');
            $table->string('deposit_bank_name')->nullable()->after('deposit_cheque_number');
            $table->date('deposit_cheque_date')->nullable()->after('deposit_bank_name');
            // The receipt or transfer screenshot, or the front of the cheque.
            $table->string('deposit_front_image_path', 2048)->nullable()->after('deposit_cheque_date');
            $table->string('deposit_back_image_path', 2048)->nullable()->after('deposit_front_image_path');
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement("alter table head_leases add constraint head_leases_deposit_method_check check (deposit_method in ('cash', 'bank_transfer', 'cheque'))");
        }

        $depositCheques = fn () => DB::table('cheques')->where('chequeable_type', 'head_lease')->where('purpose', 'security_deposit');

        $depositCheques()->orderBy('id')->get()->groupBy('chequeable_id')->each(function ($cheques, $leaseId) {
            $kept = $cheques->where('status', '!=', 'cancelled')->last() ?? $cheques->last();

            DB::table('head_leases')->where('id', $leaseId)->update([
                'deposit_method' => 'cheque',
                'deposit_cheque_number' => $kept->cheque_number,
                'deposit_bank_name' => $kept->bank_name,
                'deposit_cheque_date' => $kept->cheque_date,
                'deposit_front_image_path' => $kept->front_image_path,
                'deposit_back_image_path' => $kept->back_image_path,
            ]);

            $unused = $cheques->where('id', '!=', $kept->id)->flatMap(fn ($cheque) => [$cheque->front_image_path, $cheque->back_image_path])->filter();
            Storage::disk('local')->delete($unused->values()->all());
        });

        $depositCheques()->delete();
    }

    /**
     * Reverse the migrations: give each lease with a deposit its deposit
     * cheque back, dated on the lease's start when the cheque was open.
     */
    public function down(): void
    {
        DB::table('head_leases')
            ->where('security_deposit', '>', 0)
            ->orderBy('id')
            ->get()
            ->each(fn ($lease) => DB::table('cheques')->insert([
                'company_id' => $lease->company_id,
                'direction' => 'issued',
                'chequeable_type' => 'head_lease',
                'chequeable_id' => $lease->id,
                'purpose' => 'security_deposit',
                'sequence' => 1,
                'cheque_date' => $lease->deposit_cheque_date ?? $lease->start_date,
                'amount' => $lease->security_deposit,
                'cheque_number' => $lease->deposit_method === 'cheque' ? $lease->deposit_cheque_number : null,
                'bank_name' => $lease->deposit_method === 'cheque' ? $lease->deposit_bank_name : null,
                'front_image_path' => $lease->deposit_method === 'cheque' ? $lease->deposit_front_image_path : null,
                'back_image_path' => $lease->deposit_method === 'cheque' ? $lease->deposit_back_image_path : null,
                'status' => $lease->deposit_method === 'cheque' && $lease->deposit_cheque_number ? 'issued' : 'pending',
                'created_at' => now(),
                'updated_at' => now(),
            ]));

        if (DB::getDriverName() === 'pgsql') {
            DB::statement('alter table head_leases drop constraint if exists head_leases_deposit_method_check');
        }

        Schema::table('head_leases', function (Blueprint $table) {
            $table->dropColumn([
                'deposit_method', 'deposit_cheque_number', 'deposit_bank_name', 'deposit_cheque_date',
                'deposit_front_image_path', 'deposit_back_image_path',
            ]);
        });
    }
};
