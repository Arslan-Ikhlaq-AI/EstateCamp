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
     * Every charge to a client is invoiced, not only a contract's rent: each
     * month of a short-term rental, property income, commission and the
     * security deposit. An invoice says what it bills (`kind`) and the record
     * it was raised for (`billable`); only contract invoices have a contract.
     * One for property income may have no client, so it names who it is for
     * (`bill_to`). Invoices not under a contract sit at a property, so camp
     * staff see those of their camps. Short-term rentals get a VAT rate.
     */
    public function up(): void
    {
        Schema::table('invoices', function (Blueprint $table) {
            $table->string('kind', 20)->default('contract')->after('invoice_number');
            $table->nullableMorphs('billable');
            $table->unsignedBigInteger('property_id')->nullable()->after('client_id');
            $table->string('bill_to')->nullable()->after('property_id');
            $table->unsignedBigInteger('contract_id')->nullable()->change();
            $table->unsignedBigInteger('client_id')->nullable()->change();

            $table->foreign('property_id')->references('id')->on('properties')->restrictOnDelete();
            $table->index(['company_id', 'kind']);
            $table->index('property_id');
        });

        Schema::table('room_rentals', function (Blueprint $table) {
            $table->decimal('vat_rate', 5, 2)->default(0)->after('monthly_rent');
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                "alter table invoices
                add constraint invoices_kind_check check (kind in ('contract', 'rental', 'property_income', 'commission', 'deposit')),
                add constraint invoices_contract_check check ((kind = 'contract') = (contract_id is not null))"
            );
            DB::statement(
                "alter table invoice_items
                drop constraint invoice_items_item_type_check,
                add constraint invoice_items_item_type_check check (item_type in ('rent', 'deposit', 'commission', 'income', 'other'))"
            );
            DB::statement('alter table room_rentals add constraint room_rentals_vat_rate_check check (vat_rate between 0 and 100)');
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        DB::table('invoice_items')->whereIn('invoice_id', DB::table('invoices')->whereNot('kind', 'contract')->select('id'))->delete();
        DB::table('invoices')->whereNot('kind', 'contract')->delete();

        if (DB::getDriverName() === 'pgsql') {
            DB::statement('alter table room_rentals drop constraint room_rentals_vat_rate_check');
            DB::statement(
                "alter table invoice_items
                drop constraint invoice_items_item_type_check,
                add constraint invoice_items_item_type_check check (item_type in ('rent', 'deposit', 'other'))"
            );
            DB::statement('alter table invoices drop constraint invoices_contract_check, drop constraint invoices_kind_check');
        }

        Schema::table('room_rentals', function (Blueprint $table) {
            $table->dropColumn('vat_rate');
        });

        Schema::table('invoices', function (Blueprint $table) {
            $table->dropForeign(['property_id']);
            $table->dropIndex(['company_id', 'kind']);
            $table->dropIndex(['property_id']);
            $table->dropMorphs('billable');
            $table->dropColumn(['kind', 'property_id', 'bill_to']);
            $table->unsignedBigInteger('contract_id')->nullable(false)->change();
            $table->unsignedBigInteger('client_id')->nullable(false)->change();
        });
    }
};
