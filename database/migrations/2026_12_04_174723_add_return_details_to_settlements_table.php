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
     * A settlement is now one of three things: money paid out (`paid`, as
     * before, with photos proving it), money the company keeps for a reason
     * such as damage (`kept`), or a security deposit used for the
     * agreement's last rent (`rent`), which is a client payment or rent
     * receipt paid "by deposit". `cheque_changes` remembers what using the
     * deposit did to the contract's last cheques, so it can be undone.
     */
    public function up(): void
    {
        Schema::table('settlements', function (Blueprint $table) {
            $table->string('type', 20)->default('paid')->after('settleable_id');
            $table->string('reason', 30)->nullable()->after('method');
            $table->string('method', 20)->nullable()->change();
            $table->string('front_image_path', 2048)->nullable()->after('notes');
            $table->string('back_image_path', 2048)->nullable()->after('front_image_path');
            $table->foreignId('payment_id')->nullable()->after('back_image_path')->constrained()->nullOnDelete();
            $table->foreignId('rental_payment_id')->nullable()->after('payment_id')->constrained()->nullOnDelete();
            $table->json('cheque_changes')->nullable()->after('rental_payment_id');
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                "alter table settlements
                drop constraint if exists settlements_method_check,
                add constraint settlements_method_check check (method is null or method in ('cash', 'bank_transfer', 'cheque')),
                add constraint settlements_type_check check (type in ('paid', 'kept', 'rent')),
                add constraint settlements_paid_check check (type <> 'paid' or method is not null),
                add constraint settlements_reason_check check (reason is null or reason in ('damage', 'cleaning', 'bills', 'other'))"
            );
            DB::statement(
                "alter table payments
                drop constraint if exists payments_method_check,
                add constraint payments_method_check check (method in ('cash', 'bank_transfer', 'cheque', 'card', 'deposit'))"
            );
            DB::statement(
                "alter table rental_payments
                drop constraint if exists rental_payments_method_check,
                add constraint rental_payments_method_check check (method in ('cash', 'bank_transfer', 'card', 'cheque', 'deposit'))"
            );
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                'alter table settlements
                drop constraint if exists settlements_type_check,
                drop constraint if exists settlements_paid_check,
                drop constraint if exists settlements_reason_check,
                drop constraint if exists settlements_method_check'
            );
            DB::statement('alter table payments drop constraint if exists payments_method_check');
            DB::statement('alter table rental_payments drop constraint if exists rental_payments_method_check');
        }

        DB::table('settlements')->where('type', '<>', 'paid')->delete();

        Schema::table('settlements', function (Blueprint $table) {
            $table->dropConstrainedForeignId('payment_id');
            $table->dropConstrainedForeignId('rental_payment_id');
            $table->dropColumn(['type', 'reason', 'front_image_path', 'back_image_path', 'cheque_changes']);
            $table->string('method', 20)->nullable(false)->change();
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement("alter table settlements add constraint settlements_method_check check (method in ('cash', 'bank_transfer', 'cheque'))");
            DB::statement("alter table payments add constraint payments_method_check check (method in ('cash', 'bank_transfer', 'cheque', 'card'))");
            DB::statement("alter table rental_payments add constraint rental_payments_method_check check (method in ('cash', 'bank_transfer', 'card', 'cheque'))");
        }
    }
};
