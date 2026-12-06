<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * A unit let under an agreement carries the agreement's rent for it as
     * its monthly rent, as saving a contract or a short-term rental now
     * does. Units of active contract lines not yet over take the line's
     * rate (when two lines share a unit, the later one); rooms of active
     * short-term rentals take an equal share of the rental's rent, the last
     * room taking what rounding leaves. Units under no agreement keep the
     * rent they have.
     */
    public function up(): void
    {
        $today = now()->toDateString();
        $columns = ['room' => ['rooms', 'room_id'], 'apartment' => ['apartments', 'apartment_id'], 'shop' => ['shops', 'shop_id']];

        DB::table('contract_lines')
            ->join('contracts', 'contracts.id', '=', 'contract_lines.contract_id')
            ->where('contracts.status', 'active')
            ->whereNull('contracts.deleted_at')
            ->whereDate('contract_lines.end_date', '>=', $today)
            ->orderBy('contract_lines.start_date')
            ->orderBy('contract_lines.id')
            ->get(['contract_lines.unit_type', 'contract_lines.room_id', 'contract_lines.apartment_id', 'contract_lines.shop_id', 'contract_lines.monthly_rate'])
            ->each(function (object $line) use ($columns) {
                [$table, $column] = $columns[$line->unit_type];

                if ($line->{$column} !== null) {
                    DB::table($table)->where('id', $line->{$column})->update(['monthly_rent' => $line->monthly_rate]);
                }
            });

        DB::table('room_rentals')
            ->where('status', 'active')
            ->get(['id', 'monthly_rent'])
            ->each(function (object $rental) {
                $roomIds = DB::table('room_rental_rooms')->where('room_rental_id', $rental->id)->orderBy('room_id')->pluck('room_id');

                if ($roomIds->isEmpty()) {
                    return;
                }

                $share = round((float) $rental->monthly_rent / $roomIds->count(), 2);
                $last = round((float) $rental->monthly_rent - $share * ($roomIds->count() - 1), 2);

                DB::table('rooms')->whereIn('id', $roomIds->slice(0, -1))->update(['monthly_rent' => $share]);
                DB::table('rooms')->where('id', $roomIds->last())->update(['monthly_rent' => $last]);
            });
    }

    /**
     * Reverse the migrations. The rents the units had before are not kept,
     * so they stay as set.
     */
    public function down(): void
    {
        //
    }
};
